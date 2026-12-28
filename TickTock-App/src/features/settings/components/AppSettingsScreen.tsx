import { AiSettingsRow } from '@/features/ai/AiSettings';
import { FeedbackLinks } from './FeedbackLinks';
import { useTranslation } from '@/shared/i18n';
import { startUpdate, startApk, installDownloadedApk, resumeUpdate, useApkTransfer, useUpdateTransfer, viewDownload } from '../updateTransfer';
import { MenuHost } from '@/shared/components/ui/AnchoredMenu';
import { useRef, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import EdgeScrollView from '@/shared/components/ui/EdgeScrollView';
import SettingsDropdown, { type DropdownControls } from './SettingsDropdown';
import DataModeMenu from '@/features/local/DataModeMenu';
import { useLocalSearchParams } from 'expo-router';
import { useViewState } from '@/shared/lib/workspaceResume';
import SettingsPage from './SettingsPage';
import EntitlementsPanel from './EntitlementsPanel';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { useUIStore, taskStartLabels, startPages } from '@/state/ui/useUIStore';
import { appVersion, checkRelease, type UpdateStatus } from '../mobileUpdates';

const pageIcons = {
  tasks: 'checkbox-outline',
  matrix: 'grid-outline',
  focus: 'timer-outline',
  countdown: 'hourglass-outline',
  stats: 'bar-chart-outline',
  lists: 'list-outline',
  today: 'today-outline',
  trash: 'trash-outline',
} as const;
function DefaultPageSelect<K extends keyof typeof pageIcons>({
  title,
  labels,
  value,
  save,
  onError,
  ...controls
}: DropdownControls & {
  title: string;
  labels: Record<K, string>;
  value: K;
  save: (key: K) => Promise<void>;
  onError: (message: string) => void;
}) {
  const tr = useTranslation();
  const [saving, setSaving] = useState(false);
  async function select(key: K) {
    setSaving(true);
    try {
      await save(key);
      onError('');
    } catch {
      onError(tr("默认页保存失败，请重试"));
    } finally {
      setSaving(false);
    }
  }
  return (
    <SettingsDropdown
      {...controls}
      title={title}
      value={tr(labels[value])}
      disabled={saving}
      options={(Object.keys(labels) as K[]).map((key) => ({
        key,
        label: tr(labels[key]),
        icon: pageIcons[key],
        checked: key === value,
        onSelect: () => void select(key),
      }))}
    />
  );
}

export default function AppSettingsScreen() {
  const tr = useTranslation();
  const localId = useAuthStore((s) => s.localId);
  const { section } = useLocalSearchParams<{ section?: string }>();
  const { isDark, taskStart, setTaskStart, startPage, setStartPage } = useUIStore();
  const [expanded, setExpanded] = useState<'page' | 'tasks' | 'data' | undefined>(
    section === 'data' ? 'data' : undefined,
  );
  const [status, setStatus] = useState<UpdateStatus>();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const locked = useRef(false);
  const { status: apk, error: apkError } = useApkTransfer();
  const otaPhase = useUpdateTransfer(s => s.phase);
  const otaError = useUpdateTransfer(s => s.error);
  const downloading = apk.phase === 'download' || otaPhase === 'download';
  const ink = isDark ? '#F3F4F6' : '#1F2937';
  const muted = isDark ? '#9CA3AF' : '#64748B';
  const fill = isDark ? '#1F2937' : '#F3F5F8';
  const groupStyle = { backgroundColor: fill, borderRadius: 18, overflow: 'hidden' as const };
  const headingStyle = { color: muted, marginHorizontal: 6, marginTop: 16, marginBottom: 7, fontWeight: '600' as const };

  async function update() {
    if (downloading) { viewDownload(); return; }
    if (locked.current) return;
    locked.current = true;
    setError('');
    const action = status?.kind;
    setBusy(tr("正在检查…"));
    try {
      if (otaPhase === 'ready') await resumeUpdate(true);
      else if (apk.phase === 'ready') await installDownloadedApk();
      else if (status?.kind === 'apk') {
        await startApk(status.release.build);
        setStatus(undefined);
      }
      else if (status?.kind === 'ota') {
        startUpdate();
        setStatus(undefined);
      } else {
        if (otaPhase === 'failed') useUpdateTransfer.setState({ phase: 'idle', error: '' });
        setStatus(await checkRelease());
      }
    } catch {
      setError(action === 'apk' ? tr("安装包下载失败，请重试") : tr("更新服务暂不可用，请稍后重试"));
    } finally {
      setBusy('');
      locked.current = false;
    }
  }

  const actionLabel =
    downloading ? tr("查看下载")
    : otaPhase === 'ready' ? tr("重启并应用")
    : apk.phase === 'ready'
      ? tr("安装更新")
      : apk.phase === 'failed' && status?.kind === 'apk'
          ? tr("重新下载安装包")
          : status?.kind === 'apk'
            ? tr("下载安装包")
            : status?.kind === 'ota'
              ? tr("下载热更新")
              : tr("检查更新");
  return (
    <MenuHost>
      <SettingsPage title={tr("设置")}>
        <EdgeScrollView edgeColor={isDark ? '#111827' : '#FFFFFF'}
          contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" style={headingStyle}>{tr("外观")}</Text>
          <View style={groupStyle}>
          <DefaultPageSelect
            title={tr("启动首页")}
            labels={startPages}
            value={startPage}
            open={expanded === 'page'}
            onOpen={() => setExpanded('page')}
            onClose={() => setExpanded(undefined)}
            save={setStartPage}
            onError={setError}
          />
          <View style={{ height: 1, marginHorizontal: 16, backgroundColor: isDark ? '#374151' : '#DFE4EA' }} />
          <DefaultPageSelect
            title={tr("任务默认分页")}
            labels={taskStartLabels}
            value={taskStart}
            open={expanded === 'tasks'}
            onOpen={() => setExpanded('tasks')}
            onClose={() => setExpanded(undefined)}
            save={async key => { await setTaskStart(key); useViewState.setState({ filter: key }); }}
            onError={setError}
          />
          </View>
          <Text accessibilityRole="header" style={headingStyle}>{tr("智能辅助")}</Text>
          <View style={groupStyle}>
            <AiSettingsRow />
          </View>
          {Platform.OS !== 'web' && <>
            <Text accessibilityRole="header" style={headingStyle}>{tr("数据")}</Text>
            <View style={groupStyle}>
              <DataModeMenu open={expanded === 'data'} onOpen={() => setExpanded('data')} onClose={() => setExpanded(undefined)} />
            </View>
          </>}
          <EntitlementsPanel dark={isDark} />
          {(Platform.OS === 'android' || !localId || apk.phase !== 'idle' || otaPhase !== 'idle') && (
            <>
            <Text accessibilityRole="header" style={headingStyle}>{tr("更新")}</Text>
            <View className="px-4 py-3" style={groupStyle}>
              <View className="flex-row items-center">
                <View className="flex-1">
                  <Text className="text-base" style={{ color: ink }}>
                    {tr("应用更新")}
                  </Text>
                  <Text className="text-xs mt-1" style={{ color: muted }}>
                    {tr('当前版本 {0}', appVersion)}
                  </Text>
                </View>
                <Pressable
                  disabled={!!busy && !downloading}
                  accessibilityRole="button"
                  onPress={() => void update()}
                  className="py-2 px-1"
                >
                  <Text className="font-medium text-blue-500">{downloading ? actionLabel : busy || actionLabel}</Text>
                </Pressable>
              </View>
              {(downloading || apk.phase === 'ready' || otaPhase === 'ready') && (
                <Text accessibilityLiveRegion="polite" style={{ color: muted }} className="text-sm mt-2">
                  {downloading ? tr("正在下载") : tr("下载完成")}
                </Text>
              )}
              {status && !downloading && apk.phase !== 'ready' && otaPhase !== 'ready' && (
                <Text
                  accessibilityLiveRegion="polite"
                  style={{ color: muted }}
                  className="text-sm mt-2"
                >
                  {status.kind === 'message'
                    ? status.message
                    : status.kind === 'ota' ? tr("当前版本有可用的热更新")
                    : tr("发现新版本 ") + status.release.version}
                </Text>
              )}
              {status && status.kind !== 'message' && !!status.release.notes && (
                <Text style={{ color: muted }} className="text-sm mt-1">
                  {status.release.notes}
                </Text>
              )}
            </View>
            </>
          )}
          {!!(error || apkError || otaError) && (
            <Text accessibilityLiveRegion="polite" className="px-2 text-red-500">
              {error || apkError || otaError}
            </Text>
          )}
          {apk.phase === 'failed' && !apkError && (
            <Text style={{ color: '#C23434', padding: 12 }}>{tr("安装包下载中断，请重新下载。")}</Text>
          )}
          <Text accessibilityRole="header" style={headingStyle}>{tr("意见反馈")}</Text>
          <View className="px-4 py-3" style={groupStyle}>
            <FeedbackLinks isDark={isDark} />
          </View>
        </EdgeScrollView>
      </SettingsPage>
    </MenuHost>
  );
}
