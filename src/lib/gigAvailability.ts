import type { AvailabilityStatus, Band, GigAvailability } from '../types';

export const AVAILABILITY_STATUSES: AvailabilityStatus[] = ['yes', 'maybe', 'no'];

/** A member's answer for one gig, with 'none' for "hasn't answered". */
export type MemberAnswer = AvailabilityStatus | 'none';

const ORDER: Record<MemberAnswer, number> = { yes: 0, maybe: 1, no: 2, none: 3 };

export type AvailabilityCounts = Record<MemberAnswer, number>;

export function memberName(band: Band, userId: string): string {
  return band.memberFullNames[userId] || band.memberUsernames[userId] || band.memberEmails[userId] || userId;
}

/**
 * Every current member with their answer for one gig, sorted yes → maybe → no → not answered, then by
 * name. Answers from people no longer in the band are left out.
 */
export function memberAnswers(band: Band, answers: GigAvailability[]) {
  const byUser = new Map(answers.map((a) => [a.userId, a.status]));
  return band.memberIds
    .map((userId) => ({ userId, name: memberName(band, userId), status: byUser.get(userId) ?? ('none' as MemberAnswer) }))
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name));
}

export function countAnswers(band: Band, answers: GigAvailability[]): AvailabilityCounts {
  const counts: AvailabilityCounts = { yes: 0, maybe: 0, no: 0, none: 0 };
  for (const member of memberAnswers(band, answers)) counts[member.status] += 1;
  return counts;
}
