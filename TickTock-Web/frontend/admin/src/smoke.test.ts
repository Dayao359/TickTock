import { adminSession } from '../../userSession';
import { useAuthStore } from './store/authStore';

describe('admin logout', () => {
  afterEach(() => {
    useAuthStore.getState().logout();
    localStorage.clear();
  });

  it('clears the admin profile and tokens without touching the user session', () => {
    localStorage.setItem('user_access_token', 'user-session');
    localStorage.setItem('admin_refresh_token', 'legacy-session');
    useAuthStore.getState().setAuth('admin-session', {
      id: 'admin-1',
      name: 'Admin',
      email: 'admin@example.org',
      role: 'NORMAL',
      status: 'ACTIVE',
      createdAt: '2026-01-01T00:00:00Z',
      lastLoginAt: null,
    });
    expect(adminSession.current()?.token).toBe('admin-session');
    expect(localStorage.getItem('admin_access_token')).toBeNull();
    expect(useAuthStore.getState().admin?.id).toBe('admin-1');

    useAuthStore.getState().logout();
    expect(useAuthStore.getState()).toMatchObject({ token: null, admin: null });
    expect(adminSession.current()).toBeNull();
    for (const key of ['admin_access_token', 'admin_info', 'admin_refresh_token']) {
      expect(localStorage.getItem(key)).toBeNull();
    }
    expect(localStorage.getItem('user_access_token')).toBe('user-session');
  });
});
