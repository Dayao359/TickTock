import { requireNativeView, requireOptionalNativeModule } from 'expo';
import { Platform, type NativeSyntheticEvent, type ViewProps } from 'react-native';

export const supportsListBackGesture = Platform.OS === 'android' &&
  requireOptionalNativeModule<{ supportsListBackGesture?: boolean }>('GlassMenuAndroid')?.supportsListBackGesture === true;

type NativeProps = ViewProps & {
  listActive: boolean;
  onBackProgress: (event: NativeSyntheticEvent<{ progress: number }>) => void;
  onBackCancel: () => void;
  onBackCommit: () => void;
};

const NativeGesture = supportsListBackGesture
  ? requireNativeView<NativeProps>('GlassMenuAndroid', 'ListBackGestureView')
  : null;

type Props = {
  enabled: boolean;
  onProgress: (progress: number) => void;
  onCancel: () => void;
  onCommit: () => void;
};

export function ListBackGesture({ enabled, onProgress, onCancel, onCommit }: Props) {
  if (!NativeGesture) return null;
  return (
    <NativeGesture
      listActive={enabled}
      onBackProgress={(event) => onProgress(event.nativeEvent.progress)}
      onBackCancel={onCancel}
      onBackCommit={onCommit}
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', width: 0, height: 0 }}
    />
  );
}
