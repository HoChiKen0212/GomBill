import { Tabs } from 'expo-router';
import { useInbox } from '@/features/notifications/realtime/useInbox';

export default function TabsLayout() {
  const { unreadCount } = useInbox();
  return (
    <Tabs>
      <Tabs.Screen name="index" options={{ title: 'Tổng quan' }} />
      <Tabs.Screen
        name="notifications"
        options={{ title: 'Thông báo', tabBarBadge: unreadCount > 0 ? unreadCount : undefined }}
      />
      <Tabs.Screen name="profile" options={{ title: 'Tài khoản' }} />
    </Tabs>
  );
}
