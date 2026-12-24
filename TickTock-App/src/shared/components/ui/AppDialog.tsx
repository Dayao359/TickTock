import { t as tr } from '@/shared/i18n';
import { create } from 'zustand';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MotionModal as Modal } from './MotionWindow';
import { useUIStore } from '@/state/ui/useUIStore';

type Button = { text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void };
type Dialog = { title: string; message?: string; buttons: Button[] };
const useDialogs = create<{ queue: Dialog[] }>(() => ({ queue: [] }));
export const hasAppDialog = () => useDialogs.getState().queue.length > 0;

export function showDialog(title: string, message?: string, buttons: Button[] = [{ text: tr("确定") }]) {
  useDialogs.setState(({ queue }) => ({ queue: [...queue, { title, message, buttons }] }));
}

export function AppDialog() {
  const dialog = useDialogs(s => s.queue[0]);
  const dark = useUIStore(s => s.isDark);
  if (!dialog) return null;
  const line = dark ? '#374151' : '#EEF0F3';
  const muted = dark ? '#B4BFCD' : '#626B79';
  const close = (button?: Button) => {
    if (useDialogs.getState().queue[0] !== dialog) return;
    useDialogs.setState(({ queue }) => ({ queue: queue.slice(1) }));
    button?.onPress?.();
  };
  const cancel = () => close(dialog.buttons.find(b => b.style === 'cancel'));
  const stacked = dialog.buttons.length > 2;
  return (
    <Modal transparent visible animationType="fade" statusBarTranslucent onRequestClose={cancel}>
      <View style={styles.overlay} accessibilityViewIsModal>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={cancel} />
        <View style={[styles.panel, { backgroundColor: dark ? '#1F2937' : '#FFF' }]}>
          <View style={styles.copy}>
            <Text accessibilityRole="header" style={[styles.title, { color: dark ? '#F3F4F6' : '#1F2937' }]}>{dialog.title}</Text>
            {!!dialog.message && <Text style={[styles.message, { color: muted }]}>{dialog.message}</Text>}
          </View>
          <View style={{ flexDirection: stacked ? 'column' : 'row', borderTopColor: line, borderTopWidth: StyleSheet.hairlineWidth }}>
            {dialog.buttons.map((button, index) => (
              <Pressable key={button.text} accessibilityRole="button" onPress={() => close(button)}
                android_ripple={{ color: dark ? '#374151' : '#EFF2F6' }}
                style={[styles.button, { flex: stacked ? undefined : 1,
                  borderColor: line, borderLeftWidth: index && !stacked ? StyleSheet.hairlineWidth : 0,
                  borderTopWidth: index && stacked ? StyleSheet.hairlineWidth : 0 }]}>
                <Text style={{ textAlign: 'center', fontSize: 16, fontWeight: button.style === 'cancel' ? '400' : '600',
                  color: button.style === 'destructive' ? (dark ? '#FF8585' : '#C82E3D') : button.style === 'cancel' ? muted : (dark ? '#85AEFF' : '#295DC2') }}>{button.text}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.40)' },
  panel: { width: '80%', maxWidth: 400, borderRadius: 24, overflow: 'hidden', elevation: 16 },
  copy: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 20 },
  title: { fontSize: 18, fontWeight: '700' },
  message: { fontSize: 14, lineHeight: 21, marginTop: 8 },
  button: { justifyContent: 'center', minHeight: 52, paddingHorizontal: 10, paddingVertical: 12 },
});
