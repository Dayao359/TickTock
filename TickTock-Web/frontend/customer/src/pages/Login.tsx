import {autoLogin,setAutoLogin} from '../../../userSession';
import SourceLink from '../../../SourceLink';
import {useIsMobile} from '../hooks/useIsMobile';
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, ArrowRight, ArrowLeft, UserPlus, Eye, EyeOff, Timer } from 'lucide-react';
import { tr } from '../mobile/language';
import '../../../../deployment/keycloak/themes/ticktock/login/resources/css/mobile-login.css';
import { motion, AnimatePresence } from 'motion/react';
import { useToast, useToastStore } from '../contexts/ToastContext';
import { useAuth } from '../store/AuthStore';

type PageMode = 'login' | 'register';

export default function Login({ connection = 'ready', retry, initialMode = 'login' }: { connection?: 'ready' | 'loading' | 'offline'; retry?: () => void; initialMode?: PageMode }) {
  const mobile=useIsMobile();
  const [automatic,setAutomatic]=useState(autoLogin);
  const [visible, setVisible] = useState(false);
  const [consent, setConsent] = useState(() => localStorage.getItem('ticktock_privacy_consent') === '1');
  const [sending, setSending] = useState(false);
  const navigate = useNavigate();
  const { showToast } = useToast();
  useEffect(() => {
    if (connection !== 'offline' || !retry) return;
    const id = showToast(tr('暂时无法连接 TickTock。'), 'error', {label: tr('重新连接'), run: retry});
    return () => useToastStore.getState().dismiss(id);
  }, [connection, retry, showToast]);
  const { login, register, sendRegisterCode, getRememberedEmail, setRememberedEmail } = useAuth();

  const [mode, setMode] = useState<PageMode>(initialMode);
  const rememberedEmail = getRememberedEmail();
  const [email, setEmail] = useState(rememberedEmail ?? '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name, setName] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [sendingCode, setSendingCode] = useState(false);
  const [rememberMe, setRememberMe] = useState(!!rememberedEmail);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (connection === 'offline') { retry?.(); return; }
    if (sending || connection !== 'ready') return;
    if (mobile && !consent) { showToast(tr('请先勾选并同意隐私政策。'), 'error'); return; }
    if (email && password) {
      setSending(true);
      const result = await login(email, password);
      setSending(false);
      if (result.ok) {
        setRememberedEmail(email, rememberMe);
        showToast('登录成功，欢迎回来！', 'success');
        navigate('/app');
      } else {
        showToast(result.message || '登录失败', 'error');
      }
    } else {
      showToast('请输入邮箱/用户名和密码', 'error');
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password || !name || !verificationCode) {
      showToast('请填写所有字段', 'error');
      return;
    }
    if (verificationCode.length !== 6) {
      showToast('验证码为6位数字', 'error');
      return;
    }
    if (password !== confirmPassword) {
      showToast('两次输入的密码不一致', 'error');
      return;
    }
    if (password.length < 6) {
      showToast('密码长度至少6位', 'error');
      return;
    }
    const result = await register(email, name, password, verificationCode);
    if (result.status === 'pending') {
      showToast(result.message || '注册成功，请等待管理员审核', 'success');
      switchMode('login');
    } else if (result.status === 'success') {
      showToast('注册成功！', 'success');
      navigate('/app');
    } else {
      showToast(result.message || '注册失败', 'error');
    }
  };

  const handleSendRegisterCode = async () => {
    if (!email) {
      showToast('请先输入邮箱地址', 'error');
      return;
    }
    setSendingCode(true);
    const result = await sendRegisterCode(email);
    setSendingCode(false);
    if (result.ok) {
      showToast(result.message || '验证码已发送', 'success');
    } else {
      showToast(result.message || '发送失败', 'error');
    }
  };

  const switchMode = (m: PageMode) => {
    setMode(m);
    setEmail('');
    setPassword('');
    setConfirmPassword('');
    setName('');
    setVerificationCode('');
  };

  if (mobile && mode === 'login') return (
    <main className="tt-phone-login">
      <header className="tt-phone-brand">
        <span className="tt-phone-logo"><Timer size={32} /></span>
        <h1>TickTock</h1><p>{tr('任务管理 & 专注计时器')}</p>
      </header>
      <form className="tt-phone-form" onSubmit={handleLogin} noValidate={connection === 'offline'}>
        <div className="tt-phone-field"><label htmlFor="mobile-account">{tr('邮箱 / 用户名')}</label>
          <input id="mobile-account" className="tt-account" autoComplete="username" autoCapitalize="none" required readOnly={connection !== 'ready'}
            value={email} onChange={e => setEmail(e.target.value)} placeholder={tr('请输入邮箱或用户名')} /></div>
        <div className="tt-phone-field"><label htmlFor="mobile-password">{tr('密码')}</label>
          <div className="tt-password-wrap"><input id="mobile-password" className="tt-password"
            type={visible ? 'text' : 'password'} autoComplete="current-password" required readOnly={connection !== 'ready'}
            value={password} onChange={e => setPassword(e.target.value)} placeholder={tr('请输入密码')} />
            <button type="button" aria-label={tr(visible ? '隐藏密码' : '显示密码')} onClick={() => setVisible(!visible)}>
              {visible ? <Eye size={20}/> : <EyeOff size={20}/>}</button></div></div>
        <div className="tt-phone-options">
          <label><input type="checkbox" checked={rememberMe} onChange={e => {
            setRememberMe(e.target.checked); if (!e.target.checked) setRememberedEmail('', false);
          }}/>{tr('记住我')}</label>
          <label><input type="checkbox" checked={automatic} onChange={e => {setAutoLogin(e.target.checked);setAutomatic(e.target.checked);}}/>{tr('自动登录')}</label>
        </div>
        <button className="tt-phone-submit" disabled={sending || connection === 'loading'}>{tr('登录')}</button>
      </form>
      <div className="tt-phone-links">
        <div>{tr('还没有账号？')} <button type="button" disabled={connection !== 'ready'} onClick={() => switchMode('register')}>{tr('立即注册')}</button></div>
        <a href="/forgot-password">{tr('忘记密码？')}</a>
        <div className="tt-consent"><input aria-label={tr('同意隐私政策')} type="checkbox" checked={consent} onChange={e => {
          setConsent(e.target.checked); localStorage.setItem('ticktock_privacy_consent', e.target.checked ? '1' : '0');
        }}/><a href="/privacy">{tr('隐私政策 / Privacy Policy')}</a></div>
      </div>
      <a href="/local-users" className="tt-local-mode">{tr('进入本地模式')}</a>
      <SourceLink />
    </main>
  );
  return (
    <div className="min-h-screen flex items-center justify-center bg-app-bg p-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: 'easeOut' }}
        className="bg-surface w-full max-w-md rounded-2xl shadow-xl overflow-hidden"
      >
        <div className="p-8">
          <div className="flex justify-center mb-8">
            <div className="bg-primary/10 p-3 rounded-full">
              <Clock className="w-10 h-10 text-primary" />
            </div>
          </div>

          <AnimatePresence mode="wait">
            {/* ─── 登录 ─── */}
            {mode === 'login' && (
              <motion.div
                key="login"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                transition={{ duration: 0.2 }}
              >
                <h1 className="text-2xl font-bold text-center text-gray-900 mb-2">TickTock</h1>
                <p className="text-center text-gray-500 mb-8 text-sm">让时间滴答作响，让效率如期而至</p>

                <form onSubmit={handleLogin} className="space-y-5">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">邮箱 / 用户名</label>
                    <input
                      type="text"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="username"
                      className="w-full px-4 py-2 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
                      placeholder=""
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">密码</label>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      className="w-full px-4 py-2 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
                      placeholder=""
                    />
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <label className="flex items-center text-gray-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setRememberMe(checked);
                          if (!checked) setRememberedEmail(email, false);
                        }}
                        className="mr-2 rounded text-primary focus:ring-primary"
                      />
                      记住我
                    </label>
                    <a href="/forgot-password" className="text-primary hover:underline">
                      忘记密码？
                    </a>
                  </div>
                  <button
                    type="submit"
                    className="w-full bg-primary text-white rounded-xl py-3 font-medium flex items-center justify-center hover:bg-primary/90 transition-all hover:scale-[1.02] active:scale-[0.98]"
                  >
                    登录工作台
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </button>
                </form>
              </motion.div>
            )}

            {/* ─── 注册 ─── */}
            {mode === 'register' && (
              <motion.div
                key="register"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.2 }}
              >
                <h1 className="text-2xl font-bold text-center text-gray-900 mb-2">创建账号</h1>
                <p className="text-center text-gray-500 mb-8 text-sm">加入 TickTock，开始高效管理时间</p>

                <form onSubmit={handleRegister} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">用户名</label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-4 py-2 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
                      placeholder=""
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">邮箱地址</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-4 py-2 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
                      placeholder=""
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">邮箱验证码</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={verificationCode}
                        onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ''))}
                        className="flex-1 px-4 py-2 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
                        placeholder="请输入6位验证码"
                      />
                      <button
                        type="button"
                        onClick={handleSendRegisterCode}
                        disabled={sendingCode}
                        className="px-3 py-2 text-sm rounded-xl border border-gray-200 text-primary hover:bg-primary/5 disabled:opacity-50"
                      >
                        {sendingCode ? '发送中...' : '发送验证码'}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">密码</label>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-4 py-2 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
                      placeholder=""
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">确认密码</label>
                    <input
                      type="password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full px-4 py-2 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
                      placeholder=""
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full bg-primary text-white rounded-xl py-3 font-medium flex items-center justify-center hover:bg-primary/90 transition-all hover:scale-[1.02] active:scale-[0.98]"
                  >
                    <UserPlus className="w-4 h-4 mr-2" />
                    注册并登录
                  </button>
                </form>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="bg-surface-alt p-6 text-center text-sm text-gray-500 border-t border-gray-100">
          {mode === 'login' ? (
            <>
              还没有账号？{' '}
              <button onClick={() => switchMode('register')} className="text-primary font-medium hover:underline">
                立即注册
              </button>
            </>
          ) : (
            <button
              onClick={() => switchMode('login')}
              className="text-primary font-medium hover:underline flex items-center justify-center gap-1 mx-auto"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> 返回登录
            </button>
          )}
        </div>
        {mobile && <a className="block bg-surface-alt pb-4 text-center text-sm text-gray-500 underline" href="/privacy">隐私政策</a>}
        <SourceLink />
      </motion.div>
    </div>
  );
}
