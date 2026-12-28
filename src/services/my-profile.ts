import type { ApiClient } from './api-client.ts';
import { hasShape, isFlag, isListOf, isMoment, isText, isTextOrNull, isWholeNumberOrNull, read } from './answer-shape.ts';

export interface GearItem {
  id: string;
  /** One of GEAR_BRANDS, or a brand that only a newer backend knows. */
  brand: string;
  model: string;
}

export type GearSection = 'cameras' | 'lenses' | 'lights' | 'audio';
export type GearLocker = Record<GearSection, GearItem[]>;

export const GEAR_SECTIONS: { section: GearSection; title: string }[] = [
  { section: 'cameras', title: 'Cameras' },
  { section: 'lenses', title: 'Lenses' },
  { section: 'lights', title: 'Lights' },
  { section: 'audio', title: 'Audio' },
];

/** The codes the backend takes (backend src/types/person-details.ts). */
export const GEAR_BRANDS: { brand: string; name: string }[] = [
  { brand: 'SONY', name: 'Sony' }, { brand: 'CANON', name: 'Canon' }, { brand: 'NIKON', name: 'Nikon' },
  { brand: 'FUJIFILM', name: 'Fujifilm' }, { brand: 'LUMIX', name: 'Lumix' }, { brand: 'LEICA', name: 'Leica' },
  { brand: 'BLACKMAGIC', name: 'Blackmagic' }, { brand: 'SIGMA', name: 'Sigma' }, { brand: 'TAMRON', name: 'Tamron' },
  { brand: 'GODOX', name: 'Godox' }, { brand: 'APUTURE', name: 'Aputure' }, { brand: 'NANLITE', name: 'Nanlite' },
  { brand: 'PROFOTO', name: 'Profoto' }, { brand: 'DJI', name: 'DJI' }, { brand: 'OTHER', name: 'Other' },
];

export interface PersonDetails {
  birthYear: number | null;
  experienceSinceYear: number | null;
  location: string | null;
  gear: GearLocker;
  software: string[];
}

export interface MyProfile {
  name: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  emailVerified: boolean;
  details: PersonDetails;
}

export interface PayoutUpi {
  upiId: string | null;
  upiName: string | null;
  changedAt: string | null;
}

export interface PayoutUpiChange {
  upiId: string;
  upiName: string;
  currentPassword: string;
}

const isGearList = isListOf(hasShape({ id: isText, brand: isText, model: isText }));
const isDetails = hasShape({
  birthYear: isWholeNumberOrNull, experienceSinceYear: isWholeNumberOrNull, location: isTextOrNull,
  gear: hasShape({ cameras: isGearList, lenses: isGearList, lights: isGearList, audio: isGearList }), software: isListOf(isText),
});
const isProfile = hasShape({ name: isText, email: isText, phone: isTextOrNull, avatarUrl: isTextOrNull, emailVerified: isFlag, details: isDetails });
const isPayoutUpi = hasShape({ upiId: isTextOrNull, upiName: isTextOrNull, changedAt: value => value === null || isMoment(value) });

export class MyProfileService {
  private client: Pick<ApiClient, 'get' | 'patch' | 'put'>;
  private newKey: () => string;

  constructor(client: Pick<ApiClient, 'get' | 'patch' | 'put'>, newKey: () => string) {
    this.client = client;
    this.newKey = newKey;
  }

  async profile(): Promise<MyProfile> {
    return read(await this.client.get('/v1/me/profile'), isProfile);
  }

  async payoutUpi(): Promise<PayoutUpi> {
    return read(await this.client.get('/v1/me/payout-upi'), isPayoutUpi);
  }

  // A new key each time is safe for both: saving the same values again changes nothing (backend spec 10 §5.1, §5.3).
  async saveDetails(changes: Partial<PersonDetails>): Promise<void> {
    await this.client.patch('/v1/me/profile/details', changes, { idempotencyKey: this.newKey() });
  }

  async savePayoutUpi({ upiId, upiName, currentPassword }: PayoutUpiChange): Promise<void> {
    await this.client.put('/v1/me/payout-upi', { upiId, upiName, currentPassword }, { idempotencyKey: this.newKey() });
  }
}

export function gearName({ brand, model }: GearItem): string {
  if (brand === 'OTHER') return model;
  const name = GEAR_BRANDS.find(known => known.brand === brand)?.name ?? brand;
  return `${name} ${model}`;
}

export function ageText(birthYear: number, currentYear: number): string {
  return `${currentYear - birthYear} years`;
}

export function experienceText(sinceYear: number, currentYear: number): string {
  const years = currentYear - sinceYear;
  if (years <= 0) return `Since ${sinceYear}`;
  return `${years} ${years === 1 ? 'year' : 'years'}, since ${sinceYear}`;
}

/** The form's own copy of the details, with the typed fields as text. */
export interface DetailsDraft {
  birthYear: string;
  experienceSinceYear: string;
  location: string;
  gear: GearLocker;
  software: string[];
}

export function draftOf({ birthYear, experienceSinceYear, location, gear, software }: PersonDetails): DetailsDraft {
  return { birthYear: String(birthYear ?? ''), experienceSinceYear: String(experienceSinceYear ?? ''), location: location ?? '', gear, software };
}

function readYear(text: string, { from, to, question }: { from: number; to: number; question: string }): number | null {
  const typed = text.trim();
  if (typed === '') return null;
  const year = /^\d{4}$/.test(typed) ? Number(typed) : NaN;
  if (year >= from && year <= to) return year;
  throw new Error(`Enter ${question} as a year from ${from} to ${to}, or leave it empty.`);
}

const MIN_AGE = 14;
const MAX_AGE = 100;
const FIRST_WORK_YEAR = 1950;

/** What the person changed. Only this is sent, so that a form opened long ago cannot undo a change made elsewhere. */
export function readDraft(saved: PersonDetails, draft: DetailsDraft, currentYear: number): Partial<PersonDetails> {
  const typed: PersonDetails = {
    birthYear: readYear(draft.birthYear, { from: currentYear - MAX_AGE, to: currentYear - MIN_AGE, question: 'your birth year' }),
    experienceSinceYear: readYear(draft.experienceSinceYear, { from: FIRST_WORK_YEAR, to: currentYear, question: 'when you started working' }),
    location: draft.location.trim() || null,
    gear: draft.gear,
    software: draft.software,
  };
  const isChanged = (field: string) => JSON.stringify(typed[field as keyof PersonDetails]) !== JSON.stringify(saved[field as keyof PersonDetails]);
  return Object.fromEntries(Object.entries(typed).filter(([field]) => isChanged(field)));
}

/** The backend's limit for the software list and for each gear section. */
export const MAX_LIST_ITEMS = 20;

export function withSoftware(software: string[], typedName: string): string[] {
  const name = typedName.trim();
  if (!name) throw new Error('Type the name of the software first.');
  if (software.some(known => known.toLowerCase() === name.toLowerCase())) throw new Error(`${name} is already in your list.`);
  if (software.length >= MAX_LIST_ITEMS) throw new Error(`You can list at most ${MAX_LIST_ITEMS} programs.`);
  return [...software, name];
}

const MAX_UPI_ID_LENGTH = 100;

/** The backend's rule (backend src/services/payout-upi.service.ts). */
export function isUpiId(upiId: string): boolean {
  return upiId.length <= MAX_UPI_ID_LENGTH && /^[\w.-]+@[\w.-]+$/.test(upiId);
}
