import { useState, type ReactNode } from 'react';
import { Image } from 'react-native';
import { useAvatarUrl } from '../api/useProfileCommands';
import { imageMessages } from '@/i18n/vi';

export function Avatar({ path, size, children }: {
  path?: string | null;
  size: number;
  children: ReactNode;
}) {
  const avatar = useAvatarUrl(path);
  const uri = avatar.data?.downloadUrl;
  const [failed, setFailed] = useState<string>();
  if (!path || !uri || failed === uri) return children;
  return (
    <Image
      key={uri}
      source={{ uri }}
      accessibilityLabel={imageMessages.avatar}
      style={{ width: size, height: size, borderRadius: size / 2 }}
      onError={() => {
        setFailed(uri);
        if (Date.parse(avatar.data!.expiresAt) <= Date.now()) void avatar.refetch();
      }}
    />
  );
}
