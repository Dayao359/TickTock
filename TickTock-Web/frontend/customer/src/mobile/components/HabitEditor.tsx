import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { DrawerIcon } from './DrawerIcon';
import { habitColors, habitIcons, suggestions, type HabitCard, type HabitGoal } from '../habits';
import { tr } from '../language';
import { useWorkspace } from '../workspace';
import { TimerDialog } from './TimerDialog';

export function HabitIcon({ icon, size = 24 }: { icon: HabitGoal['icon']; size?: number }) {
  const name = habitIcons.some(([key]) => key === icon) ? icon : 'leaf-outline';
  return <DrawerIcon name={name} size={size} />;
}

export function WeeklyProgress({ card }: { card: HabitCard }) {
  const week = card.week ?? [];
  const checked = week.filter(day => day.checked).length;
  return <span className="timer-week">
    <strong>{tr('本周 {0}/{1} 天', checked, card.targetCount)}</strong>
    <span className="timer-week-days">
      {week.map(({ day, checked: marked }, index) => <span key={day}
        aria-label={tr('{0}，{1}', day, tr(marked ? '已打卡' : '未打卡'))}>
        {tr('一二三四五六日'[index])}
        <i data-marked={marked} aria-current={card.today === day ? 'date' : undefined}>
          {marked && <DrawerIcon name="checkmark" size={13} />}
        </i>
      </span>)}
    </span>
    {card.targetDays > 0 && <span>{tr('已达标 {0}/{1} 周', card.qualifiedWeeks ?? 0, card.targetDays)}
      {card.completedAt && !card.claimedAt && card.reward ? ' · ' + tr('可领取奖励') : ''}
    </span>}
  </span>;
}

function Field({ title, children }: { title: string; children: ReactNode }) {
  return <div className="timer-field">{title}{children}</div>;
}

function Amount({ label, value, change, placeholder }: {
  label: string; value: string; change: (value: string) => void; placeholder?: string;
}) {
  return <input className="timer-input" inputMode="numeric" aria-label={label}
    value={value} maxLength={4} placeholder={placeholder} onFocus={e => e.target.select()}
    onChange={e => change(e.target.value.replace(/\D/g, ''))} />;
}

export function HabitEditor({ card, source, close, changed }: {
  card?: HabitCard; source: DOMRect; close: () => void; changed: (card: HabitCard) => void;
}) {
  const { client } = useWorkspace();
  const [name, setName] = useState(card?.name ?? '');
  const [icon, setIcon] = useState<HabitGoal['icon']>(card?.icon ?? 'leaf-outline');
  const [color, setColor] = useState<string>(card?.color ?? habitColors[0][0]);
  const [mode, setMode] = useState<HabitGoal['countMode']>(card?.countMode ?? 'daily');
  const [dayMode, setDayMode] = useState<HabitGoal['dayMode']>(card?.dayMode ?? 'streak');
  const [count, setCount] = useState(String(card?.countMode === 'weekly' ? 1 : card?.targetCount ?? 1));
  const [days, setDays] = useState(String(card?.countMode === 'weekly' ? 7 : card?.targetDays ?? 7));
  const [weeklyDays, setWeeklyDays] = useState(card?.countMode === 'weekly' ? card.targetCount : 3);
  const [weeks, setWeeks] = useState(card?.countMode === 'weekly' && card.targetDays ? String(card.targetDays) : '');
  const [reward, setReward] = useState(card?.reward ?? '');
  const [expanded, setExpanded] = useState<DOMRect>();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [requestId] = useState(() => crypto.randomUUID());
  const locked = useRef(false);
  const weekly = mode === 'weekly';
  const validAmount = (v: string) => /^[1-9]\d{0,3}$/.test(v);
  const valid = !!name.trim() && (weekly ? !weeks || validAmount(weeks) : [count, days].every(validAmount));

  function suggest(item: typeof suggestions[number]) {
    setName(tr(item.name));
    setIcon(item.icon);
    setColor(item.color);
    setCount(String(item.targetCount));
    setDays(String(item.targetDays));
    setMode(item.countMode);
    setDayMode(item.dayMode);
    setReward(tr(item.reward));
  }

  async function save(claim = false) {
    if (locked.current || saved || (!claim && !valid)) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      if (claim && card) {
        const { data } = await client.post('/habits/' + card.id + '/claim');
        changed(data);
        return;
      }
      const goal = {
        name: name.trim(), icon, color, countMode: mode, dayMode: weekly ? 'cumulative' : dayMode,
        targetCount: weekly ? weeklyDays : Number(count),
        targetDays: weekly ? Number(weeks) : Number(days),
        reward: weekly && !weeks ? '' : reward.trim(),
      };
      const { data } = card ? await client.patch('/habits/' + card.id, goal)
        : await client.post('/habits', { ...goal, requestId, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' });
      changed(data);
      setSaved(true);
    } catch {
      setError(tr(card ? '保存失败，请重试' : '创建失败，请重试'));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  const submit = <button className="timer-submit" disabled={!valid || busy || saved}>
    {tr(busy ? '保存中…' : card ? '保存修改' : '创建卡片')}
  </button>;
  const errorLabel = error && <p className="timer-error" role="alert">{error}</p>;
  const amount = <Amount label={tr('目标次数')} value={count} change={setCount} />;
  const formSubmit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void save(); };
  const title = tr(card ? '打卡详情' : '新建打卡卡片');
  return <>
    {!card && <TimerDialog kind="habit" title={title} source={source} busy={busy}
      saved={saved && !expanded} onClose={close}>
      <form className="timer-fields" onSubmit={formSubmit}>
        <Field title={tr('打卡名称')}>
          <input className="timer-input" aria-label={tr('打卡名称')} placeholder={tr('打卡名称')}
            value={name} maxLength={60} onChange={e => setName(e.target.value)} />
        </Field>
        {weekly ? <p className="timer-muted">{tr('每周任选 {0} 天', weeklyDays)}</p> : <>
          <div className="timer-pair">
            <Field title={tr('次数规则')}>
              <button type="button" className="timer-input timer-spread" onClick={() => setMode(mode === 'daily' ? 'total' : 'daily')}>
                {tr(mode === 'daily' ? '每天' : '目标总次数')}<DrawerIcon name="swap-horizontal" size={16} />
              </button>
            </Field>
            <Field title={tr('目标次数')}>{amount}</Field>
          </div>
          <p className="timer-muted">{tr('{0} {1} 天', tr(dayMode === 'streak' ? '连续' : '累计'), days)}</p>
        </>}
        {errorLabel}
        <div className="timer-pair">
          <button type="button" className="timer-aux" disabled={busy || saved}
            onClick={e => setExpanded(e.currentTarget.closest('.timer-quick')!.getBoundingClientRect())}>{tr('更多设置')}</button>
          {submit}
        </div>
      </form>
    </TimerDialog>}
    {(expanded || card) && <TimerDialog kind="detail" title={title} source={expanded || source}
      busy={busy} saved={saved} onClose={card ? close : () => setExpanded(undefined)}>
      <form className="timer-fields" onSubmit={formSubmit}>
        <Field title={tr('从建议开始')}>
          <div className="timer-chips">
            {suggestions.map(item => <button type="button" key={item.name} aria-pressed={name === tr(item.name)}
              onClick={() => suggest(item)}>{tr(item.name)}</button>)}
          </div>
        </Field>
        <Field title={tr('卡片名称')}>
          <input className="timer-input" aria-label={tr('卡片名称')} placeholder={tr('例如：晚饭后散步')}
            value={name} maxLength={80} onChange={e => setName(e.target.value)} />
        </Field>
        <Field title={tr('次数规则')}>
          <div className="timer-chips">
            {(['daily', 'total', 'weekly'] as const).map((key, index) => <button key={key} type="button"
              aria-pressed={key === mode} onClick={() => setMode(key)}>{tr(['每天几次', '目标总次数', '每周目标'][index])}</button>)}
          </div>
        </Field>
        {weekly ? <>
          <Field title={tr('每周任选')}>
            <div className="timer-step">
              <button type="button" aria-label={tr('减少目标天数')} disabled={weeklyDays <= 1}
                onClick={() => setWeeklyDays(value => value - 1)}>−</button>
              <strong aria-live="polite">{tr('{0} 天', weeklyDays)}</strong>
              <button type="button" aria-label={tr('增加目标天数')} disabled={weeklyDays >= 7}
                onClick={() => setWeeklyDays(value => value + 1)}>＋</button>
            </div>
            <span className="timer-muted">{tr('每周一重新计数，同一天打卡多次只算一天。')}</span>
          </Field>
          <Field title={tr('目标周数（选填）')}>
            <Amount label={tr('目标周数（选填）')} placeholder={tr('留空可持续记录')} value={weeks} change={setWeeks} />
          </Field>
          {card?.countMode === 'weekly' && card.targetCount === weeklyDays && card.targetDays === Number(weeks) && <WeeklyProgress card={card} />}
        </> : <>
          <Field title={tr('天数规则')}>
            <div className="timer-chips">
              <button type="button" aria-pressed={dayMode === 'streak'} onClick={() => setDayMode('streak')}>{tr('连续打卡')}</button>
              <button type="button" aria-pressed={dayMode === 'cumulative'} onClick={() => setDayMode('cumulative')}>{tr('累计打卡')}</button>
            </div>
          </Field>
          <div className="timer-pair">
            <Field title={tr(mode === 'daily' ? '每日次数' : '总次数')}>{amount}</Field>
            <Field title={tr('坚持天数')}><Amount label={tr('坚持天数')} value={days} change={setDays} /></Field>
          </div>
        </>}
        {(!weekly || weeks) && <Field title={tr('达标奖励')}>
          <input className="timer-input" aria-label={tr('达标奖励')} placeholder={tr('例如：看一场电影（选填）')}
            value={reward} maxLength={180} onChange={e => setReward(e.target.value)} />
        </Field>}
        <Field title={tr('卡片颜色')}>
          <div className="timer-chips">
            {habitColors.map(([value, label]) => <button key={value} type="button" className="timer-swatch"
              aria-label={tr(label)} aria-pressed={color === value} style={{ backgroundColor: value }}
              onClick={() => setColor(value)}>{color === value && <DrawerIcon name="checkmark" size={20} />}</button>)}
          </div>
        </Field>
        <Field title={tr('图标')}>
          <div className="timer-chips">
            {habitIcons.map(([value, label]) => <button key={value} type="button" className="timer-swatch"
              aria-label={tr('{0}图标', tr(label))} aria-pressed={icon === value}
              style={{ backgroundColor: icon === value ? color : undefined }} onClick={() => setIcon(value)}>
              <HabitIcon icon={value} size={20} />
            </button>)}
          </div>
        </Field>
        {errorLabel}
        {card?.completedAt && <button type="button" className="timer-aux" disabled={busy || !!card.claimedAt}
          onClick={() => void save(true)}>{tr(card.claimedAt ? '已确认完成' : card.reward ? '领取奖励' : '确认完成')}</button>}
        {card && <Field title={tr('打卡记录')}>
          {card.history.length ? card.history.map(item => <div className="timer-spread" key={item.day}>
            <span className="timer-muted">{item.day}</span><span>{item.count} {tr('次')}</span>
          </div>) : <span className="timer-muted">{tr('还没有打卡记录')}</span>}
        </Field>}
        {submit}
      </form>
    </TimerDialog>}
  </>;
}
