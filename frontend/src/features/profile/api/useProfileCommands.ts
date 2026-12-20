import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/data/api';
import type { components } from '@/data/schema';
import { useAuth, useDemo, useUid } from '@/features/auth/AuthProvider';
import { putImage, type UploadImage } from '@/shared/lib/imageUpload';

export function useProfile() {
  const uid = useUid();
  const demo = useDemo();
  return useQuery({
    queryKey: ['profile', uid],
    enabled: !demo,
    queryFn: ({ signal }) => unwrap(api.GET('/v1/me', { signal })),
  });
}

export function useUpdateProfile() {
  const client = useQueryClient();
  const uid = useUid();
  return useMutation({
    mutationFn: (body: components['schemas']['UpdateMeRequest']) => unwrap(api.PATCH('/v1/me', { body })),
    onSuccess: (me) => {
      client.setQueryData(['profile', uid], me);
    },
  });
}

export function useAvatarUrl(avatarPath?: string | null) {
  const uid = useUid();
  const demo = useDemo();
  return useQuery({
    queryKey: ['avatar', uid, avatarPath],
    enabled: !!uid && !!avatarPath && !demo,
    staleTime: 8 * 60_000,
    gcTime: 0,
    queryFn: ({ signal }) => unwrap(api.GET('/v1/me/avatar:download-url', { signal })),
  });
}

export function useUploadAvatar() {
  return useMutation({
    mutationFn: async ({ uri, contentType, sizeBytes }: UploadImage) => {
      const { uploadUrl, avatarPath } = await unwrap(
        api.POST('/v1/me/avatar:upload-url', { body: { contentType, sizeBytes } }),
      );
      await putImage(uploadUrl, uri, contentType);
      return avatarPath;
    },
  });
}

export function useDeleteAccount() {
  const { signOut } = useAuth();
  return useMutation({
    mutationFn: () => unwrap(api.DELETE('/v1/me')),
    onSuccess: () => signOut(),
  });
}
