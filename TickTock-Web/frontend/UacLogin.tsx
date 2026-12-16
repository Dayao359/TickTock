import { userSession, adminSession, hostedMobile } from './userSession';
import { endpoints } from './endpoints';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

const { api } = endpoints;
type Provider = { mode: 'local' | 'uac'; accountUrl?: string };
let discovery: Promise<Provider> | undefined;

export function useLoginProvider() {
  const [provider, setProvider] = useState<Provider>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    discovery ??= fetch(api + '/auth/uac/provider', { cache: 'no-store' })
      .then(async response => {
        if (response.status === 404) return { mode: 'local' } as Provider;
        if (!response.ok) throw Error();
        const data = (await response.json()).data;
        if (!['local', 'uac'].includes(data?.mode)) throw Error();
        return data as Provider;
      }).catch(error => { discovery = undefined; throw error; });
    discovery.then(value => { if (active) setProvider(value); }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt]);
  const retry = useCallback(() => {
    setFailed(false);
    setAttempt(value => value + 1);
  }, []);
  return { provider, failed, retry };
}

const messages: Record<string, string> = {
  UAC_ADMIN: '此账号没有管理后台权限。',
  UAC_PENDING: '账号正在等待 TickTock 管理员审核。',
  UAC_INACTIVE: '此账号已停用，请联系管理员。',
  UAC_BIND: '已有工作区需要管理员核对绑定。',
  UAC_EMAIL: '请先在 UAC 验证邮箱。',
};

type Target = 'user' | 'admin';
async function finish(target: Target) {
  const admin = target === 'admin';
  const response = await fetch(api + (admin ? '/admin/auth/refresh' : '/auth/refresh'), {
    method: 'POST', credentials: 'include', headers: { 'X-Requested-With': 'XMLHttpRequest' },
  });
  if (!response.ok) throw Error();
  const { data } = await response.json();
  const profile = admin ? data?.admin : data?.user;
  if (!profile?.id || !data.accessToken) throw Error();
  if(!admin)localStorage.setItem('ticktock_mobile_mode','cloud');
  (admin ? adminSession : userSession).login(data.accessToken, profile);
  window.location.replace(admin ? '/console/dashboard' : '/app');
}

export function LoginEntry({ target, children, mobileForm = false, unavailable }: {
  target: Target; children: ReactNode; mobileForm?: boolean; unavailable?: (failed: boolean, retry: () => void) => ReactNode;
}) {
  const { provider, failed, retry } = useLoginProvider();
  const result = new URLSearchParams(window.location.search).get('uac');
  const [error, setError] = useState('');
  const exchange = useRef<Promise<void> | undefined>(undefined);
  // A browser keeps the fragment through redirects even when an older API omits display.
  const start = api + '/auth/uac/start?target=' + target
    + (target === 'user' && mobileForm ? '&display=touch#ticktock-local-mode' : '');
  useEffect(() => {
    if (!result && provider?.mode === 'uac') {
      if (target === 'user') {
        if (mobileForm) sessionStorage.setItem(hostedMobile, '1');
        else sessionStorage.removeItem(hostedMobile);
      }
      window.location.replace(start);
      return;
    }
    if (result === 'complete') {
      exchange.current ??= finish(target);
      exchange.current.catch(() => setError('登录会话已失效，请重新登录。'));
    }
  }, [target, result, provider?.mode, start, mobileForm]);
  if (!result && provider?.mode === 'local') return <>{children}</>;
  if (!result && !provider && unavailable) return <>{unavailable(failed, retry)}</>;
  const message = error || (failed ? '暂时无法连接 TickTock。' : result && result !== 'complete' ? messages[result] || '本次登录未完成。' : '');
  if (!message) return null;
  return <main className="min-h-screen flex items-center justify-center bg-gray-50 p-6">
    <section className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-sm">
      <p className="text-sm font-semibold text-blue-600">TickTock</p>
      <h1 className="mt-3 text-2xl font-semibold text-gray-900">{target === 'admin' ? '登录管理后台' : '登录工作区'}</h1>
      <p role="status" className="mt-3 text-sm text-gray-600">{message}</p>
      <a className="mt-6 block rounded-xl bg-blue-600 px-4 py-3 text-center font-medium text-white" href={failed || (target === 'user' && !mobileForm) ? window.location.pathname : start}>{failed ? '重新连接' : '重新登录'}</a>
      {mobileForm && <a className="mt-4 block text-center text-sm text-blue-600" href="/local-users">进入本地模式</a>}
    </section>
  </main>;
}
