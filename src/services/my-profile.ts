import type { ApiClient } from './api-client.ts';
import { hasShape, isFlag, isListOf, isMoment, isText, isTextOrNull, isWholeNumberOrNull, read } from './answer-shape.ts';
import { ACHIEVEMENT_CATALOG } from '../types/achievements.ts';
import type { AchievementTemplate } from '../types/achievements.ts';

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

export interface Contact {
  name: string;
  phone: string;
}

export interface BadgeAward {
  code: string;
  awardedAt: string;
  awardedByName: string;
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
const isBadgeAnswer = hasShape({ items: isListOf(hasShape({ code: isText, awardedAt: isMoment, awardedByName: isText })) });
const isPayoutUpi = hasShape({ upiId: isTextOrNull, upiName: isTextOrNull, changedAt: value => value === null || isMoment(value) });

export class MyProfileService {
  private client: Pick<ApiClient, 'get' | 'patch' | 'put' | 'request'>;
  private newKey: () => string;

  constructor(client: Pick<ApiClient, 'get' | 'patch' | 'put' | 'request'>, newKey: () => string) {
    this.client = client;
    this.newKey = newKey;
  }

  async profile(): Promise<MyProfile> {
    return read(await this.client.get('/v1/me/profile'), isProfile);
  }

  async payoutUpi(): Promise<PayoutUpi> {
    return read(await this.client.get('/v1/me/payout-upi'), isPayoutUpi);
  }

  async badges(): Promise<BadgeAward[]> {
    return read<{ items: BadgeAward[] }>(await this.client.get('/v1/me/achievements'), isBadgeAnswer).items;
  }

  // A new key each time is safe for all of these: saving the same values again changes nothing (backend spec 10 §5.1, §5.3),
  // and the same photo sent again replaces the first copy, which the backend then deletes.
  async saveContact(changes: Partial<Contact>): Promise<void> {
    await this.client.patch('/v1/me/profile', changes, { idempotencyKey: this.newKey() });
  }

  async saveDetails(changes: Partial<PersonDetails>): Promise<void> {
    await this.client.patch('/v1/me/profile/details', changes, { idempotencyKey: this.newKey() });
  }

  async savePayoutUpi({ upiId, upiName, currentPassword }: PayoutUpiChange): Promise<void> {
    await this.client.put('/v1/me/payout-upi', { upiId, upiName, currentPassword }, { idempotencyKey: this.newKey() });
  }

  async savePhoto(jpeg: Uint8Array<ArrayBuffer>): Promise<void> {
    await this.client.request('/v1/me/photo', { method: 'PUT', body: jpeg, headers: { 'Content-Type': 'image/jpeg' }, idempotencyKey: this.newKey() });
  }

  async removePhoto(): Promise<void> {
    await this.client.request('/v1/me/photo', { method: 'DELETE', idempotencyKey: this.newKey() });
  }
}

/** Stands in for a photo: the first letters of the first and the last name. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/);
  const shown = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return shown.map(word => Array.from(word)[0] ?? '').join('').toUpperCase();
}

/** The app draws the badges, so one that only a newer backend knows is skipped (backend spec 10 §5.2). */
export function knownBadges(awards: BadgeAward[]): (BadgeAward & { look: AchievementTemplate })[] {
  return awards.flatMap(award => {
    const look = ACHIEVEMENT_CATALOG.find(({ code }) => code === award.code);
    return look ? [{ ...award, look }] : [];
  });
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

export function contactOf({ name, phone }: Pick<MyProfile, 'name' | 'phone'>): Contact {
  return { name, phone: phone ?? '' };
}

/**
 * 10 to 15 digits, as the backend asks (backend src/lib/phone.ts). Stricter in two ways: the backend drops letters
 * without a word, and takes a +91 number with a digit missing.
 */
function isPhone(phone: string): boolean {
  if (!/^\+?[\d\s().-]+$/.test(phone)) return false;
  const digits = phone.replace(/\D/g, '');
  if (phone.startsWith('+91')) return digits.length === 12;
  return digits.length >= 10 && digits.length <= 15;
}

/**
 * The profile a draft is compared with after a failed save. The studio may have taken what was sent although no answer
 * came, so those fields are as it holds them now; the others stay as they were when the form opened.
 */
export function afterFailedSave(opened: MyProfile, sentFields: string[], current: MyProfile): MyProfile {
  const withSent = <T extends object>(before: T, now: T): T =>
    ({ ...before, ...Object.fromEntries(Object.entries(now).filter(([field]) => sentFields.includes(field))) });
  return { ...withSent(opened, current), details: withSent(opened.details, current.details) };
}

/** What the person changed. A name or phone they left alone is not checked: older forms saved some that would fail. */
export function readContact(profile: Pick<MyProfile, 'name' | 'phone'>, draft: Contact): Partial<Contact> {
  const saved = contactOf(profile);
  const name = draft.name.trim();
  const phone = draft.phone.trim();
  const changes: Partial<Contact> = {};
  if (name !== saved.name.trim()) {
    if (!name) throw new Error('Enter your name.');
    changes.name = name;
  }
  if (phone !== saved.phone.trim()) {
    if (!isPhone(phone)) throw new Error('Enter a full phone number, for example +91 98300 11222.');
    changes.phone = phone;
  }
  return changes;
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
