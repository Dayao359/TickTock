// Mainland China, State Council General Office annual notices (inclusive MMDD ranges).
// The App and backend build independently. Keep their schedule data and algorithms in sync.
export type WorkCalendar = {
  version: number;
  holidays: [number, number, string][];
  makeup: number[];
};

const bundledCalendars: Record<number, WorkCalendar> = {
  // https://www.beijing.gov.cn/fuwu/bmfw/sy/jrts/202310/t20231025_3286455.html
  2024: {
    version: 20231025,
    holidays: [
      [101, 101, '元旦'], [210, 217, '春节'], [404, 406, '清明'], [501, 505, '劳动节'],
      [610, 610, '端午'], [915, 917, '中秋'], [1001, 1007, '国庆'],
    ],
    makeup: [204, 218, 407, 428, 511, 914, 929, 1012],
  },
  // https://www.forestry.gov.cn/c/www/szxx/594663.jhtml
  2025: {
    version: 20241112,
    holidays: [
      [101, 101, '元旦'], [128, 204, '春节'], [404, 406, '清明'], [501, 505, '劳动节'],
      [531, 602, '端午'], [1001, 1008, '国庆中秋'],
    ],
    makeup: [126, 208, 427, 928, 1011],
  },
  // https://www.beijing.gov.cn/zhengce/zhengcefagui/202511/t20251104_4258873.html
  2026: {
    version: 20251104,
    holidays: [
      [101, 103, '元旦'], [215, 223, '春节'], [404, 406, '清明'], [501, 505, '劳动节'],
      [619, 621, '端午'], [925, 927, '中秋'], [1001, 1007, '国庆'],
    ],
    makeup: [104, 214, 228, 509, 920, 1010],
  },
  // https://www.dxh.gov.cn/ZWGK/zc_zwgk/ZFWJ/TZGG/202611/t20261106_2875104.shtml
  2027: {
    version: 20261105,
    holidays: [
      [101, 103, '元旦'], [205, 213, '春节'], [403, 405, '清明'], [501, 505, '劳动节'],
      [609, 609, '端午'], [915, 915, '中秋'], [1001, 1007, '国庆'],
    ],
    makeup: [131, 214, 508, 926, 1009],
  },
};

export const WORK_CALENDARS = { ...bundledCalendars };

export function resetWorkCalendars() {
  for (const year of Object.keys(WORK_CALENDARS)) delete WORK_CALENDARS[Number(year)];
  Object.assign(WORK_CALENDARS, bundledCalendars);
}

function calendarDate(year: number, mmdd: number) {
  if (!Number.isInteger(mmdd) || mmdd < 101 || mmdd > 1231) return NaN;
  const value = Date.UTC(year, Math.floor(mmdd / 100) - 1, mmdd % 100);
  return new Date(value).getUTCDate() === mmdd % 100 ? value : NaN;
}

// Validate a complete year before replacing the last usable online/offline calendar.
export function installWorkCalendar(year: number, data: unknown): boolean {
  if (!Number.isInteger(year) || year < 1900 || year > 2199 || !data || typeof data !== 'object') return false;
  const { version, holidays, makeup } = data as WorkCalendar;
  if (!Number.isSafeInteger(version) || version < (WORK_CALENDARS[year]?.version ?? 1) ||
      !Array.isArray(holidays) || holidays.length < 1 || holidays.length > 32 ||
      !Array.isArray(makeup) || makeup.length > 64) return false;
  let last = 0;
  const ranges: WorkCalendar['holidays'] = [];
  for (const entry of holidays) {
    if (!Array.isArray(entry) || entry.length !== 3) return false;
    const [first, end, label] = entry;
    const span = calendarDate(year, end) - calendarDate(year, first);
    if (!Number.isFinite(span) || span < 0 || span > 30 * 86400000 || first <= last ||
        typeof label !== 'string' || !label.trim() || label.length > 16) return false;
    ranges.push([first, end, label]);
    last = end;
  }
  for (const date of makeup) {
    const day = new Date(calendarDate(year, date)).getUTCDay();
    if ((day !== 0 && day !== 6) || ranges.some(([start, end]) => start <= date && date <= end)) return false;
  }
  WORK_CALENDARS[year] = { version, holidays: ranges, makeup: [...makeup] };
  return true;
}

export function dayInfo(date: string) {
  const data = WORK_CALENDARS[Number(date.slice(0, 4))];
  const md = Number(date.slice(5, 7)) * 100 + Number(date.slice(8, 10));
  const makeup = data?.makeup.includes(md) ?? false;
  const holiday = data?.holidays.find(([start, end]) => start <= md && md <= end)?.[2] ?? null;
  const weekday = new Date(date + 'T00:00:00Z').getUTCDay();
  return { working: makeup || (!holiday && weekday > 0 && weekday < 6), makeup, holiday, estimated: !data };
}

// A weekend-only "skip" rule has no possible occurrence beyond published makeup days.
export function nextMakeupDay(after: string, mask: number) {
  let next: string | null = null;
  for (const [year, data] of Object.entries(WORK_CALENDARS)) {
    for (const mmdd of data.makeup) {
      const date = new Date(calendarDate(Number(year), mmdd));
      if (!(mask & (1 << date.getUTCDay()))) continue;
      const day = date.toISOString().slice(0, 10);
      if (day > after && (!next || day < next)) next = day;
    }
  }
  return next;
}
