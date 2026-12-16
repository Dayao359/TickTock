import { countdownDate, countdownTarget } from './countdownDate';

test.each(['2026-12-31', '2026-12-31T00:00:00.000Z', '2026-12-31T00:00:00+08:00', '2026-12-31T17:20:00.000Z'])(
  'an existing countdown remains silent when its title changes (%s)', target => {
    expect(countdownDate(target)).toEqual({ day: '2026-12-31', time: '', end: null });
    expect(countdownTarget('2026-12-31', '', target)).toBe(target);
    expect(countdownTarget('2027-01-01', '', target)).toBe('2027-01-01');
  },
);

test.each(['00:00', '07:03', '23:59'])('explicit alarm %s round trips and can be cleared', time => {
  const day = '2027-01-02';
  const saved = countdownTarget(day, time)!;
  const [hours, minutes] = time.split(':').map(Number);
  expect(countdownDate(saved)).toEqual({ day, time, end: new Date(2027, 0, 2, hours, minutes).getTime() });
  expect(countdownTarget(day, time, saved)).toBe(saved);
  expect(countdownTarget(day, '', saved)).toBe(day);
  expect(countdownDate(countdownTarget(day, '', saved)!).end).toBeNull();
});

test('an explicit offset identifies an instant even when read in a different timezone', () => {
  expect(countdownDate('2027-01-02T00:15+08:00').end).toBe(Date.UTC(2027, 0, 1, 16, 15));
  expect(countdownTarget('2027-02-30', '12:00')).toBeNull();
  expect(countdownTarget('2027-02-28', '24:01')).toBeNull();
});
