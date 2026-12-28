import { t as tr } from '@/shared/i18n';
import { create } from 'zustand';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import EdgeScrollView from './EdgeScrollView';
import { ActionButton, ActionRow } from './ActionRow';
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
  const muted = dark ? '#B4BFCD' : '#626B79';
  const close = (button?: Button) => {
    if (useDialogs.getState().queue[0] !== dialog) return;
    useDialogs.setState(({ queue }) => ({ queue: queue.slice(1) }));
    button?.onPress?.();
  };
  const cancel = () => close(dialog.buttons.find(b => b.style === 'cancel'));
  const action = (button: Button) => ({ label: button.text, onPress: () => close(button) });
  const [first, second] = dialog.buttons;
  const swap = second?.style === 'cancel' || first?.style === 'destructive';
  const primary = swap ? first : second;
  const secondary = swap ? second : first;
  return (
    <Modal transparent visible animationType="fade" statusBarTranslucent onRequestClose={cancel}>
      <View style={styles.overlay} accessibilityViewIsModal>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={cancel} />
        <View style={[styles.panel, { backgroundColor: dark ? '#1F2937' : '#FFF' }]}>
          <EdgeScrollView edgeColor={dark ? '#1F2937' : '#FFF'} edgeRadius={styles.panel.borderRadius}
            keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <View>
              <Text accessibilityRole="header" style={[styles.title, { color: dark ? '#F3F4F6' : '#1F2937' }]}>{dialog.title}</Text>
              {!!dialog.message && <Text style={[styles.message, { color: muted }]}>{dialog.message}</Text>}
            </View>
            {dialog.buttons.length === 2 ? (
              <ActionRow dark={dark} secondary={action(secondary)} primary={action(primary)}
                danger={primary.style === 'destructive'} />
            ) : dialog.buttons.map((button, index) => (
              <ActionButton key={index} action={action(button)} dark={dark}
                neutral={button.style === 'cancel'} danger={button.style === 'destructive'} />
            ))}
          </EdgeScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.40)' },
  panel: { width: '80%', maxWidth: 400, maxHeight: '90%', borderRadius: 24, overflow: 'hidden', elevation: 16 },
  content: { padding: 20, gap: 12 },
  title: { fontSize: 18, fontWeight: '700' },
  message: { fontSize: 14, lineHeight: 21, marginTop: 8 },
});
