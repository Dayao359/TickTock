import { Feedback } from '../components/Feedback';
import { accountKey } from '../../../endpoints';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import Privacy from './Privacy';
import { feedbackEmail, siteUrl } from './mobileConfig';
import { DetailTransition } from './components/DetailTransition';
import { version } from '../../package.json';
import { DrawerPassword } from './components/DrawerPassword';
import { useAuth } from '../store/AuthStore';
import { DrawerIcon } from './components/DrawerIcon';
import { DrawerAvatar, DrawerProfile, type DrawerIdentity } from './components/DrawerProfile';
import { setMobileLanguage, tr, useMobileLanguage } from './language';
import { changeArchive, readArchive } from './local/storage';
import { prefKey, WorkspaceSettings } from './MobileSettings';
import { useWorkspace } from './workspace';
import './drawer.css';

export type DrawerView = 'menu' | 'profile' | 'password' | 'settings' | 'data' | 'theme' | 'language' | 'about' | 'feedback' | 'share' | 'privacy' | 'logout';
const labels: Record<DrawerView, string> = {
  privacy: '隐私政策', menu: '侧边栏', profile: '编辑资料', password: '修改密码', settings: '设置', data: '设置',
  theme: '选择主题', language: '选择语言', about: '关于', feedback: '意见反馈', share: '分享', logout: '退出登录',
};
const themes = [
  { key: 'light', icon: 'sunny', label: '浅色模式', detail: '始终使用浅色外观' },
  { key: 'dark', icon: 'moon', label: '深色模式', detail: '始终使用深色外观' },
  { key: 'system', icon: 'sunny-outline', label: '跟随系统', detail: '自动切换浅色/深色' },
] as const;

function Group({ title, children }: { title: string; children: ReactNode }) {
  return <section className="drawer-group"><h3>{tr(title)}</h3><div className="drawer-card">{children}</div></section>;
}
function Row({ icon, label, value, onClick }: { icon: string; label: string; value?: string; onClick: () => void }) {
  return <button className="drawer-row" onClick={onClick}>
    <DrawerIcon name={icon} /><span>{tr(label)}</span>{value && <small>{value}</small>}<DrawerIcon name="chevron-forward" size={18} />
  </button>;
}
function Choice({ icon, label, detail, checked, select }: { icon: string; label: string; detail: string; checked: boolean; select: () => void }) {
  return <button className="drawer-choice" role="radio" aria-checked={checked} onClick={select}>
    <DrawerIcon name={icon} size={18} /><span>{label}<small>{detail}</small></span>{checked && <DrawerIcon name="checkmark-circle" />}
  </button>;
}

export function SettingsDrawer({ view, open, back }: { view?: DrawerView; open: (v: DrawerView) => void; back: () => void }) {
  const { profileId } = useWorkspace();
  const { user, logout } = useAuth();
  const language = useMobileLanguage(s => s.language);
  const [local, setLocal] = useState<DrawerIdentity>();
  const identity = profileId || (user?.id ? accountKey(user.id) : '');
  const person: DrawerIdentity = (profileId ? local : user) ?? { name: '', email: '' };
  const [theme, setTheme] = useState(() => localStorage.getItem(prefKey(identity, 'theme')) || 'system');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const lastRow = useRef<HTMLElement | null>(null);
  const currentView = useRef(view);
  currentView.current = view;
  const visible = !!view;
  const layer = view || 'menu';
  const page = ['profile', 'settings', 'data', 'password', 'privacy'].includes(layer);
  const overlay = layer !== 'menu';
  const activeSheet = overlay && !page ? layer : undefined;
  const [previousSheet, setPreviousSheet] = useState<DrawerView>();
  useLayoutEffect(() => {
    if (activeSheet) {
      setPreviousSheet(activeSheet);
    } else if (previousSheet) {
      const delay = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180;
      const timer = window.setTimeout(() => setPreviousSheet(undefined), delay);
      return () => clearTimeout(timer);
    }
  }, [activeSheet, previousSheet]);
  const sheet = activeSheet || (visible && !page ? previousSheet : undefined);

  useEffect(() => {
    if (!visible || !profileId) return;
    let live = true;
    readArchive(profileId).then(a => { if (live) setLocal({ ...a.profile, email: '' }); })
      .catch(() => { if (live) setMessage(tr('无法读取本地用户')); });
    return () => { live = false; };
  }, [visible, profileId]);

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (visible) {
      if (!node.open) node.showModal();
    } else if (node.open) {
      const timer = window.setTimeout(() => node.close(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 300);
      return () => clearTimeout(timer);
    }
  }, [visible]);
  useLayoutEffect(() => {
    if (!view) return;
    setMessage('');
    if (view === 'menu') lastRow.current?.focus({ preventScroll: true });
    else dialog.current?.querySelector<HTMLElement>('[data-drawer-heading]:not([inert] *)')?.focus({ preventScroll: true });
  }, [view]);
  function select(next: DrawerView) {
    lastRow.current = document.activeElement as HTMLElement;
    open(next);
  }
  async function chooseTheme(value: typeof themes[number]['key']) {
    if (saving) return;
    setSaving(true);
    try {
      if (profileId) await changeArchive(profileId, a => { a.preferences = { ...a.preferences, theme: value }; });
      localStorage.setItem(prefKey(identity, 'theme'), value);
      setTheme(value);
      document.documentElement.classList.toggle('dark', value === 'dark' || (value === 'system' && matchMedia('(prefers-color-scheme:dark)').matches));
      if (currentView.current === 'theme') back();
    } catch { setMessage(tr('保存本地偏好失败')); }
    finally { setSaving(false); }
  }
  async function share() {
    if (navigator.share) {
      try { await navigator.share({ text: tr('TickTock - 专注效率，掌控时间'), url: siteUrl }); return; }
      catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    select('share');
  }
  async function leave() {
    if (saving) return;
    setSaving(true);
    try {
      if (profileId) {
        localStorage.setItem('ticktock_mobile_mode', 'choose');
        localStorage.setItem('ticktock_local_auto', '0');
      } else await logout();
      window.location.replace('/login');
    } finally { setSaving(false); }
  }

  return <dialog ref={dialog} className="workspace-drawer" aria-label={tr(labels[layer])} data-closing={!visible}
    onCancel={e => { if (e.target !== e.currentTarget) return; e.preventDefault(); if (visible && !saving) back(); }}>
    <button className="drawer-scrim" tabIndex={-1} aria-label={tr('关闭侧边栏')} onClick={back} inert={overlay || !visible} />
    <aside className="drawer-panel" inert={overlay || !visible}>
      <button className="drawer-card drawer-identity" aria-label={tr('编辑个人资料')} disabled={!!profileId && !local}
        onClick={() => select('profile')}>
        <DrawerAvatar person={person} />
        <span className="drawer-name"><strong>{person.name || tr('未知用户')}</strong><small>{person.email}</small></span>
        <DrawerIcon name="chevron-forward" />
      </button>
      {!profileId && <Group title="账户"><Row icon="lock-closed-outline" label="修改密码" onClick={() => select('password')} /></Group>}
      <Group title="应用">
        <Row icon="settings-outline" label="设置" onClick={() => select('settings')} />
        <Row icon={theme === 'dark' ? 'moon' : 'sunny-outline'} label="深色模式" value={tr(theme === 'system' ? '跟随系统' : theme === 'dark' ? '深色' : '浅色')} onClick={() => select('theme')} />
        <Row icon="language-outline" label="语言" value={language === 'zh' ? tr('中文') : 'English'} onClick={() => select('language')} />
        <Row icon="information-circle-outline" label="关于" onClick={() => select('about')} />
      </Group>
      <Group title="其他">
        <Row icon="share-outline" label="分享" onClick={() => void share()} />
        <Row icon="chatbubble-ellipses-outline" label="意见反馈" onClick={() => select('feedback')} />
      </Group>
      <footer><button className="drawer-card drawer-logout" onClick={() => select('logout')}><DrawerIcon name="log-out-outline" />{tr('退出登录')}</button>
        <small>TickTock v{version}</small>
      </footer>
    </aside>
    <DetailTransition value={page ? layer : undefined} origin={lastRow.current ?? undefined}>
      {pageView => <section className="drawer-page" key={pageView}>
      <header><button aria-label={tr('返回')} onClick={back}><DrawerIcon name="chevron-back" size={24} /></button><h2 data-drawer-heading tabIndex={-1}>{tr(labels[pageView])}</h2></header>
      <div className="drawer-page-body">
        {pageView === 'privacy' && <Privacy embedded />}
        {pageView === 'profile' && <DrawerProfile person={person} onSaved={updated => { if (profileId) setLocal(updated); if (currentView.current === 'profile') back(); }} />}
        {pageView === 'password' && <DrawerPassword />}
        {(pageView === 'settings' || pageView === 'data') && <WorkspaceSettings initialData={pageView === 'data'} />}
      </div>
    </section>}
    </DetailTransition>
    {sheet && <div className={'drawer-overlay' + (sheet === 'logout' ? ' drawer-confirm' : '')} key={sheet} data-closing={!activeSheet} inert={!activeSheet}>
      <button className="drawer-sheet-scrim" aria-label={tr('关闭')} tabIndex={-1} disabled={saving} onClick={back} />
      <section className={sheet === 'logout' ? 'drawer-sheet app-prompt' : 'drawer-sheet'}>
        <h2 data-drawer-heading tabIndex={-1}>{tr(labels[sheet])}</h2>
        {sheet === 'theme' && <fieldset role="radiogroup" aria-label={tr('选择主题')} disabled={saving}>
          {themes.map(t => <div key={t.key}><Choice icon={t.icon} label={tr(t.label)} detail={tr(t.detail)} checked={t.key === theme} select={() => void chooseTheme(t.key)} /></div>)}
        </fieldset>}
        {sheet === 'language' && <div role="radiogroup" aria-label={tr('选择语言')}>
          {(['zh', 'en'] as const).map(l => <div key={l}><Choice icon="language-outline" label={l === 'zh' ? '中文' : 'English'} detail={l === 'zh' ? '简体中文' : 'English'} checked={language === l} select={() => { setMobileLanguage(l); back(); }} /></div>)}
        </div>}
        {sheet === 'about' && <>
          <div className="drawer-about"><i><DrawerIcon name="time-outline" size={40} /></i><strong>TickTock</strong><small>v{version}</small><p>{tr('专注效率，掌控时间')}</p></div>
          <button className="drawer-policy" onClick={() => select('privacy')}><DrawerIcon name="document-text-outline" />{tr('隐私政策')}<DrawerIcon name="chevron-forward" size={18} /></button>
          <button className="drawer-policy" onClick={() => select('feedback')}><DrawerIcon name="chatbubble-ellipses-outline" />{tr('意见反馈')}<DrawerIcon name="chevron-forward" size={18} /></button>
          <p className="drawer-copyright">© 2025 TickTock</p>
        </>}
        {sheet === 'feedback' && <Feedback tr={tr} compact />}
        {sheet === 'feedback' && feedbackEmail && <><small>{tr('反馈邮箱')}</small><p className="drawer-address">{feedbackEmail}</p>
          <a className="drawer-primary" href={'mailto:' + feedbackEmail + '?subject=' + encodeURIComponent(tr('TickTock 反馈'))}><DrawerIcon name="mail-outline" size={18} />{tr('打开邮箱')}</a></>}
        {sheet === 'share' && <><p className="drawer-address">{siteUrl}</p><button className="drawer-primary" onClick={async () => {
          try { await navigator.clipboard.writeText(siteUrl); setMessage(tr('链接已复制')); } catch { setMessage(tr('请长按链接复制')); }
        }}>{tr('复制链接')}</button></>}
        {sheet === 'logout' && <><p>{tr('确定要退出当前账号吗？')}</p><footer><button data-cancel disabled={saving} onClick={back}>{tr('取消')}</button><button data-danger="true" disabled={saving} onClick={() => void leave()}>{tr('退出')}</button></footer></>}
      </section>
    </div>}
    {message && <p className="drawer-notice" role="status">{message}</p>}
  </dialog>;
}
