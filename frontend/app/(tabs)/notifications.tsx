import { router } from 'expo-router';
import { Text, View, FlatList, ScrollView } from 'react-native';
import { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useInbox } from '@/features/notifications/realtime/useInbox';
import { useMarkNotificationsRead, useNotificationPages } from '@/features/notifications/api/useNotificationCommands';
import { RequestError } from '@/shared/ui/RequestError';
import { SavingButton } from '@/shared/ui/SavingButton';
import { useIsOnline } from '@/shared/ui/OfflineBanner';
import { routeForNotification } from '@/features/notifications/lib/route';
import { useDemo } from '@/features/auth/AuthProvider';
import { MenuButton } from '@/features/navigation/Sidebar';
import { formatDateTime } from '@/shared/lib/date';
import { Glyph } from '@/shared/ui/Glyph';
import { LoadingState, ErrorState, EmptyState } from '@/shared/ui/States';
import { ui } from '@/shared/ui/Kit';
import { Tap, Reveal } from '@/shared/ui/Motion';
import { colors as c } from '@/shared/ui/theme';
const filters = ['Tất cả', 'Khoản chi', 'Công nợ', 'Thành viên'];
function category(type: string) {
  return type.startsWith('EXPENSE') ? 1 : type === 'MEMBER_ADDED' ? 3 : 2;
}
export default function Inbox() {
  const inbox = useInbox(),
    demo = useDemo(),
    [choice, select] = useState(0);
  const online = useIsOnline();
  const fallback = useNotificationPages(!!inbox.error);
  const mark = useMarkNotificationsRead();
  const items = inbox.error ? fallback.data?.pages.flatMap((page) => page.items) : inbox.data;
  const rows = items?.filter((n) => choice === 0 || choice === category(n.type));
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.background }}>
      <Reveal from="top" style={[ui.line, { paddingHorizontal: 20, paddingTop: 16, marginBottom: 17 }]}>
        <MenuButton />
        <Text numberOfLines={1} adjustsFontSizeToFit style={[ui.heading, { flex: 1 }]}>
          Thông báo
        </Text>
        {demo ? (
          <View style={ui.pill}>
            <Text style={ui.link}>Demo</Text>
          </View>
        ) : (
          <Tap
            accessibilityLabel="Cài đặt thông báo"
            style={ui.logo}
            onPress={() => router.push('/settings/notifications')}
          >
            <Glyph name="bell" />
          </Tap>
        )}
      </Reveal>
      <View>
        <ScrollView
          horizontal
          contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}
          showsHorizontalScrollIndicator={false}
        >
          {filters.map((label, i) => (
            <Tap
              accessibilityState={{ selected: choice === i }}
              key={label}
              onPress={() => select(i)}
              style={[
                ui.pill,
                { paddingVertical: 12, paddingHorizontal: 16, backgroundColor: choice === i ? c.text : c.surface },
              ]}
            >
              <Text style={[ui.label, { color: choice === i ? 'white' : c.textMuted }]}>{label}</Text>
            </Tap>
          ))}
        </ScrollView>
      </View>
      {!demo && items?.some((n) => !n.read) && (
        <Tap
          style={{ alignSelf: 'flex-end', paddingHorizontal: 20, paddingTop: 14 }}
          disabled={mark.isPending || !online}
          onPress={() => mark.mutate({ all: true })}
        >
          <Text style={ui.link}>{mark.isPending ? 'Đang cập nhật…' : 'Đánh dấu tất cả đã đọc'}</Text>
        </Tap>
      )}
      <FlatList<NonNullable<typeof rows>[number]>
        data={rows}
        ListHeaderComponent={<RequestError error={mark.error} fallback="Không thể đánh dấu đã đọc." />}
        ListFooterComponent={inbox.error && fallback.hasNextPage ? (
          <SavingButton title="Tải thêm thông báo" saving={fallback.isFetchingNextPage}
            variant="secondary" onPress={() => void fallback.fetchNextPage()} />
        ) : undefined}
        keyExtractor={(n) => n.id}
        contentContainerStyle={{ padding: 18, gap: 12 }}
        ListEmptyComponent={
          inbox.loading || (inbox.error && fallback.isLoading) ? (
            <LoadingState />
          ) : inbox.error && fallback.isError ? (
            <ErrorState message="Không tải được thông báo." />
          ) : (
            <EmptyState message={choice ? 'Chưa có thông báo trong mục này.' : 'Chưa có thông báo mới.'} />
          )
        }
        renderItem={({ item: n, index }) => {
          const kind = category(n.type);
          return (
            <Reveal from="right" delay={Math.min(index, 5) * 55}>
              <Tap
                style={[
                  ui.card,
                  ui.line,
                  { alignItems: 'flex-start', paddingHorizontal: 14 },
                  !n.read && { borderColor: '#AC99FF', borderWidth: 1.3 },
                ]}
                disabled={!n.data.groupId && (!!demo || n.read || !online)}
                onPress={() => {
                  if (!demo && !n.read && online) mark.mutate({ ids: [n.id] });
                  if (n.data.groupId) router.push(routeForNotification(n.type, n.data));
                }}
              >
                <View style={[ui.logo, { backgroundColor: kind === 1 ? c.peach : kind === 2 ? c.lime : c.sky }]}>
                  <Glyph name={kind === 1 ? 'receipt' : kind === 2 ? 'wallet' : 'users'} />
                </View>
                <View style={{ flex: 1, gap: 5 }}>
                  <View style={ui.line}>
                    <Text style={[ui.bold, { flex: 1 }]}>{n.title}</Text>
                    {!n.read && (
                      <View style={{ width: 9, height: 9, backgroundColor: c.primary, borderRadius: 5 }} />
                    )}
                  </View>
                  <Text style={ui.note}>{n.body}</Text>
                  <Text style={{ fontSize: 12, color: c.textMuted, marginTop: 3 }}>
                    {formatDateTime(n.createdAt)}
                  </Text>
                </View>
              </Tap>
            </Reveal>
          );
        }}
      />
    </SafeAreaView>
  );
}
