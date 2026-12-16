import { useState } from 'react';
import { Keyboard, Pressable, ScrollView, Switch, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { appLocale, useTranslation } from '@/shared/i18n';
import { useUIStore } from '@/state/ui/useUIStore';
import { MotionModal } from '@/shared/components/ui/MotionWindow';
import { dayBit, reminderAt, reminderClock, reminderDay, nextDueDate, todayInZone } from '@/shared/lib/taskSchedule';
import { MenuHost } from '@/shared/components/ui/AnchoredMenu';
import SettingsDropdown from '@/features/settings/components/SettingsDropdown';
import ReminderTimeDropdown from './ReminderTimeDropdown';
import CalendarPicker from '@/shared/components/ui/CalendarPicker';
import type { RepeatRule, Task } from '@/shared/types';

export type Schedule = Pick<Task, 'repeat' | 'reminder' | 'repeatDays' | 'repeatAnchor' | 'scheduleZone'>;
const rules: Record<RepeatRule, string> = { none:'不重复', daily:'每天', weekday:'工作日', weekly:'每周', monthly:'每月', yearly:'每年' };
const weekdays = ['周日','周一','周二','周三','周四','周五','周六'];
const order = [1,2,3,4,5,6,0];

export function scheduleText(value: Schedule, date: string, tr: ReturnType<typeof useTranslation>) {
  const days = value.repeatDays || dayBit(date);
  const rule = value.repeat === 'weekly'
    ? tr('每{0}', order.filter(i => days & (1 << i)).map(i => tr(weekdays[i])).join(appLocale()==='en-US'?', ':'、'))
    : tr(rules[value.repeat]);
  return Number.isFinite(Date.parse(value.reminder)) ? rule + ' · ' + reminderClock(value.reminder, value.scheduleZone) : rule;
}

export default function TaskScheduleDialog({ value, date, title, close, save }: {
  value: Schedule; date: string; title: string; close: () => void; save: (value: Schedule) => void;
}) {
  const tr = useTranslation();
  const dark = useUIStore(s=>s.isDark);
  const paper = dark ? '#202936' : '#FFFFFF', ink = dark ? '#F1F5F9' : '#182331';
  const soft = dark ? '#303B49' : '#EEF3FA', accent = dark ? '#9DBDFF' : '#255CC2';
  const zone = value.scheduleZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const hasTime = Number.isFinite(Date.parse(value.reminder));
  const clock = hasTime ? reminderClock(value.reminder, zone) : '09:00';
  const [rule, setRule] = useState(value.repeat);
  const [menu, setMenu] = useState<'rule' | 'time' | 'preset' | null>(null);
  const [preset, setPreset] = useState<'10 分钟后' | '明天 9 点' | null>(null);
  const closeMenu = () => setMenu(null);
  const { width, fontScale } = useWindowDimensions();
  const compactWeek = width < 350 || fontScale > 1.25;
  const [days, setDays] = useState(value.repeatDays || dayBit(date));
  const [enabled, setEnabled] = useState(hasTime);
  const [alertDay, setAlertDay] = useState(hasTime ? reminderDay(value.reminder, zone) : date);
  const [pickingDay, setPickingDay] = useState(false);
  const [time, setTime] = useState(clock);
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const valid = rule !== 'weekly' || days !== 0;
  const commit = async () => {
    if (!valid || busy) return;
    const reminder = !enabled ? '' : hasTime && time === clock && alertDay === reminderDay(value.reminder, zone)
      ? value.reminder : reminderAt(alertDay + 'T' + time + ':00', zone);
    setError('');
    if (enabled) {
      if (reminder !== value.reminder && Date.parse(reminder) <= Date.now()) {
        setError(tr('请选择未来的提醒时间，或调整截止日期')); return;
      }
      setBusy(true);
      try {
        const {allowReminders}: typeof import('@/features/local/reminders') = require('@/features/local/reminders');
        if (!await allowReminders()) { setError(tr('请在系统设置中允许通知')); return; }
      } catch { setError(tr('提醒未能保存')); return; }
      finally { setBusy(false); }
    }
    Keyboard.dismiss();
    save({ repeat:rule, repeatDays:rule==='weekly'?days:0, repeatAnchor:value.repeat===rule ? value.repeatAnchor : null, scheduleZone:zone, reminder });
  };
  function applyPreset(choice: '10 分钟后' | '明天 9 点') {
    setPreset(choice);
    setError('');
    if (choice === '明天 9 点') {
      setAlertDay(nextDueDate(todayInZone(zone), 'daily'));
      setTime('09:00');
      return;
    }
    const instant = new Date(Date.now() + 600_000).toISOString();
    setAlertDay(reminderDay(instant, zone));
    setTime(reminderClock(instant, zone));
  }
  return <MotionModal transparent animationType="fade" statusBarTranslucent onRequestClose={() => {if(!busy) close();}}>
    <MenuHost>
    <SafeAreaView style={{flex:1,backgroundColor:'rgba(10,20,35,0.38)',paddingHorizontal:14,justifyContent:'center',alignItems:'center'}}>
      <Pressable accessibilityLabel={tr('关闭')} disabled={busy} onPress={close} style={{position:'absolute',inset:0}}/>
      <ScrollView style={{width:'100%',maxWidth:390,flexGrow:0,borderRadius:20,backgroundColor:paper}} keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,gap:8}}>
        <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
          <Ionicons name="repeat-outline" size={24} color={accent}/>
          <Text accessibilityRole="header" style={{flex:1,fontSize:20,fontWeight:'700',color:ink}}>{tr('重复与提醒')}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={tr('关闭')} disabled={busy} onPress={close} style={{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'}}><Ionicons name="close" size={22} color={ink}/></Pressable>
        </View>
        <Text style={{padding:10,borderRadius:9,color:ink,backgroundColor:soft}}>{title ? title + ' · ' : ''}{date}</Text>
        <SettingsDropdown title={tr('重复频率')} value={tr(rules[rule])} edgeAligned
          open={menu === 'rule'} onOpen={() => setMenu('rule')} onClose={closeMenu}
          options={(Object.keys(rules) as RepeatRule[]).map(key => ({
            key, label: tr(rules[key]), checked: rule === key, icon: 'repeat-outline', onSelect: () => setRule(key),
          }))}/>
        {rule==='weekly'&&<><Text style={{color:ink}}>{tr('重复日期')}</Text>
          <View style={{flexDirection:'row',flexWrap:'wrap',gap:4}}>{order.map(i=>{
            const selected=!!(days & (1<<i)), label=tr(weekdays[i]);
            return <Pressable key={i} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected}}
              onPress={()=>setDays(v=>v^(1<<i))}
              style={{minWidth:compactWeek?48:32,flexGrow:compactWeek?0:1,flexBasis:compactWeek?'21%':0,minHeight:44,paddingHorizontal:2,
                backgroundColor:selected?accent:soft,borderRadius:9,alignItems:'center',justifyContent:'center'}}>
              <Text style={{color:selected?(dark?'#132538':'#FFF'):ink,fontWeight:selected?'700':'500'}}>{label.replace(/^周/,'')}</Text>
            </Pressable>;
          })}</View></>}
        <View style={{minHeight:46,flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
          <Text className="flex-1 text-base" style={{color:dark ? '#F3F4F6' : '#1F2937'}}>{tr('到点提醒')}</Text>
          <Switch accessibilityLabel={tr('到点提醒')} value={enabled} trackColor={{true:accent}} thumbColor={enabled?'#FFFFFF':undefined} onValueChange={setEnabled}/>
        </View>
        {enabled&&<>
        <Pressable accessibilityRole="button" onPress={()=>setPickingDay(true)} style={{minHeight:44,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
          <Text style={{color:ink,flexShrink:1}}>{tr('提醒日期')}</Text>
          <Text style={{color:accent}}>{alertDay}</Text>
        </Pressable>
        <ReminderTimeDropdown value={time} open={menu === 'time'} onOpen={() => setMenu('time')} onClose={closeMenu}
          onConfirm={next => { setTime(next); setPreset(null); setError(''); }}/>
        <SettingsDropdown title={tr('快捷提醒')} value={tr(preset ?? '选择预设')} edgeAligned
          open={menu === 'preset'} onOpen={() => setMenu('preset')} onClose={closeMenu}
          options={(['10 分钟后', '明天 9 点'] as const).map(key => ({
            key, label: tr(key), checked: preset === key, icon: 'alarm-outline', onSelect: () => applyPreset(key),
          }))}/>
        </>}
        {!!error&&<Text accessibilityLiveRegion="polite" style={{color:dark?'#FF9B92':'#AD3329'}}>{error}</Text>}
        <Pressable accessibilityRole="button" disabled={!valid||busy} onPress={commit} style={{minHeight:46,justifyContent:'center',alignItems:'center',borderRadius:12,backgroundColor:accent,opacity:!valid||busy?0.5:1}}>
          <Text style={{color:dark?'#132538':'#FFF',fontWeight:'700'}}>{tr('保存时间安排')}</Text>
        </Pressable>
      </ScrollView>
      {pickingDay&&<CalendarPicker visible selectedDate={alertDay} onSelect={day=>{setAlertDay(day);setPreset(null);setError('');setPickingDay(false);}} onClose={()=>setPickingDay(false)}/>}
    </SafeAreaView>
    </MenuHost>
  </MotionModal>;
}
