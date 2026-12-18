import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/data/api';
import type { components } from '@/data/schema';
import { useCursorPages } from '@/data/useCursorPages';
import { useDemo, useUid } from '@/features/auth/AuthProvider';

type Schemas = components['schemas'];
const preferences = '/v1/me/notification-preferences';

export function useNotificationPreferences() {
  const uid = useUid();
  const demo = useDemo();
  return useQuery({
    queryKey: ['notificationPreferences', uid],
    enabled: !demo,
    queryFn: ({ signal }) => unwrap(api.GET(preferences, { signal })),
  });
}

export function useUpdateNotificationPreferences() {
  const client = useQueryClient();
  const uid = useUid();
  return useMutation({
    mutationFn: (body: Schemas['NotificationPreferencesInput']) => unwrap(api.PUT(preferences, { body })),
    onSuccess: async (data) => {
      await client.cancelQueries({ queryKey: ['notificationPreferences', uid] });
      client.setQueryData(['notificationPreferences', uid], data);
    },
  });
}

export function useNotificationPages(enabled = true) {
  const uid = useUid();
  const demo = useDemo();
  return useCursorPages(['notifications', uid], enabled && !demo, (query, signal) =>
    unwrap(api.GET('/v1/notifications', { params: { query }, signal })),
  );
}

export function useMarkNotificationsRead() {
  const uid = useUid();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: Schemas['MarkReadRequest']) => unwrap(api.POST('/v1/notifications:mark-read', { body })),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['notifications', uid] });
    },
  });
}
