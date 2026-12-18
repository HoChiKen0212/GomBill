import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { MotionProvider } from '@/shared/ui/Motion';
import { colors } from '@/shared/ui/theme';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider';
import { useRegisterDevice } from '@/features/notifications/api/useRegisterDevice';
import { routeForNotification } from '@/features/notifications/lib/route';
import type { InboxDoc } from '@/data/models';
import { ApiError } from '@/shared/lib/errors';
import { OfflineBanner } from '@/shared/ui/OfflineBanner';
import { LoadingState } from '@/shared/ui/States';

/**
 * Layout gốc: Providers (Query, Auth) → OfflineBanner → Stack có auth gate.
 * Ghi chú kiến trúc: server state (REST) ở TanStack Query, dữ liệu realtime ở listener Firestore
 * (src/data/realtime.ts) — không chép dữ liệu realtime vào Query cache.
 */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Không thử lại lỗi nghiệp vụ (4xx); chỉ thử lại lỗi mạng/5xx
      retry: (count, error) =>
        count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    },
    mutations: { retry: false },
  },
});

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: true,
  }),
});

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <MotionProvider>
        <AuthProvider>
          <StatusBar style="dark" />
          <OfflineBanner />
          <RootStack />
        </AuthProvider>
      </MotionProvider>
    </QueryClientProvider>
  );
}

function RootStack() {
  const { state } = useAuth();
  const signedIn = state.status === 'signed-in';
  const demo = state.status === 'demo';
  useRegisterDevice(signedIn && state.bootstrapped);
  useNotificationNavigation(signedIn);

  if (state.status === 'loading') return <LoadingState />;

  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: '700' },
        contentStyle: { backgroundColor: colors.background },
        headerStyle: { backgroundColor: colors.background },
        headerBackTitle: 'Quay lại',
      }}
    >
      <Stack.Protected guard={!signedIn && !demo}>
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      </Stack.Protected>

      <Stack.Protected guard={signedIn || demo}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="groups/[groupId]/index" options={{ headerShown: false }} />
        <Stack.Screen name="groups/[groupId]/expenses/[expenseId]/index" options={{ title: 'Khoản chi' }} />
        <Stack.Screen name="groups/[groupId]/members/[memberId]" options={{ title: 'Thành viên' }} />
      </Stack.Protected>

      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(onboarding)/bank-setup" options={{ title: 'Ngân hàng nhận tiền' }} />
        <Stack.Screen name="groups/new" options={{ title: 'Tạo nhóm' }} />
        <Stack.Screen name="groups/[groupId]/expenses/new" options={{ title: 'Thêm khoản chi' }} />
        <Stack.Screen name="groups/[groupId]/expenses/[expenseId]/edit" options={{ title: 'Sửa khoản chi' }} />
        <Stack.Screen
          name="groups/[groupId]/settle/[toMemberId]"
          options={{ title: 'Thanh toán', presentation: 'modal' }}
        />
        <Stack.Screen name="groups/[groupId]/record-payment" options={{ title: 'Ghi nhận tiền mặt' }} />
        <Stack.Screen
          name="groups/[groupId]/settlements/[settlementId]"
          options={{ title: 'Chi tiết tất toán' }}
        />
        <Stack.Screen name="groups/[groupId]/invite" options={{ title: 'Mời thành viên' }} />
        <Stack.Screen name="groups/[groupId]/guests/new" options={{ title: 'Thêm khách' }} />
        <Stack.Screen name="scan" options={{ title: 'Quét mã' }} />
        <Stack.Screen name="settings/bank" options={{ title: 'Ngân hàng nhận tiền' }} />
        <Stack.Screen name="settings/profile" options={{ title: 'Chỉnh sửa hồ sơ' }} />
        <Stack.Screen name="settings/notifications" options={{ title: 'Cài đặt thông báo' }} />
      </Stack.Protected>

      {/* Link mời / nhận hồ sơ mở được cả khi chưa đăng nhập: màn tự lưu link rồi chuyển sang đăng nhập */}
      <Stack.Protected guard={!demo}>
        <Stack.Screen name="join/[code]" options={{ title: 'Tham gia nhóm' }} />
        <Stack.Screen name="claim/[token]" options={{ title: 'Nhận hồ sơ' }} />
      </Stack.Protected>
    </Stack>
  );
}

/** Bấm push → mở đúng màn (docs/04 mục 3) */
function useNotificationNavigation(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as InboxDoc['data'] & { type?: InboxDoc['type'] };
      if (data.type) router.push(routeForNotification(data.type, data));
    });
    return () => sub.remove();
  }, [enabled]);
}
