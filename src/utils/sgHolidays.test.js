import { SG_HOLIDAYS_2027, isHoliday, holidayName } from './sgHolidays';

describe('2027 public holidays', () => {
  it('lists the 11 gazetted holidays plus the observed Monday', () => {
    expect(SG_HOLIDAYS_2027).toHaveLength(12);
    expect(new Set(SG_HOLIDAYS_2027.map((h) => h.date)).size).toBe(12);
  });
  it('is included in the lookup, alongside 2026', () => {
    SG_HOLIDAYS_2027.forEach((h) => expect(holidayName(h.date)).toBe(h.name));
    expect(isHoliday('2026-12-25')).toBe(true);
    expect(isHoliday('2027-02-09')).toBe(false);
  });
  it('observes Chinese New Year on Monday 8 Feb, as 7 Feb is a Sunday', () => {
    expect(new Date('2027-02-07T00:00:00Z').getUTCDay()).toBe(0);
    expect(holidayName('2027-02-08')).toBe('Chinese New Year (observed)');
  });
});
