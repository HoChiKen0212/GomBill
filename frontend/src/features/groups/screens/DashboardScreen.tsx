import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Text, View, FlatList, StyleSheet, TextInput, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMyGroups } from '../realtime/useMyGroups';
import { useDemo } from '@/features/auth/AuthProvider';
import { consumePendingLink } from '@/features/auth/pendingLink';
import { useSummary } from '@/features/balances/api/useBalanceCommands';
import { useMe } from '@/features/profile/realtime/useMe';
import { Avatar } from '@/features/profile/components/Avatar';
import { formatVnd } from '@/shared/lib/money';
import { Brand, ui, Row } from '@/shared/ui/Kit';
import { MenuButton } from '@/features/navigation/Sidebar';
import { Glyph } from '@/shared/ui/Glyph';
import { GroupArt, Mascot, Wash } from '@/shared/ui/Artwork';
import { Reveal, Tap } from '@/shared/ui/Motion';
import { colors as c, shadow } from '@/shared/ui/theme';
import { LoadingState, ErrorState } from '@/shared/ui/States';

const simplify = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
type Filter = 'all' | 'owing' | 'receiving' | 'archive';

export function DashboardScreen() {
  const demo = useDemo(),
    groups = useMyGroups(),
    summary = useSummary(),
    me = useMe();
  const [filter, setFilter] = useState<Filter>('all'),
    [hidden, hide] = useState(false),
    [search, find] = useState<string | null>(null);
  const { width } = useWindowDimensions();
  const small = width < 370;
  const { refetch } = summary;
  useFocusEffect(useCallback(() => {
    if (!demo) void refetch({ cancelRefetch: false });
  }, [demo, refetch]));
  useEffect(() => {
    if (!demo) void consumePendingLink().then((href) => href && router.push(href));
  }, [demo]);
  const data = summary.data;
  const amounts = new Map(data?.groups.map((x) => [x.groupId, x]));
  const list = groups.data?.filter((g) => {
    if ((g.status === 'ARCHIVED') !== (filter === 'archive')) return false;
    if (filter === 'owing' || filter === 'receiving') {
      if (!(amounts.get(g.id)?.[filter] ?? 0)) return false;
    }
    return !search || simplify(g.name).includes(simplify(search.trim()));
  });
  const money = (value: number | undefined) => (hidden ? '••••••' : value === undefined ? '—' : formatVnd(value));
  const reset = () => {
    setFilter('all');
    find(null);
  };
  const title = { all: 'Nhóm của tôi', owing: 'Nhóm cần trả', receiving: 'Nhóm sắp nhận', archive: 'Đã lưu trữ' }[
    filter
  ];
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.background }}>
      <FlatList
        data={list}
        refreshing={summary.isRefetching}
        onRefresh={demo ? undefined : () => void refetch()}
        keyExtractor={(g) => g.id}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{
          paddingHorizontal: small ? 14 : 19,
          paddingTop: 10,
          paddingBottom: 24,
          gap: 11,
          width: '100%',
          maxWidth: 640,
          alignSelf: 'center',
        }}
        ListHeaderComponent={
          <View style={{ gap: 17 }}>
            <Reveal from="top" style={[ui.line, { justifyContent: 'space-between' }]}>
              <View style={ui.line}>
                <MenuButton />
                <Brand />
              </View>
              <View style={ui.line}>
                {demo && !small && (
                  <View style={ui.pill}>
                    <Text style={[ui.link, { fontSize: 12 }]}>Demo</Text>
                  </View>
                )}
                <Tap accessibilityLabel="Tài khoản" style={styles.avatar} onPress={() => router.push('/profile')}>
                  <Avatar path={me.data?.avatarPath} size={38}>
                    <Text style={[ui.bold, { fontSize: 18 }]}>
                      {me.data?.fullName.trim()[0]?.toUpperCase() || 'G'}
                    </Text>
                  </Avatar>
                </Tap>
              </View>
            </Reveal>
            <Reveal delay={45} from="zoom" style={styles.hero}>
              <Wash />
              <View pointerEvents="none" style={{ position: 'absolute', right: small ? -6 : 0, top: 0 }}>
                <Mascot size={small ? 116 : 136} />
              </View>
              <View style={{ paddingHorizontal: 5, paddingRight: small ? 91 : 108, gap: 5 }}>
                <View style={[ui.line, { gap: 9 }]}>
                  <Text style={styles.light}>Tổng số dư</Text>
                  <Tap
                    hitSlop={10}
                    accessibilityLabel={hidden ? 'Hiện số dư' : 'Ẩn số dư'}
                    onPress={() => hide(!hidden)}
                  >
                    <Glyph name={hidden ? 'eyeOff' : 'eye'} size={19} color="white" />
                  </Tap>
                </View>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[ui.amount, { fontSize: small ? 32 : 37, letterSpacing: -1.3 }]}
                >
                  {money(data ? data.totalReceiving - data.totalOwing : undefined)}
                </Text>
                {summary.isError ? (
                  <Tap onPress={() => void summary.refetch()}>
                    <Text style={{ color: 'white' }}>Thử tải lại ↻</Text>
                  </Tap>
                ) : null}
              </View>
              <View style={styles.stats}>
                {(['owing', 'receiving'] as const).map((type, i) => {
                  const active = filter === type;
                  return (
                    <Tap
                      key={type}
                      disabled={!data}
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={i ? 'Lọc nhóm sắp nhận' : 'Lọc nhóm cần trả'}
                      onPress={() => setFilter(active ? 'all' : type)}
                      style={[styles.metric, active && { backgroundColor: '#FFFFFF2E' }]}
                    >
                      <View style={[ui.line, { gap: 7 }]}>
                        <View style={[styles.circle, { backgroundColor: i ? c.lime : c.peach }]}>
                          <Glyph name={i ? 'arrowDown' : 'arrowUp'} size={13} />
                        </View>
                        <Text style={[styles.light, { fontSize: 13 }]}>{i ? 'Sắp nhận' : 'Cần trả'}</Text>
                      </View>
                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        style={[ui.amount, { fontSize: 19, letterSpacing: -0.3 }]}
                      >
                        {money(i ? data?.totalReceiving : data?.totalOwing)}
                      </Text>
                    </Tap>
                  );
                })}
                <View pointerEvents="none" style={styles.divider} />
              </View>
            </Reveal>
            {!demo && (
              <Reveal delay={90} style={ui.line}>
                {(['plus', 'scan'] as const).map((name, i) => (
                  <Tap
                    key={name}
                    onPress={() => router.push(i ? '/scan' : '/groups/new')}
                    style={[styles.action, { backgroundColor: i ? c.lavender : c.lime }]}
                  >
                    <Glyph name={name} size={21} />
                    <Text style={ui.bold}>{i ? 'Tham gia' : 'Tạo nhóm'}</Text>
                  </Tap>
                ))}
              </Reveal>
            )}
            {!demo && me.data && !me.data.paymentAccount && (
              <Row
                icon="card"
                tint={c.peach}
                title="Thêm ngân hàng nhận tiền"
                detail="Nhận thanh toán qua VietQR"
                onPress={() => router.push('/settings/bank')}
              />
            )}
            <Reveal delay={100} style={{ gap: 10 }}>
              <View style={[ui.line, { gap: 7, marginTop: 4 }]}>
                <Text style={[ui.heading, { fontSize: 21, flex: 1, letterSpacing: -0.65 }]}>{title}</Text>
                {filter !== 'all' && (
                  <Tap accessibilityLabel="Bỏ bộ lọc" onPress={() => setFilter('all')} style={styles.tool}>
                    <Glyph name="close" size={18} />
                  </Tap>
                )}
                <Tap
                  accessibilityLabel={search === null ? 'Tìm nhóm' : 'Đóng tìm kiếm'}
                  onPress={() => find(search === null ? '' : null)}
                  style={[styles.tool, search !== null && { backgroundColor: c.lavender }]}
                >
                  <Glyph name="search" size={19} color={search !== null ? c.primary : c.text} />
                </Tap>
                {filter !== 'archive' && (
                  <Tap
                    accessibilityLabel="Nhóm đã lưu trữ"
                    onPress={() => setFilter('archive')}
                    style={styles.tool}
                  >
                    <Glyph name="archive" size={19} />
                  </Tap>
                )}
              </View>
              {search !== null && (
                <Reveal from="top" style={[ui.line, ui.input, { paddingRight: 12 }]}>
                  <Glyph name="search" size={19} color={c.textMuted} />
                  <TextInput
                    accessibilityLabel="Tìm theo tên nhóm"
                    autoFocus
                    placeholder="Tìm theo tên nhóm"
                    placeholderTextColor={c.textMuted}
                    value={search}
                    onChangeText={find}
                    style={{ flex: 1, color: c.text, fontSize: 16, minHeight: 48 }}
                  />
                  <Tap hitSlop={9} accessibilityLabel="Đóng tìm kiếm" onPress={() => find(null)}>
                    <Glyph name="close" size={19} />
                  </Tap>
                </Reveal>
              )}
            </Reveal>
          </View>
        }
        ListEmptyComponent={
          groups.loading ? (
            <LoadingState />
          ) : groups.error ? (
            <ErrorState message="Không tải được nhóm." />
          ) : (
            <View style={[ui.card, { alignItems: 'center', paddingVertical: 26 }]}>
              <GroupArt name="party" />
              <Text style={ui.bold}>
                {search
                  ? 'Không tìm thấy nhóm'
                  : filter === 'archive'
                    ? 'Chưa có nhóm lưu trữ'
                    : filter === 'all'
                      ? 'Chưa có nhóm nào'
                      : 'Không có nhóm phù hợp'}
              </Text>
              {filter !== 'all' || search ? (
                <Tap style={ui.pill} onPress={reset}>
                  <Text style={ui.link}>Xem tất cả nhóm</Text>
                </Tap>
              ) : (
                <Text style={ui.note}>Tạo nhóm hoặc nhập mã mời để bắt đầu.</Text>
              )}
            </View>
          )
        }
        renderItem={({ item, index }) => {
          const net = amounts.get(item.id)?.net;
          const count = Object.values(item.members).filter((m) => m.status !== 'REMOVED').length;
          return (
            <Reveal from="right" delay={Math.min(150 + index * 55, 350)}>
              <Tap
                style={[ui.line, styles.group, { gap: small ? 9 : 12 }]}
                onPress={() => router.push({ pathname: '/groups/[groupId]', params: { groupId: item.id } })}
              >
                <GroupArt name={item.name} size={small ? 45 : 53} />
                <View style={{ flex: 1, gap: 5 }}>
                  <Text numberOfLines={2} style={[ui.bold, { fontSize: small ? 14 : 16 }]}>
                    {item.name}
                  </Text>
                  <Text style={styles.caption}>{count} thành viên</Text>
                </View>
                {net !== undefined && (
                  <View style={{ alignItems: 'flex-end', maxWidth: '35%', gap: 5 }}>
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={[
                        ui.bold,
                        {
                          fontSize: 15,
                          fontVariant: ['tabular-nums'],
                          color: !net || hidden ? c.textMuted : net > 0 ? c.positive : c.negative,
                        },
                      ]}
                    >
                      {hidden
                        ? '••••••'
                        : net === 0
                          ? 'Đã cân bằng'
                          : (net > 0 ? '+' : '−') + formatVnd(Math.abs(net))}
                    </Text>
                    {!!net && !hidden && <Text style={styles.caption}>{net > 0 ? 'Sắp nhận' : 'Cần trả'}</Text>}
                  </View>
                )}
                {net === undefined && <Glyph name="chevron" size={18} color={c.textMuted} />}
              </Tap>
            </Reveal>
          );
        }}
        ListFooterComponent={
          demo ? (
            <Text style={[styles.caption, { textAlign: 'center', paddingTop: 6 }]}>Dữ liệu mẫu · Chỉ xem</Text>
          ) : undefined
        }
      />
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  avatar: {
    height: 42,
    width: 42,
    borderRadius: 21,
    backgroundColor: c.lime,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'white',
    boxShadow: '0 0 0 1px #D6CFFF',
  },
  hero: {
    padding: 15,
    paddingTop: 23,
    gap: 28,
    borderRadius: 29,
    overflow: 'hidden',
    backgroundColor: c.primary,
    boxShadow: '0px 10px 20px rgba(80,51,196,.19)',
  },
  light: { color: '#F6F3FF', fontWeight: '500', fontSize: 15 },
  stats: {
    flexDirection: 'row',
    backgroundColor: '#220E712E',
    borderWidth: 1,
    borderColor: '#FFFFFF30',
    borderRadius: 19,
    padding: 3,
  },
  metric: { flex: 1, paddingVertical: 9, paddingHorizontal: 11, gap: 6, borderRadius: 15 },
  divider: {
    position: 'absolute',
    left: '50%',
    top: '20%',
    height: '60%',
    width: 1,
    backgroundColor: '#FFFFFF47',
  },
  circle: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  tool: {
    backgroundColor: 'white',
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    boxShadow: shadow,
  },
  action: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 53,
    borderRadius: 18,
  },
  group: {
    backgroundColor: c.surface,
    borderRadius: 22,
    paddingHorizontal: 14,
    paddingVertical: 16,
    boxShadow: shadow,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  caption: { color: c.textMuted, fontSize: 13, fontWeight: '500' },
});
