import { ApiError } from './api-client.ts';
import type { ApiClient } from './api-client.ts';
import { shootDay } from './studio-calendar.ts';

export type ShootRole = 'PHOTO' | 'VIDEO';

/** One of my roles on a shoot. `status` stays a plain string: the backend may add values later. */
export interface MyRole {
  role: ShootRole;
  status: string;
  count: number | null;
  submitted: boolean;
  received: boolean;
  /** 0 also when the studio has not set an amount. */
  amountPaise: number;
}

export interface Shoot {
  eventId: string;
  orderNumber: number;
  clientName: string;
  eventName: string;
  eventTypeName: string | null;
  /** The date and time as the studio typed them. Read it only with shootDay and shootTime. */
  eventDate: string;
  location: string;
  roles: MyRole[];
  cancelled: boolean;
}

export interface CrewMember {
  id: string;
  role: ShootRole;
  name: string;
  phone: string | null;
}

export interface ShootDetail extends Shoot {
  eventAddress: string | null;
  locationLink: string | null;
  contactPhone: string | null;
  package: string;
  crew: CrewMember[];
}

export interface PaySummary {
  earnedPaise: number;
  paidPaise: number;
  /** Negative when the studio paid ahead. */
  balancePaise: number;
}

export interface EarnedItem {
  eventId: string;
  orderNumber: number;
  eventName: string;
  eventDate: string;
  role: ShootRole;
  amountPaise: number;
}

export interface PaymentItem {
  id: string;
  amountPaise: number;
  paidAt: string;
  method: string;
}

export interface MonthPay {
  summary: PaySummary;
  earned: EarnedItem[];
  payments: PaymentItem[];
}

export interface ShootList {
  items: Shoot[];
  hasMore: boolean;
}

type Fields = Record<string, unknown>;
type Check = (value: unknown) => boolean;

const isText: Check = value => typeof value === 'string';
const isTextOrNull: Check = value => value === null || typeof value === 'string';
const isWholeNumber: Check = value => Number.isSafeInteger(value);
const isWholeNumberOrNull: Check = value => value === null || Number.isSafeInteger(value);
const isFlag: Check = value => typeof value === 'boolean';
const isRole: Check = value => value === 'PHOTO' || value === 'VIDEO';
const isMoment: Check = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value);
const isListOf = (check: Check): Check => value => Array.isArray(value) && value.every(check);

function hasShape(shape: Record<string, Check>): Check {
  return value => typeof value === 'object' && value !== null
    && Object.entries(shape).every(([field, check]) => check((value as Fields)[field]));
}

const ROLE_SHAPE = { role: isRole, status: isText, count: isWholeNumberOrNull, submitted: isFlag, received: isFlag, amountPaise: isWholeNumber };
const SHOOT_SHAPE = {
  eventId: isText, orderNumber: isWholeNumber, clientName: isText, eventName: isText, eventTypeName: isTextOrNull,
  eventDate: isMoment, location: isText, roles: isListOf(hasShape(ROLE_SHAPE)), cancelled: isFlag,
};
const isShoot = hasShape(SHOOT_SHAPE);
const isShootDetail = hasShape({
  ...SHOOT_SHAPE, eventAddress: isTextOrNull, locationLink: isTextOrNull, contactPhone: isTextOrNull, package: isText,
  crew: isListOf(hasShape({ id: isText, role: isRole, name: isText, phone: isTextOrNull })),
});
const isPaySummary = hasShape({ earnedPaise: isWholeNumber, paidPaise: isWholeNumber, balancePaise: isWholeNumber });
const isEarnedItem = hasShape({ eventId: isText, orderNumber: isWholeNumber, eventName: isText, eventDate: isMoment, role: isRole, amountPaise: isWholeNumber });
const isPaymentItem = hasShape({ id: isText, amountPaise: isWholeNumber, paidAt: isMoment, method: isText });

function read<T>(value: unknown, check: Check): T {
  if (check(value)) return value as T;
  throw new ApiError({ code: 'INVALID_RESPONSE', status: 200, message: 'Could not read the answer from your studio. Try again.' });
}

/** The two lists place each role by itself, so a shoot with one active and one cancelled role comes back once in each. */
export function mergeShoots(shoots: Shoot[]): Shoot[] {
  const byId = new Map<string, Shoot>();
  for (const shoot of shoots) {
    const known = byId.get(shoot.eventId);
    const newRoles = shoot.roles.filter(({ role }) => !known?.roles.some(knownRole => knownRole.role === role));
    byId.set(shoot.eventId, known ? { ...known, roles: [...known.roles, ...newRoles] } : shoot);
  }
  return [...byId.values()].sort((first, second) => first.eventDate.localeCompare(second.eventDate));
}

export class AgentWorkService {
  private client: Pick<ApiClient, 'get' | 'post'>;

  constructor(client: Pick<ApiClient, 'get' | 'post'>) {
    this.client = client;
  }

  private async list<T>(path: string, isItem: Check, { maxPages = Infinity, limit = 100 } = {}): Promise<{ items: T[]; hasMore: boolean }> {
    const isPage = hasShape({ items: isListOf(isItem), nextCursor: isTextOrNull });
    const items: T[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < maxPages; page += 1) {
      const address: string = `${path}&limit=${limit}${cursor === null ? '' : `&cursor=${encodeURIComponent(cursor)}`}`;
      const answer: { items: T[]; nextCursor: string | null } = read(await this.client.get(address), isPage);
      items.push(...answer.items);
      cursor = answer.nextCursor;
      if (cursor === null) return { items, hasMore: false };
    }
    return { items, hasMore: true };
  }

  upcomingShoots(): Promise<ShootList> {
    return this.list('/v1/agent/shoots?scope=upcoming', isShoot, { maxPages: 1, limit: 25 });
  }

  /** Shoots that still wait for a first count, newest first. */
  shootsToCount(pages: number): Promise<ShootList> {
    return this.list('/v1/agent/shoots?scope=to-submit', isShoot, { maxPages: pages, limit: 25 });
  }

  async monthShoots(month: string): Promise<Shoot[]> {
    const [upcoming, history] = await Promise.all([
      this.list<Shoot>(`/v1/agent/shoots?scope=upcoming&month=${month}`, isShoot),
      this.list<Shoot>(`/v1/agent/shoots?scope=history&month=${month}`, isShoot),
    ]);
    return mergeShoots([...upcoming.items, ...history.items]);
  }

  async shoot(eventId: string): Promise<ShootDetail> {
    return read(await this.client.get(`/v1/agent/shoots/${encodeURIComponent(eventId)}`), isShootDetail);
  }

  async sendCount(eventId: string, role: ShootRole, count: number, idempotencyKey: string): Promise<void> {
    await this.client.post(`/v1/agent/shoots/${encodeURIComponent(eventId)}/submissions`, { role, count }, { idempotencyKey });
  }

  async paySummary(month: string): Promise<PaySummary> {
    return read(await this.client.get(`/v1/agent/pay?month=${month}`), isPaySummary);
  }

  async monthPay(month: string): Promise<MonthPay> {
    const [summary, earned, payments] = await Promise.all([
      this.paySummary(month),
      this.list<EarnedItem>(`/v1/agent/pay/earned?month=${month}`, isEarnedItem),
      this.list<PaymentItem>(`/v1/agent/pay/payments?month=${month}`, isPaymentItem),
    ]);
    return { summary, earned: earned.items, payments: payments.items };
  }
}

/**
 * Keeps the key of a count until the studio confirms it, so that pressing Send again cannot record it twice. A refusal
 * keeps it too: it says nothing about an earlier try whose answer was lost, and the backend stores no key for a refusal,
 * so the key still works (backend middleware/idempotency.ts).
 */
export function createSubmissionKeys(newKey: () => string) {
  let unconfirmed: { role: ShootRole; count: number; key: string } | null = null;
  return {
    async send(role: ShootRole, count: number, request: (key: string) => Promise<void>): Promise<void> {
      if (unconfirmed?.role !== role || unconfirmed.count !== count) unconfirmed = { role, count, key: newKey() };
      try {
        await request(unconfirmed.key);
        unconfirmed = null;
      } catch (error) {
        // The one refusal that the same key would meet every time.
        if (error instanceof ApiError && error.code === 'IDEMPOTENCY_KEY_REUSED') unconfirmed = null;
        throw error;
      }
    },
  };
}

const MAX_COUNT = 100_000;

/** The number typed into a count field, or null when it is not one the studio can store. */
export function readCount(text: string): number | null {
  const digits = text.replace(/[\s,]/g, '');
  if (!/^\d+$/.test(digits)) return null;
  const count = Number(digits);
  return count <= MAX_COUNT ? count : null;
}

const ACTIVE_STATUSES = ['ASSIGNED', 'CONFIRMED', 'COMPLETED'];

export type RoleState = 'off' | 'early' | 'open' | 'received';

/** Whether a count can be sent for a role. The backend decides; this only spares people a form that would be refused. */
export function roleState(shoot: Shoot, role: MyRole, today: string): RoleState {
  if (shoot.cancelled || !ACTIVE_STATUSES.includes(role.status)) return 'off';
  if (role.received) return 'received';
  return today < shootDay(shoot.eventDate) ? 'early' : 'open';
}

export type ShootState = 'cancelled' | 'off-crew' | 'today' | 'upcoming' | 'needs-count' | 'done';

export function shootState(shoot: Shoot, today: string): ShootState {
  if (shoot.cancelled) return 'cancelled';
  const activeRoles = shoot.roles.filter(role => roleState(shoot, role, today) !== 'off');
  if (activeRoles.length === 0) return 'off-crew';
  const day = shootDay(shoot.eventDate);
  if (day === today) return 'today';
  if (day > today) return 'upcoming';
  return activeRoles.some(role => !role.submitted && !role.received) ? 'needs-count' : 'done';
}
