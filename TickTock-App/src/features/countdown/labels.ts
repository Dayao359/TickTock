import { t, useLanguage } from '@/shared/i18n';
import type { AnnualDate } from '@/shared/types';
import { parseDay } from './annualDate';

const monthNames = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊'];
const enMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const english = () => useLanguage.getState().language === 'en';

export function monthLabel(month: number, lunar: boolean) {
  if (english()) return lunar ? (month < 0 ? 'Leap ' : 'M') + Math.abs(month) : enMonths[month - 1];
  if (!lunar) return month + '月';
  return (month < 0 ? '闰' : '') + monthNames[Math.abs(month) - 1] + '月';
}
export function dayLabel(day: number, lunar: boolean) {
  if (english()) return String(day);
  if (!lunar) return day + '日';
  if (day === 20) return '二十';
  if (day === 30) return '三十';
  return ['初', '十', '廿'][Math.floor((day - 1) / 10)] + '一二三四五六七八九十'[(day - 1) % 10];
}

export function displayDate(d: Omit<AnnualDate, 'kind'>) {
  const m = monthLabel(d.month, d.lunar), day = dayLabel(d.day, d.lunar);
  if (english()) return m + ' ' + day + (d.year ? ', ' + d.year : '');
  return (d.year ? d.year + '年' : '') + m + day;
}
export function solarLabel(iso: string, showYear = true) {
  if (!Number.isFinite(Date.parse(iso))) return iso;
  const d = parseDay(iso);
  return displayDate({ ...d, lunar: false, year: showYear ? d.year : null });
}
export function weekday(iso: string) {
  return t(['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(iso).getUTCDay()]);
}
