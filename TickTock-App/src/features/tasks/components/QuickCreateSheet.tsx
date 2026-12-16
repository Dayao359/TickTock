import { useTranslation } from '@/shared/i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, Pressable, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import BottomSheet from '@/shared/components/ui/BottomSheet';
import { useUIStore } from '@/state/ui/useUIStore';

interface Props {
  kind: 'list' | 'task' | 'profile';
  initialName?: string;
  isOpen: boolean;
  onClose: () => void;
  onCreate: (name: string) => Promise<boolean>;
  aboveTabBar?: boolean;
}

export default function QuickCreateSheet({
  kind,
  isOpen,
  onClose,
  onCreate,
  aboveTabBar,
  initialName,
}: Props) {
  const tr = useTranslation();
  const isDark = useUIStore((s) => s.isDark);
  const [draft, setDraft] = useState(initialName ?? '');
  const verb = initialName === undefined ? tr("新建") : tr("重命名");
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const name = { list: tr("清单"), task: tr("任务"), profile: tr("本地用户") }[kind];

  const close = useCallback(() => {
    if (!submitting.current) {
      Keyboard.dismiss();
      setFailed(false);
      onClose();
    }
    return true;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', close);
    return () => subscription.remove();
  }, [isOpen, close]);

  async function submit() {
    const title = draft.trim();
    if (!title || submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setFailed(false);
    try {
      if (!(await onCreate(title))) {
        setFailed(true);
        return;
      }
      Keyboard.dismiss();
      onClose();
      setDraft('');
    } catch {
      setFailed(true);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <BottomSheet isOpen={isOpen} onClose={close} aboveTabBar={aboveTabBar}>
      <Text className="text-base font-bold mb-3" style={{ color: isDark ? '#F3F4F6' : '#1F2937' }}>
        {tr("{0}{1}", verb, name)}
      </Text>
      <View className="flex-row items-center gap-2">
        <TextInput
          selectTextOnFocus={initialName !== undefined}
          autoFocus
          editable={!saving}
          className="flex-1 rounded-xl px-4 py-3 text-sm"
          style={{
            backgroundColor: isDark ? '#374151' : '#F3F4F6',
            color: isDark ? '#F3F4F6' : '#1F2937',
          }}
          maxLength={kind === 'profile' ? 100 : undefined}
          placeholder={kind === 'task' ? tr("输入任务标题…") : tr("输入{0}名称…", name)}
          placeholderTextColor="#9CA3AF"
          value={draft}
          onChangeText={setDraft}
          returnKeyType="done"
          submitBehavior="submit"
          onSubmitEditing={submit}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr("确认{0}{1}", verb, name)}
          disabled={saving || !draft.trim()}
          onPress={submit}
          className="bg-blue-500 rounded-xl px-4 py-3 active:bg-blue-600"
        >
          <Ionicons name="arrow-up" size={20} color="#fff" />
        </Pressable>
      </View>
      {failed && (
        <Text accessibilityLiveRegion="polite" className="mt-2 text-sm text-red-500">
          {tr("保存失败，请重试")}
        </Text>
      )}
    </BottomSheet>
  );
}
