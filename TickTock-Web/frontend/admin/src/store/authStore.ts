import { create } from 'zustand';
import type { Admin } from '@ticktock/shared-types/admin';

import { adminSession } from '../../../userSession';

interface AuthState {
  token: string | null;
  admin: Admin | null;
  setAuth: (accessToken: string, admin: Admin) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  token: adminSession.current()?.token ?? null,
  admin: adminSession.current()?.profile ?? null,
  setAuth: (accessToken, admin) => {
    adminSession.login(accessToken, admin);
    set({ token: accessToken, admin });
  },
  logout: () => {
    adminSession.clear();
    localStorage.removeItem('admin_refresh_token');
    set({ token: null, admin: null });
  },
}));
