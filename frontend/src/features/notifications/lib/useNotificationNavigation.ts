import { router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';
import type { InboxDoc } from '@/data/models';
import { routeForNotification } from './route';

export function useNotificationNavigation(enabled: boolean) {
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const open = (response: Notifications.NotificationResponse | null | undefined) => {
      if (!response) return;
      const id = response.notification.request.identifier;
      if (id && handled.current === id) return;
      const raw = response.notification.request.content.data;
      if (!raw || typeof raw !== 'object') return;
      const data = raw as Partial<InboxDoc['data']>;
      if (typeof data.type !== 'string') return;
      handled.current = id || null;
      try {
        Notifications.clearLastNotificationResponse();
      } catch {
      }
      router.push(routeForNotification(data.type, data));
    };
    try {
      open(Notifications.getLastNotificationResponse());
    } catch {
    }
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [enabled]);
}
