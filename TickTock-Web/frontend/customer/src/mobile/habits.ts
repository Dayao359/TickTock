export const habitIcons = [
  ['book-outline', '阅读'],
  ['walk-outline', '运动'],
  ['water-outline', '喝水'],
  ['moon-outline', '早睡'],
  ['leaf-outline', '叶子'],
  ['star-outline', '星星'],
] as const;
export const habitColors = [
  ['#34756B', '松绿'],
  ['#447DC3', '湖蓝'],
  ['#9065AC', '紫藤'],
  ['#B95C47', '陶红'],
  ['#AB7833', '琥珀'],
  ['#62728A', '石板灰'],
] as const;
export interface HabitGoal {
  name: string;
  icon: (typeof habitIcons)[number][0];
  color: string;
  countMode: 'daily' | 'total' | 'weekly';
  dayMode: 'streak' | 'cumulative';
  targetCount: number;
  targetDays: number;
  reward: string;
}
export interface HabitCard extends HabitGoal {
  id: string;
  timeZone: string;
  today: string;
  lastEntryId: string | null;
  todayCount: number;
  totalCount: number;
  days: number;
  completedAt: string | null;
  claimedAt: string | null;
  history: { day: string; count: number }[];
  week?: { day: string; checked: boolean }[];
  qualifiedWeeks?: number;
}

export const suggestions = [
  {
    name: '阅读',
    icon: 'book-outline',
    color: '#34756B',
    targetCount: 1,
    targetDays: 7,
    countMode: 'daily',
    dayMode: 'streak',
    reward: '看一场电影',
  },
  {
    name: '运动',
    icon: 'walk-outline',
    color: '#B95C47',
    targetCount: 3,
    targetDays: 3,
    countMode: 'total',
    dayMode: 'cumulative',
    reward: '享受一顿喜欢的午餐',
  },
  {
    name: '喝水',
    icon: 'water-outline',
    color: '#447DC3',
    targetCount: 4,
    targetDays: 7,
    countMode: 'daily',
    dayMode: 'cumulative',
    reward: '喝一杯喜欢的茶',
  },
  {
    name: '早睡',
    icon: 'moon-outline',
    color: '#9065AC',
    targetCount: 1,
    targetDays: 5,
    countMode: 'daily',
    dayMode: 'streak',
    reward: '安排一个悠闲的早晨',
  },
] as const;
