const INDIA_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * The day of a shoot, "YYYY-MM-DD". The API sends the date and time the studio typed, written as if they were UTC
 * (backend shoot.schema.ts, 2026-12-28), so these are read off the text and never converted.
 */
export function shootDay(eventDate: string): string {
  return eventDate.slice(0, 10);
}

/** The start time the studio typed, or null when it gave only a date, which is stored as midnight. */
export function shootTime(eventDate: string): string | null {
  const [hours, minutes] = eventDate.slice(11, 16).split(':').map(Number);
  if (hours === 0 && minutes === 0) return null;
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
}

/** The calendar day in India at a real moment: now, an order date or a payment date. Never for a shoot's eventDate. */
export function indianDay(moment: Date): string {
  return new Date(moment.getTime() + INDIA_OFFSET_MS).toISOString().slice(0, 10);
}

export function currentIndianYear(): number {
  return Number(indianDay(new Date()).slice(0, 4));
}

export function monthOf(day: string): string {
  return day.slice(0, 7);
}

function monthParts(month: string) {
  const [year, number] = month.split('-').map(Number);
  return { year, monthIndex: number - 1 };
}

export function addMonths(month: string, count: number): string {
  const { year, monthIndex } = monthParts(month);
  return new Date(Date.UTC(year, monthIndex + count, 1)).toISOString().slice(0, 7);
}

export function monthLabel(month: string): string {
  const { year, monthIndex } = monthParts(month);
  return `${MONTHS[monthIndex]} ${year}`;
}

export function shortMonth(day: string): string {
  return MONTHS[monthParts(day).monthIndex].slice(0, 3);
}

export function dayNumber(day: string): number {
  return Number(day.slice(8, 10));
}

export function dayLabel(day: string): string {
  const weekday = WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()];
  return `${weekday}, ${dayNumber(day)} ${shortMonth(day)} ${day.slice(0, 4)}`;
}

/** The days of a month in rows of seven from Monday, with null in the cells outside the month. */
export function monthGrid(month: string): (string | null)[] {
  const { year, monthIndex } = monthParts(month);
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const blanksBefore = (new Date(Date.UTC(year, monthIndex, 1)).getUTCDay() + 6) % 7;
  const cells: (string | null)[] = Array.from({ length: blanksBefore }, () => null);
  for (let day = 1; day <= daysInMonth; day += 1) cells.push(`${month}-${String(day).padStart(2, '0')}`);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function formatPaise(paise: number): string {
  const rupees = Math.abs(paise) / 100;
  const decimals = Number.isInteger(rupees) ? 0 : 2;
  const amount = rupees.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return `${paise < 0 ? '-' : ''}₹${amount}`;
}
