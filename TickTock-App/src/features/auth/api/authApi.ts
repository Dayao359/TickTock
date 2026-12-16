import { apiClient } from '@/shared/api/client';
import type {
  ApiResponse,
  LoginData,
  MeData,
  MessageData,
  RegisterData,
  UpdateProfileData,
} from '@/shared/api/types';

export const authApi = {
  login: (account: string, password: string) =>
    apiClient.post('/auth/login', { account, password }) as Promise<ApiResponse<LoginData>>,

  register: (email: string, name: string, password: string, verificationCode: string) =>
    apiClient.post('/auth/register', { email, name, password, verificationCode }) as Promise<
      ApiResponse<RegisterData>
    >,

  sendRegisterCode: (email: string) =>
    apiClient.post('/auth/send-register-code', { email }) as Promise<ApiResponse<MessageData>>,

  forgotPassword: (email: string) =>
    apiClient.post('/auth/forgot-password', { email }) as Promise<ApiResponse<MessageData>>,

  resetPasswordByCode: (email: string, code: string, newPassword: string) =>
    apiClient.post('/auth/verify-reset-code', { email, code, newPassword }) as Promise<
      ApiResponse<MessageData>
    >,

  getMe: (silent = false) => apiClient.get('/auth/me', { silent }) as Promise<ApiResponse<MeData>>,

  logout: () =>
    apiClient.post<ApiResponse<MessageData>>('/auth/logout', undefined, {
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    }),

  updateProfile: (data: { name?: string; avatar?: string }) =>
    apiClient.put('/auth/profile', data) as Promise<ApiResponse<UpdateProfileData>>,
};
