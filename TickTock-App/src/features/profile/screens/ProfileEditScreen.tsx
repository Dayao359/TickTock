import { useTranslation } from '@/shared/i18n';
import { usernameRule, validUsername } from '@/features/auth/username';
import WorkspaceImage from '@/features/local/WorkspaceImage';
import { showDialog } from '@/shared/components/ui/AppDialog';
import { useState, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUIStore } from '@/state/ui/useUIStore';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { pickImage, pickImageFromCamera, uploadImage } from '@/shared/lib/imagePicker';
import { showToast } from '@/shared/components/ui/Toast';
import KeyboardSafeScrollView from '@/shared/components/ui/KeyboardSafeScrollView';

export default function ProfileEditScreen() {
  const tr = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const isDark = useUIStore((s) => s.isDark);
  const { user, updateProfile } = useAuthStore();

  const localId=useAuthStore(s=>s.localId);
  // Untouched fields follow the account. A remote update never becomes a local edit.
  const [nameDraft, setName] = useState<string>();
  const [avatarDraft, setAvatar] = useState<string>();
  const name = nameDraft ?? user?.name ?? '';
  const avatar = avatarDraft ?? user?.avatar ?? '';
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const handleAvatarPress = useCallback(() => {
    showDialog(tr("选择头像"), tr("请选择头像来源"), [
      { text: tr("取消"), style: 'cancel' },
      {
        text: tr("从相册选择"),
        onPress: async () => {
          setUploading(true);
          try {
            const asset = await pickImage();
            if (!asset) {
              setUploading(false);
              return;
            }
            const result = await uploadImage(asset);
            if (result.success && result.url) {
              setAvatar(result.url);
              showToast(localId?tr("头像已保存到本机"):tr("头像上传成功"), 'success');
            } else {
              showToast(result.message || tr("上传失败"), 'error');
            }
          } catch {
            showToast(tr("上传失败，请重试"), 'error');
          } finally {
            setUploading(false);
          }
        },
      },
      {
        text: tr("拍照"),
        onPress: async () => {
          setUploading(true);
          try {
            const asset = await pickImageFromCamera();
            if (!asset) {
              setUploading(false);
              return;
            }
            const result = await uploadImage(asset);
            if (result.success && result.url) {
              setAvatar(result.url);
              showToast(localId?tr("头像已保存到本机"):tr("头像上传成功"), 'success');
            } else {
              showToast(result.message || tr("上传失败"), 'error');
            }
          } catch {
            showToast(tr("上传失败，请重试"), 'error');
          } finally {
            setUploading(false);
          }
        },
      },
    ]);
  }, [tr, localId]);

  const handleSave = useCallback(async () => {
    if (name !== user?.name && !validUsername(name)) {
      showDialog(tr("提示"), tr(usernameRule));
      return;
    }
    setSaving(true);
    try {
      const result = await updateProfile({
        ...(name === user?.name ? {} : { name }),
        ...(avatar && avatar !== user?.avatar ? { avatar } : {}),
      });
      if (result.ok) {
        showToast(tr("资料已更新"), 'success');
        router.back();
      } else {
        showToast(result.message || tr("更新失败"), 'error');
      }
    } catch {
      showToast(tr("更新失败，请重试"), 'error');
    } finally {
      setSaving(false);
    }
  }, [tr, name, user?.name, user?.avatar, avatar, router, updateProfile]);

  const hasChanges = name !== (user?.name || '') || avatar !== (user?.avatar || '');

  return (
    <View
      style={{ flex: 1, paddingTop: insets.top, backgroundColor: isDark ? '#1F2937' : '#FFFFFF' }}
    >
      <View style={{ height: 48, justifyContent: 'center', alignItems: 'center' }}>
        <Text style={{ color: isDark ? '#F3F4F6' : '#1F2937', fontSize: 17, fontWeight: '600' }}>
          {tr("编辑资料")}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr("返回")}
          onPress={router.back}
          style={{ position: 'absolute', left: 4, padding: 10 }}
        >
          <Ionicons name="chevron-back" size={24} color={isDark ? '#F3F4F6' : '#374151'} />
        </Pressable>
      </View>
      <KeyboardSafeScrollView
        style={{ backgroundColor: isDark ? '#111827' : '#F9FAFB' }}
        contentContainerStyle={{ padding: 16 }}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
        extraBottomPadding={40}
      >
        {/* Avatar */}
        <View className="items-center mb-8 mt-4">
          <Pressable onPress={handleAvatarPress} disabled={uploading}>
            <View className="w-28 h-28 rounded-full bg-blue-100 items-center justify-center overflow-hidden">
              {avatar ? (
                <WorkspaceImage uri={avatar} className="w-28 h-28" resizeMode="cover" />
              ) : (
                <Text className="text-blue-600 text-4xl font-bold">
                  {user?.name?.charAt(0)?.toUpperCase() || '?'}
                </Text>
              )}
            </View>
            <View className="absolute bottom-0 right-0 bg-blue-500 w-8 h-8 rounded-full items-center justify-center border-2 border-white">
              {uploading ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Ionicons name="camera" size={16} color="#fff" />
              )}
            </View>
          </Pressable>
          <Text className="text-sm text-gray-400 mt-2">{tr("点击更换头像")}</Text>
        </View>

        {/* Form */}
        <View
          className="rounded-2xl overflow-hidden mb-4"
          style={{ backgroundColor: isDark ? '#1F2937' : '#FFFFFF' }}
        >
          <View className="px-4 py-3 border-b border-gray-100">
            <Text className="text-xs text-gray-400 mb-1">{tr("用户名")}</Text>
            <TextInput
              className="text-base"
              style={{ color: isDark ? '#F3F4F6' : '#1F2937' }}
              value={name}
              onChangeText={setName}
              placeholder={tr("请输入用户名")}
              placeholderTextColor="#9CA3AF"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Text className="text-xs mt-1" style={{ color: isDark ? '#9CA3AF' : '#6B7280' }}>{tr(usernameRule)}</Text>
          </View>
          <View className="px-4 py-3">
            <Text className="text-xs text-gray-400 mb-1">{tr("邮箱")}</Text>
            <Text className="text-base text-gray-400">{user?.email || ''}</Text>
          </View>
        </View>

        {/* Save button */}
        <Pressable
          onPress={handleSave}
          disabled={saving || !hasChanges}
          className={`py-3.5 rounded-2xl items-center mt-2 ${
            hasChanges && !saving ? 'bg-blue-500' : 'bg-gray-300'
          }`}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text className="text-white font-medium text-base">{tr("保存修改")}</Text>
          )}
        </Pressable>
      </KeyboardSafeScrollView>
    </View>
  );
}
