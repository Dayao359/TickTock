/**
 * TickTock — App Root
 */

import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useSearchParams } from 'react-router-dom';
import { ToastContainer, useToast } from './contexts/ToastContext';
import { useAuth, useAuthStore } from './store/AuthStore';
import { TaskProvider } from './store/TaskStore';
import { useReminderChecker } from './hooks/useReminderChecker';
import { LoginEntry } from '../../UacLogin';
import Login from './pages/Login';
import ForgotPassword from './pages/ForgotPassword';
import Main from './pages/Main';
import { useMobileLanguage } from './mobile/language';
import Privacy from './mobile/Privacy';
import LocalEntry, { LocalUsers } from './mobile/LocalEntry';
import { useIsMobile } from './hooks/useIsMobile';
import DesktopAccount from './desktop/Account';
import DesktopLocal, { DesktopProfiles } from './desktop/Local';

/** 路由守卫：未登录跳转 /login */
function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user } = useAuth();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <React.Fragment key={user?.id}>{children}</React.Fragment>;
}

/** 路由守卫：已登录跳转 /app */
function RedirectIfAuth({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  if (isAuthenticated) return <Navigate to="/app" replace />;
  return <>{children}</>;
}

/** 提醒检查器：在 TaskProvider 内部运行，可以访问 store */
export function ReminderChecker() {
  const { showToast } = useToast();
  useReminderChecker(showToast);
  return null;
}

function CustomerLogin() {
  const mobile = useIsMobile();
  const [params] = useSearchParams();
  const { isAuthenticated } = useAuth();
  if (mobile && isAuthenticated && !params.has('uac')) return <Navigate to="/app" replace />;
  if (!mobile && !params.has('uac')) return <RedirectIfAuth><DesktopAccount operation="login" /></RedirectIfAuth>;
  return (
    <LoginEntry target="user" mobileForm={mobile} unavailable={mobile ? (failed, retry) => <Login connection={failed ? 'offline' : 'loading'} retry={retry} /> : undefined}>
      <RedirectIfAuth>
        <Login />
      </RedirectIfAuth>
    </LoginEntry>
  );
}
export default function App() {
  const language = useMobileLanguage((s) => s.language);
  useEffect(() => {
    document.documentElement.lang = language === 'en' ? 'en' : 'zh-CN';
  }, [language]);
  const mobile = useIsMobile();
  const localResume = location.pathname === '/' && localStorage.getItem(mobile ? 'ticktock_mobile_mode' : 'ticktock_desktop_mode') === 'local';
  useEffect(() => {
    if (!new URLSearchParams(location.search).has('uac') && location.pathname !== '/local' && location.pathname !== '/local-users' && !localResume)
      void useAuthStore.getState().verifySession();
  }, []);
  return (
    <>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<CustomerLogin />} />
          <Route path="/register" element={mobile ? <Navigate to="/login" replace /> : <RedirectIfAuth><DesktopAccount operation="register" /></RedirectIfAuth>} />
          <Route
            path="/forgot-password"
            element={
              !mobile ? <RedirectIfAuth><DesktopAccount operation="recover" /></RedirectIfAuth> :
              <LoginEntry target="user">
                <RedirectIfAuth>
                  <ForgotPassword />
                </RedirectIfAuth>
              </LoginEntry>
            }
          />
          <Route
            path="/app"
            element={
              <RequireAuth>
                <TaskProvider>
                  <ReminderChecker />
                  <Main />
                </TaskProvider>
              </RequireAuth>
            }
          />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/local" element={mobile ? <LocalEntry /> : <DesktopLocal />} />
          <Route path="/local-users" element={mobile ? <LocalUsers /> : <DesktopProfiles />} />
          <Route path="*" element={<Navigate to={localResume ? '/local' : '/app'} replace />} />
        </Routes>
      </BrowserRouter>

      <ToastContainer />
    </>
  );
}
