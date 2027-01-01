import type { Gig } from '../types';

/** How long a gig without an end time is taken to last. */
const ASSUMED_LENGTH_MS = 3 * 60 * 60 * 1000;

/** True once the gig has ended, so a show that is on right now still counts as upcoming. */
export function gigIsOver(gig: Pick<Gig, 'startsAt' | 'endsAt'>, nowMs: number): boolean {
  const end = gig.endsAt ? new Date(gig.endsAt).getTime() : new Date(gig.startsAt).getTime() + ASSUMED_LENGTH_MS;
  return end < nowMs;
}

/** A `tel:` address for a phone number as people write it, or null when there is no number in it. */
export function phoneHref(phone: string): string | null {
  // "+47 (0)400 00 001": the zero in brackets is left out when dialling with the country code.
  const number = phone.trim().replace(/^(\+.*?)\(0\)/, '$1');
  // Only a plain number becomes a link: "call Sam on 400 00 001 or 2" would dial nonsense.
  if (!/^\+?[\d\s().\-/]+$/.test(number)) return null;
  const digits = number.replace(/\D/g, '');
  return digits.length >= 3 ? `tel:${number.startsWith('+') ? '+' : ''}${digits}` : null;
}

/** A `mailto:` address, or null when the text isn't a single email address. */
export function emailHref(email: string): string | null {
  const address = email.trim();
  return /^[^\s@,;?&]+@[^\s@,;?&]+$/.test(address) ? `mailto:${address}` : null;
}

/** A map search for the place; phones with a maps app for it open that instead of the browser. */
export function mapHref(place: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
}
