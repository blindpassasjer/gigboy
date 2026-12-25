import { describe, expect, it } from 'vitest';
import { formatDuration, parseDuration } from './duration';

describe('durations', () => {
  it.each([
    [0, '0:00'], [5, '0:05'], [245, '4:05'], [59.6, '1:00'], [3600, '1:00:00'], [3725, '1:02:05'], [-3, '0:00'],
  ])('%d seconds is shown as %s', (seconds, text) => expect(formatDuration(seconds)).toBe(text));

  it.each([
    ['4:05', 245], [' 3:45 ', 225], ['90', 90], ['3:5', 185], ['75:00', 4500],
  ])('%s is read as %d seconds', (text, seconds) => expect(parseDuration(text)).toBe(seconds));

  it.each(['', ' ', 'long', '3:75', '3:', '-3', '1:75:00'])('"%s" is not a duration', (text) =>
    expect(parseDuration(text)).toBeUndefined());

  it('reads back whatever it shows', () => {
    for (const seconds of [0, 59, 60, 3599, 3600, 3725, 36000]) expect(parseDuration(formatDuration(seconds))).toBe(seconds);
  });
});
