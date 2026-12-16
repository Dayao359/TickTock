import { t as tr } from '@/shared/i18n';
import { showDialog } from '@/shared/components/ui/AppDialog';
import * as ImagePicker from 'expo-image-picker';
import { isAxiosError } from 'axios';
import { Platform } from 'react-native';

import { workspaceGeneration, localProfileId } from '@/features/local/context';
import { apiClient } from '@/shared/api/client';
import type { ApiResponse } from '@/shared/api/types';

export interface UploadResult {
  success: boolean;
  url?: string;
  message?: string;
}

export async function pickImage(
  options?: Partial<ImagePicker.ImagePickerOptions>,
): Promise<ImagePicker.ImagePickerAsset | null> {
  const generation = workspaceGeneration;
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    quality: 0.8,
    ...options,
    ...(Platform.OS === 'ios' ? { allowsEditing: false } : {}),
  });

  if (generation !== workspaceGeneration || result.canceled || !result.assets?.length) return null;
  return result.assets[0];
}

export async function pickImageFromCamera(): Promise<ImagePicker.ImagePickerAsset | null> {
  const generation = workspaceGeneration;
  const { status } = await ImagePicker.requestCameraPermissionsAsync();
  if (status !== 'granted') {
    showDialog(tr("权限不足"), tr("需要相机权限才能拍照"));
    return null;
  }

  const result = await ImagePicker.launchCameraAsync({
    allowsEditing: true,
    quality: 0.8,
  });

  if (generation !== workspaceGeneration || result.canceled || !result.assets?.length) return null;
  return result.assets[0];
}

export async function uploadImage(
  asset: ImagePicker.ImagePickerAsset,
  endpoint = '/upload/image',
): Promise<UploadResult> {
  try {
    const epoch = workspaceGeneration;
    if (localProfileId) {
      const { copyPhoto } = await import('@/features/local/media');
      return { success: true, url: await copyPhoto(asset.uri) };
    }
    if (Platform.OS !== 'web' && endpoint === '/upload/image') {
      const { pickedPhoto } = await import('@/features/local/media');
      const { getAuthUser } = await import('@/shared/lib/storage');
      const user = await getAuthUser();
      if (!user?.id) throw Error(tr("请重新登录后添加图片"));
      const pic = await pickedPhoto(asset.uri);
      if (epoch !== workspaceGeneration) throw Error(tr("工作区已切换"));
      await apiClient.put('/local-sync/images/' + pic.id.slice(9), {
        account: user.email,
        accountId: user.id,
        mime: pic.mime,
        base64: pic.base64,
      });
      return { success: true, url: pic.id };
    }
    const uri = asset.uri;
    const filename = uri.split('/').pop() || 'photo.jpg';
    const match = /\.(\w+)$/.exec(filename);
    const type = match ? `image/${match[1]}` : 'image/jpeg';

    const formData = new FormData();
    const file = {
      uri,
      name: filename,
      type,
    } as unknown as Blob;
    formData.append('file', file);

    const response = await apiClient.post<ApiResponse<{ url: string }> & { message?: string }>(
      endpoint,
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
      },
    );

    if (response.success && response.data?.url) {
      return { success: true, url: response.data.url };
    }
    return { success: false, message: response.message || tr("上传失败") };
  } catch (error) {
    console.error('[Upload] Failed:', error);
    const data = isAxiosError(error)
      ? (error.response?.data as { error?: { message?: string } } | undefined)
      : undefined;
    return {
      success: false,
      message:
        data?.error?.message || (error instanceof Error ? error.message : tr("图片保存失败，请重试")),
    };
  }
}

export async function pickAndUpload(endpoint = '/upload/image'): Promise<UploadResult> {
  const asset = await pickImage();
  if (!asset) return { success: false, message: tr("未选择图片") };
  return uploadImage(asset, endpoint);
}
