import { useCallback, useEffect, useState } from 'react';
import { z } from 'zod/v3';
import { apiClient } from '../api/client';
import { tr, useMobileLanguage } from '../mobile/language';

const baseFeatures = new Set(['personal', 'offline', 'sync', 'import', 'export']);
const statuses = {
  community: '社区版',
  basic: '基础版',
  active: '已生效',
  pending: '尚未生效',
  expired: '已过期',
  revoked: '已撤销',
};
const count = z.number().int().nonnegative();
const date = z.string().datetime({ offset: true }).nullable();
const reply = z.object({
  success: z.literal(true),
  data: z.object({
    plan: z.string().min(1),
    status: z.enum(['community', 'basic', 'active', 'pending', 'expired', 'revoked']),
    validFrom: date,
    expiresAt: date,
    features: z.record(z.object({
      enabled: z.boolean(),
      limit: count.nullable(),
      used: count,
      remaining: count.nullable(),
    })),
  }),
});
type Entitlements = z.infer<typeof reply>['data'];

function Details({ data }: { data: Entitlements }) {
  const language = useMobileLanguage(state => state.language);
  const format = (iso: string) => new Date(iso).toLocaleString(language === 'en' ? 'en' : 'zh-CN');
  const features = Object.entries(data.features).filter(([key]) => !baseFeatures.has(key));
  return <>
    <strong>{data.plan === data.status ? '' : data.plan + ' · '}{tr(statuses[data.status])}</strong>
    {data.validFrom && <p>{tr('生效时间')} <time dateTime={data.validFrom}>{format(data.validFrom)}</time></p>}
    {data.expiresAt
      ? <p>{tr('到期时间')} <time dateTime={data.expiresAt}>{format(data.expiresAt)}</time></p>
      : <p>{tr('无到期日')}</p>}
    {features.length > 0 && <dl>{features.map(([key, feature]) => (
      <div key={key}>
        <dt>{key}</dt>
        <dd>{!feature.enabled ? tr('未启用') : feature.limit === null
          ? tr('已用 {0} · 不限额', feature.used)
          : tr('已用 {0} / {1} · 剩余 {2}', feature.used, feature.limit, feature.remaining ?? '—')}</dd>
      </div>
    ))}</dl>}
  </>;
}

// Informational only. No stored snapshot or client-side decision can restrict an export.
export default function AccountEntitlements() {
  const [data, setData] = useState<Entitlements | null | undefined>();
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => {
    setData(undefined);
    setAttempt(n => n + 1);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    async function load() {
      try {
        if (navigator.onLine === false) return;
        const result = await apiClient.get('/entitlements', {
          signal: controller.signal,
          timeout: 6000,
          // A metadata lookup must not trigger a forced logout on an older server.
          validateStatus: status => status === 200 || status === 401,
        });
        if (controller.signal.aborted) return;
        const value = reply.parse(result).data;
        setData(value);
        const boundary = value.status === 'pending' ? value.validFrom : value.status === 'active' ? value.expiresAt : null;
        const delay = boundary ? Date.parse(boundary) - Date.now() : 0;
        if (delay > 0) timer = window.setTimeout(refresh, Math.min(delay + 500, 2_147_483_647));
      } catch {
        if (!controller.signal.aborted) setData(null);
      }
    }
    void load();
    window.addEventListener('online', refresh);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener('online', refresh);
    };
  }, [attempt, refresh]);

  const waiting = data === undefined && navigator.onLine !== false;
  return <section className="prefs-entitlements">
    <h3>{tr('账号权益')}</h3>
    <div className="drawer-pref-group">
      <div aria-live="polite">
        {data ? <Details data={data} /> : <p>{tr(waiting ? '正在查询权益…' : '暂时无法查询权益')}</p>}
      </div>
      <p>{tr('个人功能、离线、同步和导入导出始终可用。')}</p>
      <button type="button" disabled={waiting} onClick={refresh}>{tr('刷新权益')}</button>
    </div>
  </section>;
}
