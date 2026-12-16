import { fetch } from 'expo/fetch';
import { showToast } from '@/shared/components/ui/Toast';
import { focusApi } from './focusApi';

jest.mock('@/shared/components/ui/Toast', () => ({ showToast: jest.fn() }));
jest.mock('@/shared/lib/storage', () => ({ getTokens: async () => null }));
jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));

test('a missing focus summary rejects locally and other HTTP failures retain their toast', async () => {
  let status = 404;
  jest.mocked(fetch).mockImplementation(async () => ({
    status, statusText: '', headers: {}, text: async () => '{}',
  }) as never);
  await expect(focusApi.taskSummary('task-1')).rejects.toMatchObject({ response: { status: 404 } });
  expect(showToast).not.toHaveBeenCalled();

  await expect(focusApi.list()).rejects.toMatchObject({ response: { status: 404 } });
  expect(showToast).toHaveBeenCalledWith('请求的资源不存在', 'error');

  status = 503;
  await expect(focusApi.taskSummary('task-1')).rejects.toMatchObject({ response: { status: 503 } });
  expect(showToast).toHaveBeenCalledWith('服务器繁忙，请稍后重试', 'error');
    jest.mocked(showToast).mockClear();
    await expect(focusApi.taskSummary('task-1', true)).rejects.toMatchObject({ response: { status: 503 } });
    expect(showToast).not.toHaveBeenCalled();
});
