import { MenuHost } from '@/shared/components/ui/AnchoredMenu';
import { View } from 'react-native';
import { Tabs, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { AiButton, AiSheet } from '@/features/ai/AiSheet';
import { aiOwner } from '@/features/ai/permissions';
import { useAuthStore } from '@/state/auth/useAuthStore';
import SwipeableTabPager from '@/shared/components/navigation/SwipeableTabPager';
import SettingsDrawer from '@/features/settings/components/SettingsDrawer';
import { TaskInputHost } from '@/features/tasks/components/TaskInputDialog';
import { useUIStore } from '@/state/ui/useUIStore';

export default function TabsLayout() {
  const [ai, setAi] = useState({ open: false, origin: { x: 0, y: 0 } });
  const workspace = useAuthStore(aiOwner);
  const { isSettingsOpen, setIsSettingsOpen, isDark } = useUIStore();
  const router = useRouter();
  useFocusEffect(useCallback(() => {
    const page = useUIStore.getState().pendingStartPage;
    if (page) {
      useUIStore.setState({ pendingStartPage: null, isSettingsOpen: false });
      router.navigate(`/${page}`);
    }
  }, [router]));

  return (
    <View style={{ flex: 1, backgroundColor: isDark ? '#111827' : '#F9FAFB' }}>
      <TaskInputHost overlayOpen={ai.open}>
        <MenuHost>
          <Tabs
            layout={({ state, descriptors, navigation }) => (
              <SwipeableTabPager
                routes={state.routes}
                index={state.index}
                renderTaskAction={(visibility, active) => (
                  <AiButton visibility={visibility} active={active} onPress={origin => setAi({ open: true, origin })} />
                )}
                headerRight={descriptors[state.routes[state.index].key].options.headerRight?.({
                  canGoBack: false,
                })}
                renderPage={(key) => descriptors[key].render()}
                onSelect={(name) => navigation.navigate(name)}
              />
            )}
          >
            <Tabs.Screen name="tasks" />
            <Tabs.Screen name="matrix" />
            <Tabs.Screen name="focus" />
            <Tabs.Screen name="countdown" />
            <Tabs.Screen name="stats" />
          </Tabs>
          <SettingsDrawer isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
          <AiSheet key={workspace} open={ai.open} origin={ai.origin} close={() => setAi(prev => ({ ...prev, open: false }))} />
        </MenuHost>
      </TaskInputHost>
    </View>
  );
}
