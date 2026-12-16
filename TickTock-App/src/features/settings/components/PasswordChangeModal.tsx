import { useTranslation } from '@/shared/i18n';
import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { showToast } from '@/shared/components/ui/Toast';
import BottomSheet from '@/shared/components/ui/BottomSheet';
import { apiClient } from '@/shared/api/client';
import { setSavedCredentials } from '@/shared/lib/storage';
import { useAuthStore } from '@/state/auth/useAuthStore';

interface PasswordChangeModalProps {
  visible: boolean;
  isDark: boolean;
  onClose: () => void;
}

export default function PasswordChangeModal({
  visible,
  isDark,
  onClose,
}: PasswordChangeModalProps) {
  const tr = useTranslation();
  const [saving, setSaving] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    if (visible) {
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
    }
  }, [visible]);

  const handleSubmit = async () => {
    if (saving) return;
    if (!oldPassword.trim() || !newPassword.trim()) {
      showToast(tr("请填写完整信息"), 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast(tr("两次密码不一致"), 'error');
      return;
    }
    if (newPassword.length < 6) {
      showToast(tr("密码至少6位"), 'error');
      return;
    }
    setSaving(true);
    try {
      await apiClient.post('/auth/reset-password', { oldPassword, newPassword });
    } catch {
      setSaving(false);
      return;
    }
    await setSavedCredentials('', '', false).catch(() => undefined);
    onClose();
    showToast(tr("密码已修改，请重新登录"), 'success');
    await useAuthStore
      .getState()
      .logout()
      .finally(() => setSaving(false));
  };

  const inputStyle = {
    backgroundColor: isDark ? '#374151' : '#F3F4F6',
    color: isDark ? '#F3F4F6' : '#1F2937',
  };

  return (
    <BottomSheet isOpen={visible} onClose={onClose}>
      <View className="pt-2 pb-2">
        <Text className="text-xl font-bold" style={{ color: isDark ? '#F3F4F6' : '#1F2937' }}>
          {tr("修改密码")}
        </Text>
        <Text className="text-sm mt-1" style={{ color: isDark ? '#6B7280' : '#9CA3AF' }}>
          {tr("请输入当前密码和新密码")}
        </Text>
      </View>
      <View className="py-4 gap-3">
        <TextInput
          className="rounded-xl px-4 py-3 text-sm"
          style={inputStyle}
          placeholder={tr("当前密码")}
          placeholderTextColor="#9CA3AF"
          secureTextEntry
          value={oldPassword}
          onChangeText={setOldPassword}
        />
        <TextInput
          className="rounded-xl px-4 py-3 text-sm"
          style={inputStyle}
          placeholder={tr("新密码")}
          placeholderTextColor="#9CA3AF"
          secureTextEntry
          value={newPassword}
          onChangeText={setNewPassword}
        />
        <TextInput
          className="rounded-xl px-4 py-3 text-sm"
          style={inputStyle}
          placeholder={tr("确认新密码")}
          placeholderTextColor="#9CA3AF"
          secureTextEntry
          value={confirmPassword}
          onChangeText={setConfirmPassword}
        />
      </View>
      <View
        className="flex-row"
        style={{ borderTopWidth: 1, borderTopColor: isDark ? '#374151' : '#F3F4F6' }}
      >
        <Pressable onPress={onClose} className="flex-1 py-4 items-center">
          <Text className="text-base" style={{ color: isDark ? '#9CA3AF' : '#6B7280' }}>
            {tr("取消")}
          </Text>
        </Pressable>
        <View style={{ width: 1, backgroundColor: isDark ? '#374151' : '#F3F4F6' }} />
        <Pressable disabled={saving} onPress={handleSubmit} className="flex-1 py-4 items-center">
          <Text className="text-base text-blue-600 font-semibold">
            {saving ? tr("提交中…") : tr("确认")}
          </Text>
        </Pressable>
      </View>
    </BottomSheet>
  );
}
