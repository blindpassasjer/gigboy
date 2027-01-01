import { describe, expect, it } from 'vitest';
import { emailHref, gigIsOver, phoneHref } from './gigs';

const at = (time: string) => `2027-01-08T${time}:00.000Z`;
const ms = (time: string) => new Date(at(time)).getTime();

describe('gigIsOver', () => {
  it('waits for the end time', () => {
    const gig = { startsAt: at('12:00'), endsAt: at('18:00') };
    expect(gigIsOver(gig, ms('17:59'))).toBe(false);
    expect(gigIsOver(gig, ms('18:01'))).toBe(true);
  });

  it('allows three hours when there is no end time', () => {
    expect(gigIsOver({ startsAt: at('12:00') }, ms('14:59'))).toBe(false);
    expect(gigIsOver({ startsAt: at('12:00') }, ms('15:01'))).toBe(true);
  });
});

describe('contact links', () => {
  it('turns a written phone number into one to dial', () => {
    expect(phoneHref('+47 400 00 001')).toBe('tel:+4740000001');
    expect(phoneHref('+44 (0)20 7946-0000')).toBe('tel:+442079460000');
    expect(phoneHref('400 00 001')).toBe('tel:40000001');
  });

  it('leaves text that is not a plain number or address alone', () => {
    expect(phoneHref('ask at the bar')).toBeNull();
    expect(phoneHref('400 00 001 or 400 00 002')).toBeNull();
    expect(emailHref('sam@pub.example')).toBe('mailto:sam@pub.example');
    expect(emailHref('a@b.example, c@d.example')).toBeNull();
    expect(emailHref('a@b.example?bcc=x@y.example')).toBeNull();
  });
});
