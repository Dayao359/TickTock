import { useEffect, useState } from 'react';
import { Image, Text, View, type ImageProps } from 'react-native';
import { fromByteArray } from 'base64-js';
import { apiClient } from '@/shared/api/client';
import { localProfileId, workspaceGeneration } from './context';
import { imageFile, imageType } from './media';
import { imageId } from './model';
export default function WorkspaceImage({
  uri,
  ...props
}: Omit<ImageProps, 'source'> & { uri: string }) {
  const [photo, setPhoto] = useState<{ id: string; uri: string; epoch: number }>();
  const local = localProfileId,
    managed = imageId.safeParse(uri).success;
  useEffect(() => {
    let active = true;
    const epoch = workspaceGeneration;
    if (managed && !local) {
      // The native Image loader follows redirects and has a shared credential cache.
      void apiClient.get<ArrayBuffer>('/local-sync/images/' + uri.slice(9), { responseType: 'arraybuffer' })
        .then(bytes => {
          if (!active || epoch !== workspaceGeneration) return;
          const base64 = fromByteArray(new Uint8Array(bytes));
          setPhoto({ id: uri, uri: 'data:' + imageType(base64) + ';base64,' + base64, epoch });
        }).catch(() => { if (active) setPhoto(undefined); });
    }
    return () => {
      active = false;
    };
  }, [uri, local, managed]);
  if (uri.startsWith('tt-avatar:')) {
    const [, a, b] = uri.split(':');
    return (
      <View
        style={[
          props.style,
          {
            width: '100%',
            height: '100%',
            backgroundColor: ['#dbeafe', '#dcfce7', '#fce7f3', '#ede9fe', '#ffedd5', '#cffafe'][
              Number(a)
            ],
            alignItems: 'center',
            justifyContent: 'center',
          },
        ]}
      >
        <Text style={{ fontSize: 30 }}>{['🌱', '🌙', '🌻', '🍁', '🐳', '🐦'][Number(b)]}</Text>
      </View>
    );
  }
  if (managed && !local && (photo?.id !== uri || photo.epoch !== workspaceGeneration)) return null;
  const source = managed
    ? local
      ? { uri: imageFile(uri).uri }
      : { uri: photo?.uri }
    : { uri };
  return <Image {...props} source={source} />;
}
