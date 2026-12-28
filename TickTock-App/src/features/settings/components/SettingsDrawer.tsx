import EdgeScrollView from '@/shared/components/ui/EdgeScrollView';
import { FeedbackLinks } from './FeedbackLinks';
import { showDialog } from '@/shared/components/ui/AppDialog';
import { useCallback, useEffect, useState } from 'react';
import {
  Appearance,
  Platform,
  BackHandler,
  Dimensions,
  useWindowDimensions,
  Linking,
  Pressable,
  Share,
  StatusBar,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useIsFocused } from '@react-navigation/native';
import BottomSheet from '@/shared/components/ui/BottomSheet';
import { AboutContent } from '@/features/profile/screens/AboutScreen';
import LanguageSheet, { type Language } from '@/features/settings/components/LanguageSheet';
import { getLoginProvider, loginError } from '@/features/auth/uac';
import PasswordChangeModal from '@/features/settings/components/PasswordChangeModal';
import ProfileCard from '@/features/settings/components/ProfileCard';
import SettingsSection, {
  settingsBoundary,
  passwordBoundary,
  type SettingsMenuItem,
} from '@/features/settings/components/SettingsSection';
import { CARD_SHADOW } from '@/features/settings/components/settingsStyles';
import ThemeSheet, { type ThemeMode } from '@/features/settings/components/ThemeSheet';
import { appVersion } from '../mobileUpdates';
import { APP_NAME, SUPPORT_EMAIL, SHARE_URL } from '@/shared/config';
import { showToast } from '@/shared/components/ui/Toast';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { useUIStore } from '@/state/ui/useUIStore';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { setAppLanguage, useLanguage, useTranslation } from '@/shared/i18n';

import { drawerTiming } from '@/shared/components/navigation/swipeMotion';

const DRAWER_WIDTH = Math.min(Dimensions.get('window').width * 0.8, 380);
const TIMING_CONFIG = drawerTiming();

interface SettingsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function SettingsDrawer({ isOpen, onClose }: SettingsDrawerProps) {
  const tr = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const user = useAuthStore((state) => state.user);
  const localId = useAuthStore(s=>s.localId);
  const logout = useAuthStore((state) => state.logout);
  const theme = useUIStore((state) => state.theme);
  const setTheme = useUIStore((state) => state.setTheme);
  const isDark = useUIStore((state) => state.isDark);
  const reloadData = useWorkspaceStore((state) => state.reloadData);
  const [showThemeSheet, setShowThemeSheet] = useState(false);
  const [showLanguageSheet, setShowLanguageSheet] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const drawerColor = isDark ? '#111827' : '#F9FAFB';
  const [showFeedback, setShowFeedback] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused || !isOpen) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showFeedback) setShowFeedback(false);
      else if (showAbout) setShowAbout(false);
      else if (showPasswordModal) setShowPasswordModal(false);
      else if (showLanguageSheet) setShowLanguageSheet(false);
      else if (showThemeSheet) setShowThemeSheet(false);
      else onClose();
      return true;
    });
    return () => back.remove();
  }, [
    focused,
    isOpen,
    onClose,
    showAbout,
    showFeedback,
    showPasswordModal,
    showLanguageSheet,
    showThemeSheet,
  ]);
  const language = useLanguage(s => s.language);
  const drawerProgress = useSharedValue(0);

  useEffect(() => {
    drawerProgress.value = withTiming(isOpen ? 1 : 0, TIMING_CONFIG);
  }, [isOpen, drawerProgress]);

  const overlayStyle = useAnimatedStyle(() => ({ opacity: drawerProgress.value }));
  const drawerStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (drawerProgress.value - 1) * DRAWER_WIDTH }] }));

  const handleLogout = useCallback(() => {
    showDialog(tr("退出登录"), tr("确定要退出当前账号吗？"), [
      { text: tr("取消"), style: 'cancel' },
      {
        text: tr("退出"),
        style: 'destructive',
        onPress: async () => {
          onClose();
          await logout();
        },
      },
    ]);
  }, [tr, logout, onClose]);

  const handleSync = useCallback(async () => {
    try {
      await reloadData();
      showToast(tr("同步成功"), 'success');
    } catch {
      showToast(tr("同步失败"), 'error');
    }
  }, [tr, reloadData]);

  const handleShare = useCallback(async () => {
    try {
      await Share.share({ message: tr("TickTock - 专注效率，掌控时间"), ...(SHARE_URL ? { url: SHARE_URL } : {}) });
    } catch {
      // The native share sheet may be dismissed without sharing.
    }
  }, [tr]);

  const handleSetTheme = useCallback(
    (newTheme: ThemeMode) => {
      void setTheme(newTheme);
      setShowThemeSheet(false);
      const dark =
        newTheme === 'dark' || (newTheme === 'system' && Appearance.getColorScheme() === 'dark');
      StatusBar.setBarStyle(dark ? 'light-content' : 'dark-content', true);
    },
    [setTheme],
  );

  const handleSetLanguage = useCallback((newLanguage: Language) => {
    void setAppLanguage(newLanguage).catch(() => showToast(tr("无法保存语言选择，请重试。"), 'error'));
    setShowLanguageSheet(false);
  }, [tr]);

  const accountItems: SettingsMenuItem[] = [
    { icon: 'lock-closed-outline', label: tr("修改密码"), boundaryId: passwordBoundary, onPress: async () => {
      if (Platform.OS !== 'web') {
        router.push('/settings/change-password');
        return;
      }
      try {
        const provider = await getLoginProvider();
        if (provider.mode === 'uac' && provider.accountUrl) await Linking.openURL(provider.accountUrl);
        else setShowPasswordModal(true);
      } catch (error) { showDialog(tr("修改密码"), loginError(error)); }
    } },
  ];
  const appItems: SettingsMenuItem[] = [
    { icon: 'settings-outline', label: tr("设置"), boundaryId: settingsBoundary, onPress: () => router.push('/settings') },
    ...(Platform.OS === 'web' ? [{ icon: 'sync-outline' as const, label: tr("同步"), onPress: () => void handleSync() }] : []),
    {
      icon: theme === 'dark' ? 'moon' : 'sunny-outline',
      label: tr("深色模式"),
      value: theme === 'light' ? tr("浅色") : theme === 'dark' ? tr("深色") : tr("跟随系统"),
      onPress: () => setShowThemeSheet(true),
    },
    {
      icon: 'language-outline',
      label: tr("语言"),
      value: language === 'zh' ? tr("中文") : 'English',
      onPress: () => setShowLanguageSheet(true),
    },
    { icon: 'information-circle-outline', label: tr("关于"), onPress: () => setShowAbout(true) },
  ];
  const otherItems: SettingsMenuItem[] = [
    { icon: 'share-outline', label: tr("分享"), onPress: () => void handleShare() },
    { icon: 'chatbubble-ellipses-outline', label: tr("意见反馈"), onPress: () => setShowFeedback(true) },
  ];

  return (
    <>
      <Animated.View
        style={overlayStyle}
        className="absolute inset-0 z-50"
        pointerEvents={isOpen ? 'auto' : 'none'}
      >
        <Pressable
          className="flex-1"
          onPress={onClose}
          style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}
        />
      </Animated.View>
      <Animated.View
        className="absolute top-0 bottom-0 left-0 z-50"
        style={[
          drawerStyle,
          {
            width: DRAWER_WIDTH,
            borderTopRightRadius: 16,
            backgroundColor: drawerColor,
            shadowColor: '#000',
            shadowOffset: { width: 4, height: 0 },
            shadowOpacity: 0.15,
            shadowRadius: 20,
            elevation: 24,
          },
        ]}
        pointerEvents={isOpen ? 'auto' : 'none'}
      >
        <EdgeScrollView
          edgeColor={drawerColor}
          edgeRadius={16}
          className="flex-1 px-4"
          contentContainerStyle={{
            flexGrow: 1,
            paddingTop: insets.top + 24,
            paddingBottom: insets.bottom + 16,
          }}
        >
          <ProfileCard user={user} isDark={isDark} onPress={() => router.push('/profile-edit')} />
          {!localId && <SettingsSection title={tr("账户")} items={accountItems} isDark={isDark} />}
          <SettingsSection title={tr("应用")} items={appItems} isDark={isDark} />
          <SettingsSection title={tr("其他")} items={otherItems} isDark={isDark} />
          <View className="flex-1" />
          <View className="pt-4">
            <Pressable
              onPress={handleLogout}
              className="rounded-2xl py-3.5 flex-row items-center justify-center"
              style={[CARD_SHADOW, { backgroundColor: isDark ? '#1F2937' : '#FFFFFF' }]}
            >
              <Ionicons name="log-out-outline" size={20} color="#EF4444" />
              <Text className="ml-2 text-red-500 font-medium">{tr("退出登录")}</Text>
            </Pressable>
            <Text className="text-center text-xs text-gray-400 mt-4 mb-2">
              {APP_NAME} v{appVersion}
            </Text>
          </View>
        </EdgeScrollView>
      </Animated.View>
      <BottomSheet isOpen={showFeedback} onClose={() => setShowFeedback(false)}>
        <EdgeScrollView edgeColor={isDark ? "#1F2937" : "#FFFFFF"} style={{ maxHeight: Math.max(120, height - insets.top - 160) }} contentContainerStyle={{ paddingTop: 8, paddingBottom: 24 }}>
          <Text
            className="text-lg font-bold mb-4"
            style={{ color: isDark ? '#F3F4F6' : '#1F2937' }}
          >
            {tr("意见反馈")}
          </Text>
          <FeedbackLinks isDark={isDark} />
          {!!SUPPORT_EMAIL && <>
            <Text className="text-sm mb-1" style={{ color: isDark ? '#9CA3AF' : '#64748B' }}>
              {tr("反馈邮箱")}
            </Text>
            <Text
              selectable
              className="text-base mb-5"
              style={{ color: isDark ? '#F3F4F6' : '#1F2937' }}
            >
              {SUPPORT_EMAIL}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr("打开邮箱")}
              className="rounded-2xl flex-row items-center justify-center py-3.5 bg-blue-600"
              onPress={() =>
                Linking.openURL(
                  'mailto:' + SUPPORT_EMAIL + '?subject=' + encodeURIComponent(tr("TickTock 反馈")),
                ).catch(() => showToast(tr("请长按邮箱地址复制到邮件应用"), 'info'))
              }
            >
              <Ionicons name="mail-outline" size={18} color="#fff" />
              <Text className="ml-2 font-semibold text-white">{tr("打开邮箱")}</Text>
            </Pressable>
          </>}
        </EdgeScrollView>
      </BottomSheet>
      <BottomSheet isOpen={showAbout} onClose={() => setShowAbout(false)}>
        <Text style={{ color: isDark ? '#F3F4F6' : '#1F2937' }} className="text-lg font-bold mt-2">
          {tr("关于")}
        </Text>
        <AboutContent isDark={isDark} inDrawer />
      </BottomSheet>
      <ThemeSheet
        isOpen={showThemeSheet}
        isDark={isDark}
        theme={theme}
        onClose={() => setShowThemeSheet(false)}
        onSelect={handleSetTheme}
      />
      <LanguageSheet
        isOpen={showLanguageSheet}
        isDark={isDark}
        language={language}
        onClose={() => setShowLanguageSheet(false)}
        onSelect={handleSetLanguage}
      />
      <PasswordChangeModal
        visible={showPasswordModal}
        isDark={isDark}
        onClose={() => setShowPasswordModal(false)}
      />
    </>
  );
}
