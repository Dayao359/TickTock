import { BarChart3, CheckSquare, Clock3, Grid3X3, Hourglass } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export const feedbackEmail = import.meta.env.VITE_FEEDBACK_EMAIL?.trim();
export const siteUrl = import.meta.env.VITE_SITE_URL?.trim() || window.location.origin + '/';

export type MobileTab = 'tasks' | 'matrix' | 'focus' | 'countdown' | 'stats';

export const TAB_CONFIG: Record<
  MobileTab,
  { label: string; title: string; icon: LucideIcon; text: string; bg: string; hex: string }
> = {
  tasks: { label: '任务', title: 'Tasks', icon: CheckSquare, text: 'text-blue-600', bg: 'bg-blue-50', hex: '#2563EB' },
  matrix: {
    label: '矩阵',
    title: 'Matrix',
    icon: Grid3X3,
    text: 'text-purple-600',
    bg: 'bg-purple-50',
    hex: '#9333EA',
  },
  focus: { label: '专注', title: 'Focus', icon: Clock3, text: 'text-orange-600', bg: 'bg-orange-50', hex: '#EA580C' },
  countdown: {
    label: '沙漏',
    title: 'Timer',
    icon: Hourglass,
    text: 'text-green-600',
    bg: 'bg-green-50',
    hex: '#16A34A',
  },
  stats: { label: '统计', title: 'Stats', icon: BarChart3, text: 'text-cyan-600', bg: 'bg-cyan-50', hex: '#0891B2' },
};
