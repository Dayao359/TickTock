import { useWorkspaceRefresh } from '../realtime/workspace';
import { accountKey } from '../../../endpoints';
import { useAuth } from '../store/AuthStore';
import { useState, useEffect, useCallback } from 'react';
import { Hourglass, Plus, Trash2, X, Calendar } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useToast } from '../contexts/ToastContext';
import DatePicker from '../components/DatePicker';
import type { CountdownEvent } from '@ticktock/shared-types/customer';
import { useWorkspace } from '../mobile/workspace';

const COLORS = ['#5B5FEF', '#FF6B6B', '#22C55E', '#F59E0B', '#EC4899', '#06B6D4', '#8B5CF6'];

function loadEventsFromLocal(key: string): CountdownEvent[] {
  try {
    const events = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(events) ? events : [];
  } catch {
    return [];
  }
}

function calcRemaining(target: string) {
  const diff = new Date(target).getTime() - Date.now();
  if (diff <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true };
  return {
    days: Math.floor(diff / 86400000),
    hours: Math.floor((diff % 86400000) / 3600000),
    minutes: Math.floor((diff % 3600000) / 60000),
    seconds: Math.floor((diff % 60000) / 1000),
    expired: false,
  };
}

export default function CountdownTimer() {
  const { showToast } = useToast();
  const { client: apiClient, profileId } = useWorkspace();
  const { user } = useAuth();
  const cache = profileId ? null : 'ticktock_countdowns/' + accountKey(user.id);
  const [events, setEvents] = useState<CountdownEvent[]>(() => cache ? loadEventsFromLocal(cache) : []);
  const [showForm, setShowForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDate, setNewDate] = useState('');
  const [newColor, setNewColor] = useState(COLORS[0]);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [, setTick] = useState(0);

  const [revision, setRevision] = useState(0);
  useWorkspaceRefresh(['countdown-events'], () => setRevision(n => n + 1));
  useEffect(() => {
    let active = true;
    apiClient.get('/countdown-events', { silent: revision > 0 })
      .then(({ data }) => { if (active && Array.isArray(data)) setEvents(data); })
      .catch(() => { /* Keep the last successful list. */ });
    return () => { active = false; };
  }, [apiClient, revision]);

  // Persist to localStorage as cache
  useEffect(() => {
    if (cache) localStorage.setItem(cache, JSON.stringify(events));
  }, [events, cache]);

  // Tick every second
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const addEvent = useCallback(async () => {
    if (!newTitle.trim() || !newDate) {
      showToast('请填写标题和目标日期', 'error');
      return;
    }
    try {
      const result = await apiClient.post('/countdown-events', { title: newTitle.trim(), targetDate: newDate, color: newColor });
      setEvents(prev => [...prev.filter(e => e.id !== result.data.id), result.data]);
      setNewTitle('');
      setNewDate('');
      setShowForm(false);
      showToast('倒计时已创建', 'success');
    } catch { /* Leave the form open if the server did not acknowledge the change. */ }
  }, [apiClient, newTitle, newDate, newColor, showToast]);

  const deleteEvent = useCallback(async (id: string) => {
    try {
      await apiClient.delete('/countdown-events/' + id);
      setEvents(prev => prev.filter(e => e.id !== id));
      showToast('已删除倒计时', 'info');
    } catch { /* Preserve the list on error. */ }
  }, [apiClient, showToast]);

  return (
    <div className="h-full bg-surface flex flex-col overflow-hidden">
      <div className="h-14 flex items-center justify-between px-6 border-b border-gray-100 flex-shrink-0">
        <div className="flex items-center gap-3">
          <Hourglass className="w-5 h-5 text-primary" />
          <h2 className="text-lg font-semibold text-gray-800">倒数沙漏</h2>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-primary bg-primary/10 hover:bg-primary/20 rounded-lg transition-colors active:scale-95"
        >
          <Plus className="w-4 h-4" />
          新建倒计时
        </button>
      </div>

      {/* Add form */}
      <AnimatePresence>
        {showForm && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-visible border-b border-gray-100 flex-shrink-0"
          >
            <div className="p-4 flex items-end gap-3">
              <div className="flex-1">
                <label className="block text-xs text-gray-500 mb-1">标题</label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="例如：项目上线"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') addEvent();
                  }}
                />
              </div>
              <div className="relative">
                <label className="block text-xs text-gray-500 mb-1">目标日期</label>
                <button
                  type="button"
                  onClick={() => setShowDatePicker((p) => !p)}
                  className="flex items-center gap-2 px-3 py-2 border border-gray-200 rounded-lg text-sm hover:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-colors"
                >
                  <Calendar className="w-4 h-4 text-primary" />
                  <span className={newDate ? 'text-gray-800' : 'text-gray-400'}>{newDate || '选择日期'}</span>
                </button>
                {showDatePicker && (
                  <div className="absolute top-full left-0 mt-1 z-30">
                    <DatePicker
                      value={newDate}
                      onChange={(date) => setNewDate(date)}
                      onClose={() => setShowDatePicker(false)}
                    />
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">颜色</label>
                <div className="flex gap-1.5">
                  {COLORS.map((c) => (
                    <button
                      key={c}
                      onClick={() => setNewColor(c)}
                      className={`w-7 h-7 rounded-full transition-all active:scale-90 ${newColor === c ? 'ring-2 ring-offset-2 ring-gray-400 scale-110' : ''}`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
              <button
                onClick={addEvent}
                className="px-4 py-2 bg-primary text-white text-sm font-medium rounded-lg hover:bg-primary/90 transition-colors active:scale-95"
              >
                创建
              </button>
              <button
                onClick={() => setShowForm(false)}
                className="p-2 text-gray-400 hover:text-gray-600 transition-colors active:scale-95"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Countdown cards */}
      <div className="flex-1 overflow-y-auto p-6">
        {events.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-gray-400">
            <Hourglass className="w-16 h-16 mb-4 opacity-20" />
            <p className="text-sm">还没有倒计时，点击上方创建一个</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <AnimatePresence>
              {events.map((event) => {
                const remaining = calcRemaining(event.targetDate);
                return (
                  <motion.div
                    key={event.id}
                    layout
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    className="bg-surface rounded-xl shadow-sm border border-gray-100 overflow-hidden group"
                  >
                    <div className="h-1.5" style={{ backgroundColor: event.color }} />
                    <div className="p-5">
                      <div className="flex items-start justify-between mb-4">
                        <div>
                          <h3 className="font-semibold text-gray-800">{event.title}</h3>
                          <p className="text-xs text-gray-400 mt-0.5">{event.targetDate}</p>
                        </div>
                        <button
                          onClick={() => deleteEvent(event.id)}
                          className="opacity-0 group-hover:opacity-100 p-1.5 text-gray-400 hover:text-error hover:bg-error/10 rounded-md transition-all active:scale-95"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {remaining.expired ? (
                        <div className="text-center py-3">
                          <span className="text-lg font-bold" style={{ color: event.color }}>
                            🎉 已到达！
                          </span>
                        </div>
                      ) : (
                        <div className="grid grid-cols-4 gap-2 text-center">
                          {[
                            { value: remaining.days, label: '天' },
                            { value: remaining.hours, label: '时' },
                            { value: remaining.minutes, label: '分' },
                            { value: remaining.seconds, label: '秒' },
                          ].map((item, i) => (
                            <div key={i}>
                              <div className="text-2xl font-bold tabular-nums" style={{ color: event.color }}>
                                {String(item.value).padStart(2, '0')}
                              </div>
                              <div className="text-xs text-gray-400 mt-1">{item.label}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  );
}
