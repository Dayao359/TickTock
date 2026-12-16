import { useState, type FormEvent } from 'react';
import { useLoginProvider } from '../../../../UacLogin';
import { useAuth } from '../../store/AuthStore';
import { tr } from '../language';

export function DrawerPassword() {
  const { provider, failed, retry } = useLoginProvider();
  const { user, forgotPassword, resetPasswordByCode, logout } = useAuth();
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!provider) return <div className="drawer-password">
    {failed ? <button type="button" onClick={retry}>{tr('重新加载')}</button> : tr('加载中…')}
  </div>;
  // Credentials for federated accounts must be changed by the identity provider.
  if (provider.mode === 'uac') return <div className="drawer-password">
    <a className="drawer-primary" href={provider.accountUrl}>{tr('前往 UAC 修改密码')}</a>
  </div>;
  const email = user?.email || '';
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email || busy) return;
    setError('');
    const form = new FormData(event.currentTarget);
    if (sent && form.get('password') !== form.get('confirmation')) {
      setError(tr('两次密码不一致'));
      return;
    }
    setBusy(true);
    try {
      const result = sent
        ? await resetPasswordByCode(email, String(form.get('code')), String(form.get('password')))
        : await forgotPassword(email);
      if (!result.ok) setError(tr(result.message || '请稍后重试。'));
      else if (!sent) setSent(true);
      else {
        await logout();
        window.location.replace('/login');
      }
    } catch { setError(tr('请稍后重试。')); }
    finally { setBusy(false); }
  }
  return <form className="drawer-password" onSubmit={submit}>
    <h3>{tr(sent ? '设置新密码' : '验证账号邮箱')}</h3>
    <p>{sent ? tr('验证码已发送至 {0}，请输入验证码和新密码。', email) : tr('验证码将发送到当前账号的邮箱')}</p>
    {!sent ? <label>{tr('邮箱')}<input readOnly value={email} type="email" autoComplete="username" /></label> :
      <>
        <label>{tr('验证码')}<input name="code" autoComplete="one-time-code" required pattern="[0-9]{6}" maxLength={6} inputMode="numeric" placeholder={tr('输入邮箱验证码')} /></label>
        <label>{tr('新密码')}<input name="password" type="password" required autoComplete="new-password" minLength={6} placeholder={tr('至少 {0} 位', 6)} /></label>
        <label>{tr('确认新密码')}<input name="confirmation" type="password" required autoComplete="new-password" minLength={6} placeholder={tr('再次输入新密码')} /></label>
      </>}
    {error && <p role="alert">{error}</p>}
    <button type="submit" className="drawer-primary" disabled={!email || busy}>{tr(sent ? '确认修改密码' : '发送验证码')}</button>
    {sent && <button type="button" disabled={busy} onClick={() => { setSent(false); setError(''); }}>{tr('重新获取验证码')}</button>}
  </form>;
}
