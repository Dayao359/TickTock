import { describe, it, expect } from 'vitest';
import { backupSchema, displayName, taskSchema, type LocalRecord } from './model';
import { calendarDay, habitProgress } from './habitProgress';
import { planImport } from './backupPlan';
import { calcNextDate } from './repeat';
const profile = '2bd4f185-e36c-46cd-940b-3170f8dadf71';
const group = '7e4bbd72-95ab-4334-b5c1-c9f0843b0a28';
const task = '80c07bfa-7d33-497f-8b00-82e45c77c5a4';
const revision = 'a2f78677-f684-49b6-be7d-87e2feb8b6e5';
const createdAt = '2026-10-01T03:30:00.000Z';
const records: LocalRecord[] = [
  { kind: 'groups', id: group, revision, value: { label: '清单', color: '#34756B' } },
  {
    kind: 'tasks',
    id: task,
    revision,
    value: { ...taskSchema.parse({ title: '带清单的任务', createdAt }), groupId: group },
  },
];
describe('portable mobile workspace', () => {
  it('preserves the phone backup identity, generated avatar and running timer', () => {
    const timer = { id: task, taskId: task, status: 'paused', duration: 1500, left: 500, end: 0, startedAt: createdAt };
    const backup = {
      format: 'TickTock',
      version: 1,
      exportedAt: createdAt,
      profile: { id: profile, name: displayName(profile), avatar: 'tt-avatar:2:3' },
      records,
      preferences: { taskStart: 'lists' },
      timer,
      images: [],
    };
    expect(backupSchema.parse(backup)).toEqual(backup);
    expect(backup.profile.name).toMatch(/^[\u4e00-\u9fff]{2}$/);
    expect(backupSchema.safeParse({ ...backup, version: 2 }).success).toBe(false);
  });
  it('retargets group references for an appended cloud import', () => {
    const plan = planImport(records, records, 'append');
    const g = plan.records.find((r) => r.kind === 'groups'),
      t = plan.records.find((r) => r.kind === 'tasks');
    expect(g.id).not.toBe(group);
    expect(t.value.groupId).toBe(g.id);
  });
  it('keeps month-end recurrence on a valid local calendar day', () => {
    expect(calcNextDate('2028-01-31', 'monthly')).toBe('2028-02-29');
    expect(calcNextDate('2026-12-11', 'weekday')).toBe('2026-12-14');
  });
  it('retains mobile recurring schedules through a browser backup import and export', () => {
    const schedule = {repeat:'WEEKLY', repeatDays:40, repeatAnchor:6, scheduleZone:'Asia/Shanghai', reminder:'2026-12-10T16:15:00Z'};
    const source = records.map(row => row.kind==='tasks' ? {...row,value:{...row.value,...schedule}} : row);
    const planned = planImport(source,[], 'append');
    const fixture = {format:'TickTock',version:1,exportedAt:createdAt,profile:{id:profile,name:'日程',avatar:'tt-avatar:2:3'},images:[],preferences:{},records:planned.records};
    const exported = backupSchema.parse(JSON.parse(JSON.stringify(fixture)));
    expect(exported.records.find(r=>r.kind==='tasks')?.value).toMatchObject(schedule);
  });
  it('uses the habit timezone and daily cap when counting a streak', () => {
    expect(calendarDay(new Date('2026-03-09T03:00:00Z'), 'America/New_York')).toBe('2026-03-08');
    const goal = { countMode: 'daily', dayMode: 'streak', targetCount: 2, targetDays: 2 };
    const entries = ['2026-03-07', '2026-03-07', '2026-03-08'].map((day) => ({ day }));
    expect(habitProgress(goal, entries, '2026-03-08').eligible).toBe(false);
    expect(habitProgress(goal, [...entries, { day: '2026-03-08' }], '2026-03-08').eligible).toBe(true);
  });
  it('opens weekly habit records exported by the app without completing an ongoing goal', () => {
    const goal = { countMode: 'weekly', dayMode: 'cumulative', targetCount: 2, targetDays: 0 };
    const entries = ['2026-12-07', '2026-12-07', '2026-12-09'].map(day => ({ day }));
    const p = habitProgress(goal, entries, '2026-12-13');
    expect(p.week?.filter(day => day.checked)).toHaveLength(2);
    expect(p.qualifiedWeeks).toBe(1);
    expect(p.eligible).toBe(false);
    expect(habitProgress(goal, entries, '2026-12-14').week?.some(day => day.checked)).toBe(false);
  });
});
