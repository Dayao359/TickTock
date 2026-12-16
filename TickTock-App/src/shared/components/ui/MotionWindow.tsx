import { requireNativeView, requireOptionalNativeModule } from 'expo';
import { Modal as NativeModal, Platform, type ModalProps, type ViewProps } from 'react-native';

const supportsHint = Platform.OS === 'android' &&
  requireOptionalNativeModule<{ supportsWindowRefreshRate?: boolean }>('GlassMenuAndroid')?.supportsWindowRefreshRate;
const Hint = supportsHint ? requireNativeView<ViewProps>('GlassMenuAndroid', 'WindowRefreshRateView') : null;

export function WindowRefreshRateHint() {
  return Hint && <Hint pointerEvents="none" importantForAccessibility="no-hide-descendants"
    style={{ position: 'absolute', width: 0, height: 0 }} />;
}

export function MotionModal({ children, ...props }: ModalProps) {
  return <NativeModal hardwareAccelerated {...props}>
    {children}
    <WindowRefreshRateHint />
  </NativeModal>;
}
