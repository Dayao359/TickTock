import React, { useState, useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface DatePickerProps {
  value: string; // YYYY-MM-DD or ''
  onChange: (date: string) => void;
  onClose: () => void;
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

export default function DatePicker({ value, onChange, onClose }: DatePickerProps) {
  const [today] = useState(() => new Date());
  const todayStr = today.toLocaleDateString('sv-SE');
  const initialDate = value ? new Date(value + 'T00:00:00') : today;
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());

  const days = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startDay = first.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevDays = new Date(viewYear, viewMonth, 0).getDate();
    const cells: { day: number; date: string; inMonth: boolean; isToday: boolean; isSelected: boolean }[] = [];

    // 上月末尾
    for (let i = startDay - 1; i >= 0; i--) {
      const d = prevDays - i;
      const m = viewMonth === 0 ? 11 : viewMonth - 1;
      const y = viewMonth === 0 ? viewYear - 1 : viewYear;
      const date = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, date, inMonth: false, isToday: date === todayStr, isSelected: date === value });
    }
    // 本月
    for (let d = 1; d <= daysInMonth; d++) {
      const date = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, date, inMonth: true, isToday: date === todayStr, isSelected: date === value });
    }
    // 下月开头（补齐到 42 天 = 6行）
    const remaining = 42 - cells.length;
    for (let d = 1; d <= remaining; d++) {
      const m = viewMonth === 11 ? 0 : viewMonth + 1;
      const y = viewMonth === 11 ? viewYear + 1 : viewYear;
      const date = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, date, inMonth: false, isToday: date === todayStr, isSelected: date === value });
    }
    return cells;
  }, [viewYear, viewMonth, value, todayStr]);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else setViewMonth((m) => m - 1);
  };
  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else setViewMonth((m) => m + 1);
  };
  const goToday = () => {
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
  };

  const monthLabel = `${viewYear}年${viewMonth + 1}月`;

  const quickDates = [
    { label: '今天', date: todayStr },
    { label: '明天', date: new Date(today.getTime() + 86400000).toLocaleDateString('sv-SE') },
    { label: '后天', date: new Date(today.getTime() + 172800000).toLocaleDateString('sv-SE') },
    {
      label: '下周一',
      date: (() => {
        const d = new Date(today);
        d.setDate(d.getDate() + (((8 - d.getDay()) % 7) || 7));
        return d.toLocaleDateString('sv-SE');
      })(),
    },
    { label: '无日期', date: '' },
  ];

  return (
    <div
      className="bg-surface rounded-xl shadow-2xl border border-gray-100 overflow-hidden w-[300px] max-w-full"
      onClick={(e) => e.stopPropagation()}
    >
      {/* 快捷选项 */}
      <div className="flex gap-1.5 px-3 pt-3 pb-2 border-b border-gray-100 flex-wrap">
        {quickDates.map((q) => (
          <button
            key={q.label}
            onClick={() => {
              onChange(q.date);
              onClose();
            }}
            className={`px-2.5 py-1 text-xs rounded-full font-medium transition-colors ${
              value === q.date ? 'bg-primary text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {q.label}
          </button>
        ))}
      </div>

      {/* 月份导航 */}
      <div className="flex items-center justify-between px-3 py-2">
        <button
          onClick={prevMonth}
          className="p-1 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button onClick={goToday} className="text-sm font-semibold text-gray-800 hover:text-primary transition-colors">
          {monthLabel}
        </button>
        <button
          onClick={nextMonth}
          className="p-1 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* 星期表头 */}
      <div className="grid grid-cols-7 px-3">
        {WEEKDAYS.map((w) => (
          <div key={w} className="text-center text-xs font-medium text-gray-400 py-1">
            {w}
          </div>
        ))}
      </div>

      {/* 日期网格 */}
      <div className="grid grid-cols-7 gap-0.5 px-3 pb-3">
        {days.map((cell, i) => (
          <button
            key={i}
            onClick={() => {
              onChange(cell.date);
              onClose();
            }}
            className={`w-9 h-9 rounded-lg text-sm flex items-center justify-center transition-all ${
              cell.isSelected
                ? 'bg-primary text-white font-bold shadow-sm'
                : cell.isToday
                  ? 'bg-primary/10 text-primary font-semibold ring-1 ring-primary/30'
                  : cell.inMonth
                    ? 'text-gray-800 hover:bg-gray-100'
                    : 'text-gray-300 hover:bg-gray-50'
            }`}
          >
            {cell.day}
          </button>
        ))}
      </div>
    </div>
  );
}
