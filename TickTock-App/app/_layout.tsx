import { taskReminderOwner } from '@/features/local/context';
import { AppDialog } from '@/shared/components/ui/AppDialog';
import { useWorkspaceResume } from '@/shared/lib/workspaceResume';
import { loadLanguage, useTranslation } from '@/shared/i18n';
import '../global.css';
import { useEffect,useRef } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View, ActivityIndicator, Text, Platform, AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { useUIStore } from '@/state/ui/useUIStore';
import { ToastProvider } from '@/shared/components/ui/Toast';
import { useNetworkStatus } from '@/shared/hooks/useNetworkStatus';
import { useSocket } from '@/shared/hooks/useSocket';

import { mobileUpdatesEnabled } from '@/features/settings/mobileUpdates';
import UpdateOverlay from '@/features/settings/components/UpdateOverlay';
import StartupUpdate from '@/features/settings/components/StartupUpdate';
import TodayWidgetSync from '@/features/widget/TodayWidgetSync';
import WidgetNavigationBridge from '@/features/widget/WidgetNavigationBridge';
import { WindowRefreshRateHint } from '@/shared/components/ui/MotionWindow';
import { useFocusClockLifecycle } from '@/features/focus/focusClock';
import { useCountdownAlarmLifecycle } from '@/features/countdown/countdownEvents';

function NetworkWatcher() {
  useNetworkStatus();
  return null;
}

function SocketWatcher() {
  useSocket();
  return null;
}

export default function RootLayout() {
  const tr = useTranslation();
  const { isAuthenticated, localId, loading, verifySession, user, privacyAccepted, serverRevision, syncPending } = useAuthStore();
  const accountEmail = localId || (isAuthenticated ? user?.email : undefined);
  const checkedUpdate=useRef(false);
  useEffect(()=>{if(mobileUpdatesEnabled&&!__DEV__&&Platform.OS==='ios'&&isAuthenticated&&!localId&&!checkedUpdate.current){
    checkedUpdate.current=true;let active=true;
    void import('expo-updates').then(async updates=>{if(updates.isEnabled&&active&&(await updates.checkForUpdateAsync()).isAvailable&&active)await updates.fetchUpdateAsync();}).catch(()=>undefined);
    return()=>{active=false;};
  }},[isAuthenticated,localId]);
  const hasWorkspace = privacyAccepted && (isAuthenticated || !!localId);
  useEffect(() => {
    if (hasWorkspace) {
      void import('@/features/tasks/api/workCalendar').then(m => m.refreshWorkCalendar()).catch(() => undefined);
    }
  }, [hasWorkspace, localId, serverRevision]);
  const reloadData = useWorkspaceStore((s) => s.reloadData);
  const loadDefaultListName = useWorkspaceStore(s => s.loadDefaultListName);
  const accountId = user?.id || user?.email;
  useEffect(() => {
    const owner = localId ? { localId } : accountId ? { accountId } : null;
    if (!hasWorkspace || !owner) return;
    void loadDefaultListName(owner).catch(() => {
      // Keep the translated default if device preferences are unavailable.
    });
  }, [hasWorkspace, localId, accountId, loadDefaultListName]);
  const hydrated=useWorkspaceStore(s=>s.hydrated);
  const tasks=useWorkspaceStore(s=>s.tasks);
  const reminderOwner = taskReminderOwner(localId, isAuthenticated ? user?.id || user?.email : null);
  useEffect(() => {
    if (loading || Platform.OS === 'web') return;
    let active = true;
    void import('@/features/local/reminders').then(m => {
      if (active) return m.reconcileReminders(reminderOwner, hydrated ? tasks : null);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [loading, reminderOwner, tasks, hydrated, tr]);
  useEffect(()=>{if(!localId)return;const sub=AppState.addEventListener('change',s=>{if(s==='active')void reloadData();});return()=>sub.remove();},[localId,reloadData]);
  const loadTheme = useUIStore((s) => s.loadTheme);
  const isDark = useUIStore((s) => s.isDark);

  useEffect(() => {
    void loadLanguage();
    verifySession();

  }, [loadTheme, verifySession]);

  useEffect(() => {
    if (accountEmail) void reloadData();
  }, [accountEmail, reloadData]);

  useEffect(()=>{if(!loading){void loadTheme();void useUIStore.getState().loadStartPreferences();}},[loading,localId,loadTheme]);
  useWorkspaceResume();
  useFocusClockLifecycle();
  useCountdownAlarmLifecycle();

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ToastProvider>
          <StatusBar style={isDark ? 'light' : 'dark'} />
          {!loading && !localId && <NetworkWatcher />}
          <SocketWatcher />
          {Platform.OS === 'android' && <TodayWidgetSync />}
          {Platform.OS === 'android' && <WidgetNavigationBridge />}

          {loading && (
            <View
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                zIndex: 100,
                backgroundColor: isDark ? '#111827' : '#ffffff',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <View style={{ alignItems: 'center' }}>
                <View
                  style={{
                    width: 64,
                    height: 64,
                    backgroundColor: '#3B82F6',
                    borderRadius: 16,
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: 16,
                  }}
                >
                  <Ionicons name="timer" size={32} color="#ffffff" />
                </View>
                <Text
                  style={{
                    fontSize: 20,
                    fontWeight: 'bold',
                    color: isDark ? '#F3F4F6' : '#1F2937',
                    marginBottom: 16,
                  }}
                >
                  TickTock
                </Text>
                <ActivityIndicator size="large" color="#3B82F6" />
              </View>
            </View>
          )}

          {!loading && <Stack initialRouteName="index" key={localId??(isAuthenticated ? user?.id??user?.email : "login-" + serverRevision)} screenOptions={{
            headerShown: false,
            headerStyle: { backgroundColor: isDark ? '#1F2937' : '#ffffff' },
            headerTintColor: isDark ? '#F3F4F6' : '#1F2937',
          }}>
            <Stack.Screen name="index" options={{ animation: 'fade' }} />
            <Stack.Screen name="privacy" options={{headerShown:true,title:tr("隐私政策 / Privacy")}} />
            <Stack.Protected guard={!hasWorkspace}>
              <Stack.Screen name="(auth)" options={{ animation: 'fade', contentStyle: { backgroundColor: '#FFFFFF' } }} />
            </Stack.Protected>
            <Stack.Protected guard={hasWorkspace}>
              <Stack.Screen name="(workspace)" options={{ animation: 'fade' }} />
              <Stack.Screen name="task/[id]" options={{ animation: 'fade' }} />
              <Stack.Screen name="data-mode" options={{headerShown:true,title:tr("数据模式与备份")}} />
              <Stack.Screen name="about" options={{ animation: 'fade', headerShown: true, title: tr("关于") }} />
            </Stack.Protected>
          </Stack>}
          {hasWorkspace && mobileUpdatesEnabled && <UpdateOverlay />}
          {mobileUpdatesEnabled && Platform.OS === 'android' && <StartupUpdate enabled={hasWorkspace && !loading && !syncPending} />}
          <AppDialog />
          <WindowRefreshRateHint />
        </ToastProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
