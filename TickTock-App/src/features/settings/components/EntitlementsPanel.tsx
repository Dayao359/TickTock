import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useNetInfo } from '@react-native-community/netinfo';
import { z } from 'zod';
import { apiClient } from '@/shared/api/client';
import { activeServer, scopedAccount } from '@/shared/config/server';
import { appLocale, useTranslation } from '@/shared/i18n';
import { useAuthStore } from '@/state/auth/useAuthStore';

const count = z.number().int().nonnegative();
const date = z.string().datetime({ offset: true }).nullable();
const envelope = z.object({
  success: z.literal(true),
  data: z.object({
    plan: z.string().min(1).max(100),
    status: z.enum(['community', 'basic', 'active', 'pending', 'expired', 'revoked']),
    validFrom: date,
    expiresAt: date,
    features: z.record(z.string(), z.object({
      enabled: z.boolean(),
      limit: count.nullable(),
      used: count,
      remaining: count.nullable(),
    })),
  }),
});
type Rights = z.infer<typeof envelope>['data'];
const statusNames: Record<Rights['status'], string> = {
  community: '社区版', basic: '基础版', active: '已生效',
  pending: '尚未生效', expired: '已过期', revoked: '已撤销',
};
const core = new Set(['personal', 'offline', 'sync', 'import', 'export']);

export default function EntitlementsPanel({ dark }: { dark: boolean }) {
  const account = useAuthStore(s =>
    s.privacyAccepted && !s.loading && !s.localId && s.isAuthenticated ? s.user?.id : null,
  );
  // Remount before rendering a different account. Never persist a plan or
  // consult it to authorize requests or hide the user's data.
  return account ? <AccountDetails key={scopedAccount(account)} dark={dark} /> : null;
}

function AccountDetails({ dark }: { dark: boolean }) {
  const tr = useTranslation();
  const { isConnected, isInternetReachable } = useNetInfo();
  const online = isConnected === true && isInternetReachable !== false;
  const [revision, refresh] = useState(0);
  const [rights, setRights] = useState<Rights | null | undefined>();
  const ink = dark ? '#F3F4F6' : '#1F2937';
  const muted = dark ? '#9CA3AF' : '#64748B';

  useEffect(() => {
    setRights(undefined);
    if (!online) return;
    let current = true;
    const controller = new AbortController();
    void apiClient.get('/entitlements', {
      signal: controller.signal, timeout: 8000, handleNotFoundLocally: true,
      headers: { 'Cache-Control': 'no-cache' },
    }).then(result => {
      if (current) setRights(envelope.parse(result).data);
    }).catch(() => { if (current) setRights(null); });
    return () => {
      current = false;
      controller.abort();
    };
  }, [online, revision]);

  function summary() {
    if (!online) return tr('联网后查看权益');
    if (rights === undefined) return tr('加载中');
    if (!rights) return tr('暂时无法获取权益');
    const state = tr(statusNames[rights.status]);
    if (rights.plan === rights.status && ['community', 'basic'].includes(rights.status)) return state;
    return rights.plan + ' · ' + state;
  }
  const formatTime = (value: string) => new Date(value).toLocaleString(appLocale(), {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });

  return (
    <>
      <Text accessibilityRole="header" style={{ color: muted, marginHorizontal: 6, marginTop: 16, marginBottom: 7, fontWeight: '600' }}>
        {tr('账号权益')}
      </Text>
      <View className="px-4 py-3" style={{ backgroundColor: dark ? '#1F2937' : '#F3F5F8', borderRadius: 18 }}>
        <View className="flex-row items-center">
          <Text accessibilityLiveRegion="polite" className="flex-1 text-base" style={{ color: ink }}>{summary()}</Text>
          {online && rights !== undefined && (
            <Pressable accessibilityRole="button" className="py-2 px-1" hitSlop={6} onPress={() => refresh(n => n + 1)}>
              <Text className="font-medium text-blue-500">{rights ? tr('刷新') : tr('重试')}</Text>
            </Pressable>
          )}
        </View>
        <Text className="text-xs mt-1" style={{ color: muted }}>{activeServer().api}</Text>
        {online && rights && (
          <>
            {rights.validFrom && (
              <Text className="text-sm mt-2" style={{ color: ink }}>{tr('生效时间 {0}', formatTime(rights.validFrom))}</Text>
            )}
            {rights.expiresAt && (
              <Text className="text-sm mt-1" style={{ color: ink }}>{tr('到期时间 {0}', formatTime(rights.expiresAt))}</Text>
            )}
            {Object.entries(rights.features).filter(([name]) => !core.has(name)).map(([name, feature]) => (
              <Text key={name} className="text-sm mt-2" style={{ color: ink }}>
                {name + ' · ' + (!feature.enabled ? tr('未启用') : feature.limit === null
                  ? tr('不限额') : tr('已用 {0} / {1}，剩余 {2}', feature.used, feature.limit, feature.remaining ?? '—'))}
              </Text>
            ))}
          </>
        )}
      </View>
    </>
  );
}
