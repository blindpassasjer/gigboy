import { describe, expect, it } from 'vitest';
import type { Band, GigAvailability } from '../types';
import { countAnswers, memberAnswers } from './gigAvailability';

const band = {
  id: 'b', name: 'B', ownerId: 'a', createdAt: '',
  memberIds: ['a', 'b', 'c', 'd'],
  memberRoles: {}, memberEmails: { d: 'd@example.com' },
  memberUsernames: { a: 'anna', b: 'bo', c: 'cy' },
  memberFullNames: { b: 'Bo Berg' }, memberAvatars: {},
} as unknown as Band;

const answer = (userId: string, status: GigAvailability['status']): GigAvailability =>
  ({ gigId: 'g', userId, status, updatedAt: '' });

describe('gig availability helpers', () => {
  it('lists every member, answered first (yes, maybe, no), then by name', () => {
    const rows = memberAnswers(band, [answer('c', 'no'), answer('a', 'maybe'), answer('b', 'yes'), answer('gone', 'yes')]);
    expect(rows.map((r) => `${r.name}:${r.status}`)).toEqual(['Bo Berg:yes', 'anna:maybe', 'cy:no', 'd@example.com:none']);
  });

  it('counts only current members', () => {
    expect(countAnswers(band, [answer('a', 'yes'), answer('gone', 'no')])).toEqual({ yes: 1, maybe: 0, no: 0, none: 3 });
  });
});
