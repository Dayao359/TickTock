import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Clock, HardDrive } from 'lucide-react';
import { useLoginProvider } from '../../../UacLogin';
import { userSession, hostedMobile } from '../../../userSession';
import { apiClient } from '../api/client';
import { useAuthStore } from '../store/AuthStore';
import { useToast } from '../contexts/ToastContext';
import Login from '../pages/Login';
import ForgotPassword from '../pages/ForgotPassword';
import './desktop.css';

type Operation = 'login' | 'register' | 'recover';
type Challenge = { type: 'verify_email' | 'totp'; session: string; challenge: string; retry?: boolean };
const titles = { login: '登录工作台', register: '创建账号', recover: '找回密码' };

async function submit(path: string, body: Record<string, unknown>) {
  const response = await fetch(apiClient.defaults.baseURL + '/auth/uac/desktop/' + path, {
    method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify(body),
  });
  const reply = await response.json().catch(() => null);
  if (!response.ok || !reply?.success) throw Error(reply?.error?.message || '无法连接账号服务，请稍后重试');
  return reply.data;
}

export function AccountForm({ operation, accountEmail, enabled = true }: {
  operation: Operation; accountEmail?: string; enabled?: boolean;
}) {
  const [account, setAccount] = useState(accountEmail || '');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [code, setCode] = useState('');
  const [request, setRequest] = useState('');
  const [challenge, setChallenge] = useState<Challenge>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { showToast } = useToast();
  const navigate = useNavigate();
  const login = operation === 'login';
  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy || !enabled) return;
    setBusy(true);
    setError('');
    try {
      if (login) {
        const result = challenge ? await submit('verify', { ...challenge, code }) : await submit('login', { account, password });
        setPassword('');
        setCode('');
        if (result.type) {
          setChallenge(result);
          if (result.retry) setError('验证码有误，请重新输入');
          return;
        }
        if (!result.user?.id || !result.accessToken) throw Error('登录会话无效，请重新登录');
        sessionStorage.removeItem(hostedMobile);
        userSession.login(result.accessToken, result.user);
        localStorage.setItem('ticktock_desktop_mode', 'account');
        useAuthStore.setState({ user: result.user, isAuthenticated: true, loading: false });
        navigate('/app', { replace: true });
      } else if (!request) {
        setRequest((await submit(operation + '/code', { email: account.trim() })).request);
      } else {
        if (password !== confirmation) throw Error('两次输入的密码不一致');
        await submit(operation + '/complete', { request, code, password, ...(operation === 'register' ? { username } : {}) });
        if (accountEmail) await useAuthStore.getState().logout();
        showToast(operation === 'register' ? '账号已创建，请登录' : '密码已更新，请使用新密码登录', 'success');
        navigate('/login', { replace: true });
      }
    } catch (e) {
      setError(e instanceof TypeError ? '无法连接账号服务，请检查网络' : e instanceof Error ? e.message : '请求失败，请重试');
    } finally { setBusy(false); }
  }
  return <form className="pc-form" onSubmit={send}>
    {!challenge && <label>{login ? '邮箱 / 用户名' : '账号邮箱'}
      <input required autoComplete={login ? 'username' : 'email'} type={login ? 'text' : 'email'} value={account}
        readOnly={Boolean(request || accountEmail)} onChange={e => setAccount(e.target.value)} /></label>}
    {request && operation === 'register' && <label>用户名<input required maxLength={6} autoComplete="username"
      placeholder="1 至 6 个汉字、字母、数字或下划线" value={username} onChange={e => setUsername(e.target.value)} /></label>}
    {(request || challenge) && <label>{challenge?.type === 'totp' ? '身份验证器动态码' : '邮箱验证码'}
      <input required autoFocus inputMode="numeric" autoComplete="one-time-code" pattern={operation === 'register' ? '[0-9]{8}' : '[0-9]{4,12}'}
        value={code} onChange={e => setCode(e.target.value.trim())} /></label>}
    {((login && !challenge) || request) && <label>{login ? '密码' : '新密码'}
      <input required type="password" minLength={login ? 1 : 8} autoComplete={login ? 'current-password' : 'new-password'}
        value={password} onChange={e => setPassword(e.target.value)} /></label>}
    {request && <label>确认密码<input required type="password" autoComplete="new-password" value={confirmation}
      onChange={e => setConfirmation(e.target.value)} /></label>}
    {error && <p role="alert">{error}</p>}
    <button className="pc-primary" disabled={busy || !enabled}>{busy ? '处理中…' : login ? challenge ? '验证并登录' : '登录' :
      request ? operation === 'register' ? '创建账号' : '保存新密码' : '发送验证码'}</button>
    {request && <button type="button" disabled={busy} onClick={() => { setRequest(''); setCode(''); setError(''); }}>重新申请验证码</button>}
    {challenge && <button type="button" disabled={busy} onClick={() => { setChallenge(undefined); setCode(''); setError(''); }}>重新登录</button>}
  </form>;
}

export default function DesktopAccount({ operation }: { operation: Operation }) {
  const { provider, failed, retry } = useLoginProvider();
  if (provider?.mode === 'local') return <>
    {operation === 'recover' ? <ForgotPassword /> : <Login initialMode={operation} />}
    <Link className="pc-local-shortcut" to="/local-users"><HardDrive size={18} />进入本地模式</Link>
  </>;
  return <main className="pc-entry"><section className="pc-card pc-account">
    <div className="pc-brand"><Clock size={22}/>TickTock</div>
    <h1>{titles[operation]}</h1>
    <div key={operation}><AccountForm operation={operation} enabled={provider?.mode === 'uac'} /></div>
    {!provider && <p role="status">{failed ? <>账号服务未连接。 <button onClick={retry}>重新连接</button></> : '正在连接账号服务…'}</p>}
    <nav>{operation !== 'login' && <Link to="/login">返回登录</Link>}
      {operation === 'login' && <><Link to="/register">创建账号</Link><Link to="/forgot-password">忘记密码</Link></>}</nav>
    <Link className="pc-local" to="/local-users"><HardDrive size={18}/>进入本地模式</Link>
  </section></main>;
}
