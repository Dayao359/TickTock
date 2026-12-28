import { taskStartLabels, useUIStore } from '@/state/ui/useUIStore';
import * as SecureStore from 'expo-secure-store';

const mockedGetItemAsync = jest.mocked(SecureStore.getItemAsync);

// 每个测试前重置 Store
beforeEach(() => {
  useUIStore.setState({
    isSettingsOpen: false,
    theme: 'system',
    isDark: false,
  });
});

describe('UIStore', () => {
  describe('setIsSettingsOpen', () => {
    it('应能打开设置面板', () => {
      useUIStore.getState().setIsSettingsOpen(true);
      expect(useUIStore.getState().isSettingsOpen).toBe(true);
    });

    it('应能关闭设置面板', () => {
      useUIStore.getState().setIsSettingsOpen(true);
      useUIStore.getState().setIsSettingsOpen(false);
      expect(useUIStore.getState().isSettingsOpen).toBe(false);
    });
  });

  describe('setTheme', () => {
    it('设置为 dark 时 isDark 应为 true', async () => {
      await useUIStore.getState().setTheme('dark');
      expect(useUIStore.getState().theme).toBe('dark');
      expect(useUIStore.getState().isDark).toBe(true);
    });

    it('设置为 light 时 isDark 应为 false', async () => {
      await useUIStore.getState().setTheme('light');
      expect(useUIStore.getState().theme).toBe('light');
      expect(useUIStore.getState().isDark).toBe(false);
    });

    it('设置为 system 时应根据系统配色决定 isDark', async () => {
      await useUIStore.getState().setTheme('system');
      expect(useUIStore.getState().theme).toBe('system');
      // isDark 取决于 Appearance.getColorScheme() mock 返回值
      expect(typeof useUIStore.getState().isDark).toBe('boolean');
    });
  });

  describe('loadTheme', () => {
    it('SecureStore 无缓存时应保持默认值', async () => {
      await useUIStore.getState().loadTheme();
      expect(useUIStore.getState().theme).toBe('system');
    });

    it('SecureStore 有缓存时应恢复主题', async () => {
      mockedGetItemAsync.mockResolvedValueOnce('dark');

      await useUIStore.getState().loadTheme();
      expect(useUIStore.getState().theme).toBe('dark');
      expect(useUIStore.getState().isDark).toBe(true);
    });

    it('SecureStore 缓存无效值时应忽略', async () => {
      mockedGetItemAsync.mockResolvedValueOnce('invalid_theme');

      await useUIStore.getState().loadTheme();
      expect(useUIStore.getState().theme).toBe('system');
    });
  });
});

describe('首次进入任务', () => {
  it('缺省使用今日，无法识别的旧设置也回退到今日', async () => {
    mockedGetItemAsync.mockResolvedValueOnce('obsolete');
    await useUIStore.getState().loadStartPreferences();
    expect(useUIStore.getState().initialTaskFilter).toBe('today');
  });

  it('保存新默认值后立即应用，重新启动时读回', async () => {
    await useUIStore.getState().loadStartPreferences();
    await useUIStore.getState().setTaskStart('lists');
    expect(useUIStore.getState()).toMatchObject({ taskStart: 'lists', initialTaskFilter: 'lists' });
    mockedGetItemAsync.mockResolvedValueOnce('lists');
    await useUIStore.getState().loadStartPreferences();
    expect(useUIStore.getState().initialTaskFilter).toBe('lists');
  });

  it('任务分页依次为清单、今日和回收站', () => {
    expect(Object.keys(taskStartLabels)).toEqual(['lists', 'today', 'trash']);
  });

  it.each([['done', 'today'], ['trash', 'trash']])('升级后旧分页 %s 读取为 %s', async (legacy, expected) => {
    mockedGetItemAsync.mockResolvedValueOnce(legacy);
    await useUIStore.getState().loadStartPreferences();
    expect(useUIStore.getState()).toMatchObject({
      taskStart: expected, initialTaskFilter: expected, hasTaskStartPreference: true,
    });
  });
});
