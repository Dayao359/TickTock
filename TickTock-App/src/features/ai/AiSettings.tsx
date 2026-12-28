import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Pressable, Switch, Text, View } from 'react-native';
import EdgeScrollView from '@/shared/components/ui/EdgeScrollView';
import { explain } from './sandbox';
import { showToast } from '@/shared/components/ui/Toast';
import { ApiConfig } from './ApiConfig';
import Transition from 'react-native-screen-transitions';
import { aiApiBoundary, aiRowBoundary } from './boundaries';
import SettingsPage from '../settings/components/SettingsPage';
import { useUIStore } from '@/state/ui/useUIStore';
import { useAiSession, changeSettings } from './permissions';
import { operations, type Operation } from './commands';

const BoundaryRow = Transition.createBoundaryComponent(Pressable);

function usePalette() {
  const dark = useUIStore(s => s.isDark);
  return {
    page: dark ? '#111827' : '#FFFFFF',
    ink: dark ? '#F3F4F6' : '#1F2937', secondary: dark ? '#ACB6C6' : '#64748B',
    group: { backgroundColor: dark ? '#1F2937' : '#F3F5F8', borderRadius: 18 },
    line: dark ? '#374151' : '#DFE4EA',
    accent: dark ? '#c4b5fd' : '#6752c5',
  };
}

export function AiSettingsRow({ api = false, status }: { api?: boolean; status?: string }) {
  const router = useRouter();
  const c = usePalette();
  return <BoundaryRow id={api ? aiApiBoundary : aiRowBoundary} accessibilityRole="button"
    accessibilityLabel={api ? 'API 配置' : 'AI 设置'}
    onPress={() => router.push(api ? '/settings/ai-api' : '/settings/ai')}
    style={{ minHeight: 54, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 10 }}>
    <Ionicons name={api ? 'key-outline' : 'sparkles-outline'} size={19} color={c.secondary} />
    <Text style={{ flex: 1, color: c.ink, fontSize: 15 }}>{api ? 'API 配置' : 'AI 设置'}</Text>
    {api && <Text style={{ color: c.secondary, fontSize: 13 }}>{status}</Text>}
    <Ionicons name="chevron-forward" size={18} color={c.secondary} />
  </BoundaryRow>;
}

export function AiSettings() {
  const c = usePalette();
  const session = useAiSession();
  const { disabled, enabled, ready, busy, endpoint, error } = session;
  function toggle(k: Operation | 'enabled') {
    void changeSettings(session, data => k === 'enabled' ? { ...data, enabled: !enabled }
      : { ...data, disabled: { ...data.disabled, [k]: !disabled[k] } })
      .catch(e => showToast(explain(e), 'error'));
  }
  const heading = { color: c.secondary, marginHorizontal: 6, marginTop: 16, marginBottom: 7, fontWeight: '600' as const };
  return <SettingsPage title="AI 设置">
    <EdgeScrollView edgeColor={c.page} contentContainerStyle={{ padding: 16 }}>
      <Text accessibilityRole="header" style={heading}>模型服务</Text>
      <View style={c.group}>
        <AiSettingsRow api status={endpoint ? '已配置' : ready ? '未配置' : ''} />
        {!!endpoint && <View style={{ marginHorizontal: 16, flexDirection: 'row', alignItems: 'center',
          minHeight: 52, borderTopWidth: 1, borderColor: c.line }}>
          <Text style={{ flex: 1, color: c.ink, fontSize: 15 }}>使用外部 API</Text>
          <Switch accessibilityLabel="使用外部 API" value={enabled} disabled={busy || !ready}
            onValueChange={() => toggle('enabled')} />
        </View>}
      </View>
      {!!error && <Text style={heading}>{error}</Text>}
      <Text accessibilityRole="header" style={heading}>操作权限</Text>
      <View style={c.group}>
        {(Object.keys(operations) as Operation[]).map((k, i) =>
          <View key={k} style={{ marginHorizontal: 16, flexDirection: 'row', alignItems: 'center',
            minHeight: 52, borderTopWidth: i ? 1 : 0, borderColor: c.line }}>
            <Text style={{ flex: 1, color: c.ink, fontSize: 15 }}>{operations[k]}</Text>
            <Switch accessibilityLabel={operations[k]} disabled={!ready || busy} value={ready && !disabled[k]} onValueChange={() => toggle(k)} />
          </View>)}
      </View>
    </EdgeScrollView>
  </SettingsPage>;
}

export function AiApiSettings() {
  const session = useAiSession();
  const palette = usePalette();
  return <SettingsPage title="API 配置">
    {session.ready ? <ApiConfig key={session.owner + ':' + session.epoch} session={session} c={palette} />
      : <Text style={{ color: palette.secondary, padding: 20 }}>{session.error || '正在读取配置…'}</Text>}
  </SettingsPage>;
}
