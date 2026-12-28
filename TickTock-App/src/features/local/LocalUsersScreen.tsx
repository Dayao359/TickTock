import { useTranslation } from '@/shared/i18n';
import { useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import EdgeScrollView from '@/shared/components/ui/EdgeScrollView';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LoginButton } from '@/features/auth/screens/LoginButton';
import QuickCreateSheet from '@/features/tasks/components/QuickCreateSheet';
import TaskInputDialog from '@/features/tasks/components/TaskInputDialog';
import { ActionCard, type GlassItem } from '@/shared/components/ui/ActionCard';
import { showDialog } from '@/shared/components/ui/AppDialog';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { clearLocalAi } from '../ai/vault';
import { useUIStore } from '@/state/ui/useUIStore';
import { addLocalProfile, deleteLocalProfile, localProfileChoices, localProfileLimit, localProfileLimitMessage, renameProfile } from './database';
import { pickBackup, importBackup } from './backup';
import { imageId, type Profile } from './model';
import { imageFile } from './media';
import WorkspaceImage from './WorkspaceImage';
import { LocalUsersEntryContext, readLocalUsersEntry } from './LocalUsersEntry';

type ProfileAction = 'rename' | 'delete';
const profileActions: GlassItem<ProfileAction>[] = [
  { id: 'rename', title: '重命名', icon: 'pencil' },
  { id: 'delete', title: '删除', icon: 'trash', destructive: true },
];

export default function LocalUsersScreen() {
  const tr = useTranslation();
  const router = useRouter();
  const enterLocal = useAuthStore(s => s.enterLocal);
  const dark = useUIStore(s => s.isDark);
  const entry = useContext(LocalUsersEntryContext);
  const [initial] = useState(() => entry?.current);
  const [users, setUsers] = useState<Profile[]>(initial?.choices?.profiles ?? []);
  const [selectedId, select] = useState(initial?.choices?.selectedId ?? '');
  const [autoLocal, setAutoLocal] = useState(initial?.choices?.autoLocal ?? false);
  const [action, setAction] = useState<'load' | 'add' | 'login' | 'restore' | 'delete' | null>(initial ? null : 'load');
  const [error, setError] = useState(initial?.error ?? '');
  const [renaming, setRenaming] = useState<Profile | null>(null);
  const locked = useRef(false);
  const strip = useRef<ScrollView>(null);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const panelWidth = Math.min(420, width - insets.left - insets.right - 48);
  const gap = 12;
  const tile = Math.min(88, Math.floor((panelWidth - gap) / 2));
  const stripWidth = Math.min(panelWidth - tile - gap, users.length * (tile + gap) - gap);
  const busy = action !== null || renaming !== null;
  const text = dark ? '#F3F4F6' : '#1F2937';
  const muted = dark ? '#B6C1CF' : '#64748B';
  const background = dark ? '#111827' : '#FFFFFF';
  const line = dark ? '#475569' : '#CBD5E1';
  const accent = dark ? '#78ACFF' : '#3B82F6';

  function display(choices: Awaited<ReturnType<typeof localProfileChoices>>) {
    setUsers(choices.profiles);
    select(choices.selectedId);
    setAutoLocal(choices.autoLocal);
  }

  useEffect(() => {
    if (initial) {
      if (entry?.current === initial) entry.current = null;
      return;
    }
    let active = true;
    void readLocalUsersEntry().then(result => {
      if (!active) return;
      if (result.choices) display(result.choices);
      else setError(result.error);
      setAction(null);
    });
    return () => { active = false; };
  }, [entry, initial]);

  async function run(kind: 'add' | 'login' | 'restore' | 'delete', work: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setAction(kind);
    setError('');
    try { await work(); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { locked.current = false; setAction(null); }
  }

  function addUser() {
    if (users.length >= localProfileLimit) {
      showDialog(tr("添加本地用户"), localProfileLimitMessage());
      return;
    }
    void run('add', async () => {
      const user = await addLocalProfile();
      setUsers(list => [...list, user]);
      select(user.id);
    });
  }

  function handleProfileAction(user: Profile, choice: ProfileAction) {
    if (locked.current || busy) return;
    if (choice === 'rename') {
      setRenaming(user);
      return;
    }
    showDialog(tr("删除本地用户"), tr("删除「{0}」及其在本机的任务、打卡等记录？此操作无法撤销。", user.name), [
      { text: tr("取消"), style: 'cancel' },
      { text: tr("删除"), style: 'destructive', onPress: () => void run('delete', async () => {
        await clearLocalAi(user.id);
        const remaining = await deleteLocalProfile(user.id);
        setUsers(remaining.profiles);
        if (selectedId === user.id) {
          select(remaining.selectedId);
          setAutoLocal(remaining.autoLocal);
        }
      }) },
    ]);
  }

  function restore() {
    void run('restore', async () => {
      const backup = await pickBackup();
      if (!backup) return;
      showDialog(tr('恢复「{0}」', backup.profile.name), tr("将备份恢复到独立数据库，并保留原数据库文件。"), [
        { text: tr("取消") },
        { text: tr("恢复"), onPress: () => void run('restore', async () => {
          await importBackup(backup, true);
          display(await localProfileChoices());
        }) },
      ]);
    });
  }

  function scrollToSelection() {
    const index = users.findIndex(p => p.id === selectedId);
    if (index >= 0) strip.current?.scrollTo({ x: Math.max(0, index * (tile + gap) + tile - stripWidth), animated: false });
  }

  async function saveName(name: string) {
    if (!renaming) return;
    const updated = { ...renaming, name };
    await renameProfile(updated);
    setUsers(list => list.map(profile => profile.id === updated.id ? updated : profile));
  }

  return (
    <View style={{ flex: 1, backgroundColor: background }}>
    <SafeAreaView style={{ flex: 1 }} importantForAccessibility={renaming && Platform.OS === 'android' ? 'no-hide-descendants' : 'auto'}>
      <Pressable accessibilityRole="button" accessibilityLabel={tr("返回登录页")} disabled={busy}
        onPress={() => router.canGoBack() ? router.back() : router.replace('/(auth)/login')}
        style={{ alignSelf: 'flex-start', padding: 12, marginLeft: 8 }}>
        <Ionicons name="chevron-back" size={24} color={text} />
      </Pressable>
      <EdgeScrollView edgeColor={background}
        contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 28 }}>
        <View style={{ width: panelWidth }}>
          <Text accessibilityRole="header" style={{ color: text, fontSize: 25, fontWeight: '700', marginBottom: 24 }}>{tr("选择本地用户")}</Text>
          {action === 'load' && <ActivityIndicator color={accent} />}
          {action !== 'load' && (!error || users.length > 0) && (
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap, marginBottom: 28 }}>
              {users.length > 0 && <View style={{ width: stripWidth }}>
                <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false}
                  onContentSizeChange={scrollToSelection} onLayout={scrollToSelection}
                  contentContainerStyle={{ gap }}>
                  {users.map(user => {
                    const chosen = user.id === selectedId;
                    const uri = imageId.safeParse(user.avatar).success ? imageFile(user.avatar).uri : user.avatar;
                    return (
                      <ActionCard key={user.id} label={user.name} checked={chosen} disabled={busy}
                        items={profileActions} onPress={() => select(user.id)} onAction={choice => handleProfileAction(user, choice)}>
                        <View style={{ width: tile, alignItems: 'center' }}>
                        <View style={{ width: tile, height: tile, padding: 4, borderRadius: 22, borderWidth: 2, borderColor: chosen ? accent : 'transparent' }}>
                          <View style={{ flex: 1, overflow: 'hidden', borderRadius: 16 }}>
                            <WorkspaceImage uri={uri} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
                            {chosen && <View pointerEvents="none" style={{ position: 'absolute', right: 5, bottom: 5,
                              width: 18, height: 18, alignItems: 'center', justifyContent: 'center', borderRadius: 9,
                              backgroundColor: '#2563EB', borderWidth: 1.5, borderColor: '#FFFFFF' }}>
                              <Ionicons name="checkmark" color="#FFF" size={11} />
                            </View>}
                          </View>
                        </View>
                        <Text numberOfLines={2} style={{ marginTop: 6, textAlign: 'center', color: chosen ? accent : muted, fontWeight: chosen ? '600' : '400' }}>{user.name}</Text>
                        </View>
                      </ActionCard>
                    );
                  })}
                </ScrollView>
              </View>}
              <Pressable accessibilityRole="button" accessibilityLabel={tr("添加本地用户")} disabled={busy} onPress={addUser}
                style={{ width: tile, alignItems: 'center' }}>
                <View style={{ width: tile - 8, height: tile - 8, margin: 4, borderWidth: 1.5, borderStyle: 'dashed', borderColor: line,
                  borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: dark ? '#1F2937' : '#F8FAFC' }}>
                  {action === 'add' ? <ActivityIndicator color={accent} /> : <Ionicons name="add" size={30} color={muted} />}
                </View>
                <Text style={{ marginTop: 6, color: muted }}>{tr("添加用户")}</Text>
              </Pressable>
            </View>
          )}
          <LoginButton disabled={busy || !selectedId} busy={action === 'login'}
            onPress={() => void run('login', () => enterLocal(selectedId, autoLocal))} />
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: autoLocal, disabled: busy }}
            accessibilityLabel={tr("启动时默认进入本地模式")} disabled={busy} onPress={() => setAutoLocal(value => !value)}
            style={{ minHeight: 44, flexDirection: 'row', alignSelf: 'center', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 20, height: 20, borderRadius: 4, alignItems: 'center', justifyContent: 'center',
              borderWidth: 1, borderColor: autoLocal ? accent : line, backgroundColor: autoLocal ? accent : background }}>
              {autoLocal && <Ionicons name="checkmark" size={14} color="#FFF" />}
            </View>
            <Text style={{ flexShrink: 1, color: muted }}>{tr("启动时默认进入本地模式")}</Text>
          </Pressable>
          {!!error && <View style={{ marginTop: 12 }}>
            <Text accessibilityLiveRegion="polite" style={{ color: dark ? '#FDA4AF' : '#B91C1C' }}>{error}</Text>
            <Pressable accessibilityRole="button" disabled={busy} onPress={restore} style={{ paddingVertical: 12 }}>
              <Text style={{ color: accent }}>{tr("从备份恢复")}</Text>
            </Pressable>
          </View>}
        </View>
      </EdgeScrollView>
      {renaming && Platform.OS !== 'android' && <QuickCreateSheet key={renaming.id} kind="profile" initialName={renaming.name}
        isOpen onClose={() => setRenaming(null)} onCreate={async name => {
          await saveName(name);
          return true;
        }} />}
    </SafeAreaView>
    {renaming && Platform.OS === 'android' && <TaskInputDialog key={renaming.id} inline
      action={{ kind: 'renameValue', heading: tr("重命名本地用户"), nameLabel: tr("本地用户名称"),
        value: renaming.name, maxLength: 100, save: saveName }} onClose={() => setRenaming(null)} />}
    </View>
  );
}
