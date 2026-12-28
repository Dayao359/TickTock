import { useTranslation } from '@/shared/i18n';
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import {
  BackHandler,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { FullWindowOverlay } from 'react-native-screens';
import { MotionModal as Modal } from './MotionWindow';
import EdgeScrollView from './EdgeScrollView';
import { useUIStore } from '@/state/ui/useUIStore';

const MenuLayer = createContext<Dispatch<SetStateAction<ReactNode>> | null>(null);

export function MenuHost({ children }: { children: ReactNode }) {
  const [layer, setLayer] = useState<ReactNode>(null);
  return (
    <MenuLayer.Provider value={setLayer}>
      {children}
      {layer}
    </MenuLayer.Provider>
  );
}

export function InlineMenu({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const setLayer = useContext(MenuLayer);
  useLayoutEffect(() => {
    setLayer?.(children);
    return () => setLayer?.(null);
  }, [children, setLayer]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);
  return setLayer ? null : children;
}

export type MenuAnchor = { right: number; top: number; bottom: number };
export function AnchoredMenu({
  anchor,
  count,
  onClose,
  children,
  inline = false,
  glass = false,
  preferredWidth,
  scroll = true,
  fitOptions = false,
  centerOnTrigger = false,
}: {
  inline?: boolean;
  glass?: boolean;
  preferredWidth?: number;
  scroll?: boolean;
  fitOptions?: boolean;
  centerOnTrigger?: boolean;
  anchor: MenuAnchor;
  count: number;
  onClose: () => void;
  children: (rowHeight: number) => ReactNode;
}) {
  const tr = useTranslation();
  const { width, height, fontScale } = useWindowDimensions();
  const inset = useSafeAreaInsets();
  const rowHeight = Math.max(centerOnTrigger ? 44 : 48, Math.ceil(24 * fontScale + 20));
  const menuWidth = Math.min(width - 32, Math.max(preferredWidth ?? 176, 92 + 64 * fontScale));
  const below = height - inset.bottom - 12 - anchor.bottom;
  const above = anchor.top - inset.top - 12;
  const minimum = scroll ? 48 : Math.min(rowHeight * 3, height - inset.top - inset.bottom - 24);
  const available = fitOptions ? height - inset.top - inset.bottom - 24 : Math.max(above, below) - 5;
  const menuHeight = Math.min(count * rowHeight + 12, Math.max(minimum, available));
  const proposedTop = centerOnTrigger ? (anchor.bottom + anchor.top - menuHeight) / 2 - 2
    : below >= menuHeight + 5 || below >= above ? anchor.bottom + 5 : anchor.top - menuHeight - 5;
  const top = Math.max(inset.top + 8, Math.min(proposedTop, height - inset.bottom - menuHeight - 8));
  const left = Math.max(12, Math.min(width - menuWidth - 12, anchor.right - menuWidth));
  const dark = useUIStore((s) => s.isDark);
  const menu = (
    <View style={[StyleSheet.absoluteFill, { zIndex: 1000 }]} accessibilityViewIsModal>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr("关闭菜单")}
        style={StyleSheet.absoluteFill}
        onPress={onClose}
      />
      <Animated.View
        entering={glass ? ZoomIn.springify().damping(16).stiffness(240) : undefined}
        style={{
          position: 'absolute',
          top,
          left,
          width: menuWidth,
          height: menuHeight,
          borderRadius: 18,
          backgroundColor: glass ? 'transparent' : dark ? '#293445' : '#FFFFFF',
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: dark ? '#465165' : '#E2E6ED',
          shadowColor: '#15213B',
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 0.14,
          shadowRadius: 12,
          elevation: 7,
        }}
      >
        {glass && <BlurView pointerEvents="none" intensity={85} tint={dark ? 'systemMaterialDark' : 'systemMaterialLight'}
          style={[StyleSheet.absoluteFill, { borderRadius: 18, overflow: 'hidden' }]} />}
        {scroll ? <EdgeScrollView edgeColor={dark ? '#293445' : '#FFFFFF'} edgeRadius={18}
          contentContainerStyle={{ paddingVertical: 5 }}
        >
          {children(rowHeight)}
        </EdgeScrollView> : children(rowHeight)}
      </Animated.View>
    </View>
  );
  if (glass) return <FullWindowOverlay unstable_accessibilityContainerViewIsModal>{menu}</FullWindowOverlay>;
  return inline ? (
    <InlineMenu onClose={onClose}>{menu}</InlineMenu>
  ) : (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      {menu}
    </Modal>
  );
}
