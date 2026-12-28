import { useTranslation } from '@/shared/i18n';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { pageThemes } from '@/shared/components/navigation/pageThemes';
import { FloatingTabBar, type GlassTabItem } from 'react-native-liquid-tabs';
import { requireOptionalNativeModule } from 'expo';
import { AppState, Keyboard, Platform } from 'react-native';
import { impactAsync, ImpactFeedbackStyle } from 'expo-haptics';
import { useUIStore } from '@/state/ui/useUIStore';
import type { BottomTabsProps } from './BottomTabs';

export { BlurTarget as TabBlurTarget } from 'react-native-liquid-tabs';
const NativeTabBar = memo(FloatingTabBar);

const feedback = Platform.OS === 'android'
  ? requireOptionalNativeModule<{ tabFeedback?: () => void }>('GlassMenuAndroid')
  : null;

const onTabTap = Platform.OS === 'ios'
  ? () => { void impactAsync(ImpactFeedbackStyle.Light).catch(() => {}); }
  : feedback?.tabFeedback ? () => feedback.tabFeedback?.() : undefined;

// The lens samples SVG paths so it can magnify and bend the actual tab icons.
const items: GlassTabItem[] = [
  {
    key: 'tasks',
    label: '任务',
    icon: {
      stroke:
        'M5 3.5h14a1.5 1.5 0 011.5 1.5v14a1.5 1.5 0 01-1.5 1.5H5A1.5 1.5 0 013.5 19V5A1.5 1.5 0 015 3.5zM7.5 12l3.2 3.2 6.3-7',
      solid: 'M5 3h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z',
      cutout: 'M7.5 12l3.2 3.2 6.3-7',
    },
  },
  {
    key: 'matrix',
    label: '矩阵',
    icon: {
      stroke: 'M3.5 3.5h7v7h-7zM13.5 3.5h7v7h-7zM3.5 13.5h7v7h-7zM13.5 13.5h7v7h-7z',
      solid: 'M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z',
    },
  },
  {
    key: 'focus',
    label: '专注',
    icon: {
      stroke: 'M9 2h6M12 2v2.5M17.8 6.2l1.7-1.7M12 5a8 8 0 100 16 8 8 0 000-16zM12 13l3.3-3.5',
      solid: 'M9 1.5h6v2H13v1a8.6 8.6 0 014.8 2l1.5-1.5 1.3 1.3-1.5 1.5A8.5 8.5 0 1111 4.5v-1H9z',
      cutout: 'M12 13l3.3-3.5',
    },
  },
  {
    key: 'countdown',
    label: '沙漏',
    icon: {
      stroke:
        'M5 3h14M5 21h14M6.5 3.5c0 4.6 1.6 6.1 5.5 8.5-3.9 2.4-5.5 3.9-5.5 8.5M17.5 3.5c0 4.6-1.6 6.1-5.5 8.5 3.9 2.4 5.5 3.9 5.5 8.5',
      solid:
        'M4.5 2.5h15v2h-1c-.2 3.1-1.6 5.5-4.8 7.5 3.2 2 4.6 4.4 4.8 7.5h1v2h-15v-2h1c.2-3.1 1.6-5.5 4.8-7.5-3.2-2-4.6-4.4-4.8-7.5h-1z',
      cutout: 'M8.5 6h7',
    },
  },
  {
    key: 'stats',
    label: '统计',
    icon: {
      stroke: 'M3 13h4v8H3zM10 3h4v18h-4zM17 8h4v13h-4z',
      solid: 'M3 13h4v8H3zM10 3h4v18h-4zM17 8h4v13h-4z',
    },
  },
];

const tabColors = items.map(item => pageThemes[item.key].color);

export default function BottomTabs({
  activeTab,
  onTabPress,
  blurTarget,
  pagerGesture,
}: BottomTabsProps) {
  const tr = useTranslation();
  const isDark = useUIStore((s) => s.isDark);
  const [surfaceKey, setSurfaceKey] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    // The glass background can survive a pause while the Skia icons and labels
    // lose their surface. Rebuild only the bar after Android resumes drawing.
    let active = AppState.currentState === 'active';
    let needsRefresh = AppState.currentState === 'background';
    let frame: number | undefined;
    const refresh = () => {
      if (!active || !needsRefresh || frame !== undefined || Keyboard.isVisible()) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        if (!active || Keyboard.isVisible()) return;
        needsRefresh = false;
        setSurfaceKey(key => key + 1);
      });
    };
    const subscription = AppState.addEventListener('change', state => {
      active = state === 'active';
      if (state === 'background') {
        needsRefresh = true;
        if (frame !== undefined) cancelAnimationFrame(frame);
        frame = undefined;
      } else if (active) refresh();
    });
    const keyboard = Keyboard.addListener('keyboardDidHide', refresh);
    return () => {
      subscription.remove();
      keyboard.remove();
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, []);
  const localizedItems = useMemo(() => items.map(item => ({ ...item, label: tr(item.label) })), [tr]);
  const select = useCallback((index: number) => onTabPress(items[index].key), [onTabPress]);
  return (
    <NativeTabBar
      key={surfaceKey}
      items={localizedItems}
      activeIndex={items.findIndex((item) => item.key === activeTab)}
      onChange={select}
      onTabTap={onTabTap}
      pagerGesture={pagerGesture}
      blurTarget={blurTarget}
      dark={isDark}
      activeColors={tabColors}
      hideOnKeyboard={false}
      inactiveColor={isDark ? '#AAB1BD' : '#68737D'}
      backgroundColor={isDark ? '#111827' : '#F9FAFB'}
    />
  );
}
