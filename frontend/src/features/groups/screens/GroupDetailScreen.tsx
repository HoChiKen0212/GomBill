import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useGroup, type GroupView } from '../realtime/useGroup';
import { GroupActions } from '../components/GroupActions';
import { BalancesTab } from '@/features/balances/components/BalancesTab';
import { ExpensesTab } from '@/features/expenses/components/ExpensesTab';
import { isPermissionDenied } from '@/shared/lib/errors';
import { Glyph } from '@/shared/ui/Glyph';
import { Reveal, Tap, useReducedMotion } from '@/shared/ui/Motion';
import { ErrorState, LoadingState } from '@/shared/ui/States';
import { colors } from '@/shared/ui/theme';

const tabs = [
  { key: 'expenses', label: 'Chi tiêu' },
  { key: 'balances', label: 'Công nợ' },
  { key: 'members', label: 'Thành viên' },
] as const;
const margin = 18;
const trackPadding = 4;
const avatarColors = ['#FFE1C9', '#D9FF76', '#DDD5FF', '#BFE6FF', '#FFD2DB'];

function CoverArt() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 144 128" fill="none">
      <G stroke="#C6BAFF" strokeOpacity={0.38}>
        <Ellipse cx={82} cy={67} rx={92} ry={38} transform="rotate(-34 82 67)" />
        <Ellipse cx={82} cy={67} rx={99} ry={44} transform="rotate(-34 82 67)" />
      </G>
      <Path d="M36 10q1 10 10 11-9 1-10 11-2-10-11-11 9-1 11-11Z" fill="#FBFAFF" />
      <Path d="M119 92q1 12 12 13-11 1-12 13-1-12-12-13 11-1 12-13Z" fill="#D9FF76" />
      <Circle cx={16} cy={79} r={3} fill="#FFC198" />
      <Circle cx={73} cy={12} r={2} fill="#D9FF76" />
      <G transform="translate(97 49) rotate(15)">
        <Path
          d="M-32 -7Q-43 -23-24 -25Q-24 -43-8 -33Q3 -49 12 -31Q30 -38 28 -19Q46 -14 33 -1Q46 14 28 18Q30 36 12 30Q1 48 -8 31Q-27 41-25 22Q-43 20-32 6Q-47-2-32-7Z"
          fill="#FFAF92"
          stroke="white"
          strokeWidth={3}
          strokeLinejoin="round"
        />
        <Path
          d="M-12 -5q3-6 7 0 M7 -5q3-6 7 0 M-6 5Q0 15 7 5"
          stroke="#27164A"
          strokeLinecap="round"
          strokeWidth={3.6}
        />
      </G>
      <G transform="translate(59 79) rotate(-16)">
        <Circle r={32} cy={4} fill="#241655" opacity={0.4} />
        <Circle r={32} fill="#D9FF76" stroke="white" strokeWidth={3} />
        <G fill="#251947">
          <Ellipse cx={-9} cy={-6} rx={3.2} ry={5.7} />
          <Ellipse cx={9} cy={-6} rx={3.2} ry={5.7} />
          <Path d="M-14 5Q0 28 14 5Z" />
        </G>
        <Path d="M-21 3h6m30 0h6" stroke="#FF916E" strokeWidth={4} strokeLinecap="round" />
      </G>
    </Svg>
  );
}

function Members({ view }: { view: GroupView }) {
  const groupId = view.group.id;
  return (
    <ScrollView contentContainerStyle={styles.members} showsVerticalScrollIndicator={false}>
      {!view.readOnly && (
        <View style={styles.inviteRow}>
          {view.isAdmin && (
            <Tap
              accessibilityRole="button"
              style={[styles.invite, { backgroundColor: colors.primary }]}
              onPress={() => router.push({ pathname: '/groups/[groupId]/invite', params: { groupId } })}
            >
              <Glyph name="scan" size={20} color="#fff" />
              <Text style={[styles.inviteText, { color: '#fff' }]}>Mời qua QR</Text>
            </Tap>
          )}
          <Tap
            accessibilityRole="button"
            style={[styles.invite, { backgroundColor: '#EAE5FF' }]}
            onPress={() => router.push({ pathname: '/groups/[groupId]/guests/new', params: { groupId } })}
          >
            <Glyph name="plus" size={20} color={colors.primary} />
            <Text style={[styles.inviteText, { color: colors.primary }]}>Thêm khách</Text>
          </Tap>
        </View>
      )}
      <View style={styles.roster}>
        {view.activeMembers.map((m, i) => {
          const mine = m.memberId === view.myMemberId;
          const role = m.role === 'ADMIN' ? 'Quản trị viên' : m.status === 'GUEST' ? 'Khách' : 'Thành viên';
          const initials = m.displayName
            .trim()
            .split(/\s+/)
            .slice(-2)
            .map((s) => s.charAt(0))
            .join('')
            .toUpperCase();
          return (
            <Tap
              key={m.memberId}
              accessibilityRole="button"
              style={[styles.member, i > 0 && styles.divider]}
              onPress={() =>
                router.push({
                  pathname: '/groups/[groupId]/members/[memberId]',
                  params: { groupId, memberId: m.memberId },
                })
              }
            >
              <View style={[styles.avatar, { backgroundColor: avatarColors[i % avatarColors.length] }]}>
                <Text style={styles.initials}>{initials}</Text>
              </View>
              <View style={styles.nameColumn}>
                <Text style={styles.memberName}>
                  {m.displayName}
                  {mine ? ' (bạn)' : ''}
                </Text>
                <Text style={styles.role}>{role}</Text>
              </View>
              <Glyph name="chevron" size={18} color={colors.textMuted} />
            </Tap>
          );
        })}
      </View>
      {!view.readOnly && <GroupActions view={view} />}
    </ScrollView>
  );
}

function GroupPages({ view, initial }: { view: GroupView; initial: number }) {
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const pager = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [active, setActive] = useState(initial);
  const [ready, setReady] = useState(false);
  const offset = useRef(new Animated.Value(initial * width)).current;
  const groupId = view.group.id;
  const segmentWidth = (width - 2 * (margin + trackPadding)) / tabs.length;

  const syncPage = useCallback(
    (page: number) => {
      pager.current?.scrollTo({ x: page * width, animated: false });
      offset.setValue(page * width);
    },
    [offset, width],
  );

  useEffect(() => {
    if (!ready) return;
    syncPage(active);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, width, initial, syncPage]);

  function select(i: number) {
    setActive(i);
    pager.current?.scrollTo({ x: i * width, animated: !reduced });
  }

  const slide = (distance: number) =>
    offset.interpolate({
      inputRange: [0, width * (tabs.length - 1)],
      outputRange: [0, distance * (tabs.length - 1)],
      extrapolate: 'clamp',
    });

  return (
    <>
      <Reveal style={styles.cover}>
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id="groupCover" x1="0%" y1="0%" x2="100%" y2="60%">
                <Stop offset="0%" stopColor="#231945" />
                <Stop offset="65%" stopColor="#432D95" />
                <Stop offset="100%" stopColor="#7051EF" />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#groupCover)" />
          </Svg>
        </View>
        <Animated.View
          pointerEvents="none"
          style={[styles.art, !reduced && { transform: [{ translateX: slide(-5) }, { translateY: slide(3) }] }]}
        >
          <CoverArt />
        </Animated.View>
        <Text
          accessibilityRole="header"
          style={styles.groupTitle}
          numberOfLines={2}
          adjustsFontSizeToFit
          minimumFontScale={0.72}
        >
          {view.group.name}
        </Text>
        <Tap accessibilityRole="button" onPress={() => select(2)} style={styles.memberLink}>
          <Glyph name="users" size={17} color="#D9FF76" />
          <Text style={styles.count}>{view.activeMembers.length} thành viên</Text>
          <Glyph name="chevron" size={14} color="#D9FF76" />
        </Tap>
      </Reveal>
      <View style={styles.tabs} accessibilityRole="tablist">
        <Animated.View
          pointerEvents="none"
          style={[styles.selection, { width: segmentWidth, transform: [{ translateX: slide(segmentWidth) }] }]}
        />
        {tabs.map((tab, i) => (
          <Tap
            key={tab.key}
            style={styles.segment}
            accessibilityRole="tab"
            accessibilityState={{ selected: i === active }}
            onPress={() => select(i)}
          >
            <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.tab, i === active && styles.tabActive]}>
              {tab.label}
            </Text>
          </Tap>
        ))}
      </View>
      <Animated.ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        directionalLockEnabled
        showsHorizontalScrollIndicator={false}
        bounces={false}
        style={styles.pager}
        contentOffset={{ x: initial * width, y: 0 }}
        onLayout={() => {
          if (!ready) {
            setReady(true);
            syncPage(active);
          }
        }}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: offset } } }], { useNativeDriver: true })}
        onMomentumScrollEnd={({ nativeEvent }) => setActive(Math.round(nativeEvent.contentOffset.x / width))}
      >
        {tabs.map(({ key }, i) => (
          <View
            key={key}
            style={{ width }}
            accessibilityElementsHidden={i !== active}
            importantForAccessibility={i === active ? 'auto' : 'no-hide-descendants'}
          >
            {key === 'expenses' && <ExpensesTab groupId={groupId} view={view} />}
            {key === 'balances' && <BalancesTab groupId={groupId} view={view} />}
            {key === 'members' && <Members view={view} />}
          </View>
        ))}
      </Animated.ScrollView>
    </>
  );
}

export function GroupDetailScreen() {
  const { groupId, tab } = useLocalSearchParams<{ groupId: string; tab?: string }>();
  const { view, loading, error } = useGroup(groupId);
  const initial = Math.max(
    0,
    tabs.findIndex((item) => item.key === tab),
  );
  useEffect(() => {
    if (isPermissionDenied(error)) router.replace('/');
  }, [error]);

  return (
    <SafeAreaView style={styles.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.nav}>
        <Tap
          accessibilityLabel="Quay lại"
          accessibilityRole="button"
          style={styles.back}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        >
          <Glyph name="back" size={21} color={colors.text} />
        </Tap>
        <Text style={styles.heading}>Chi tiết nhóm</Text>
        <View style={styles.badge}>
          {view?.readOnly && <Text style={styles.caption}>{view.isArchived ? 'Lưu trữ' : 'Demo'}</Text>}
        </View>
      </View>
      {loading ? (
        <LoadingState />
      ) : view ? (
        <GroupPages key={groupId + ':' + initial} view={view} initial={initial} />
      ) : (
        <ErrorState message="Không tìm thấy nhóm." />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  nav: { flexDirection: 'row', alignItems: 'center', marginHorizontal: margin, marginBottom: 14, paddingTop: 6 },
  heading: {
    flex: 1,
    textAlign: 'center',
    color: colors.text,
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  badge: { width: 60, alignItems: 'flex-end' },
  caption: {
    paddingVertical: 6,
    paddingHorizontal: 9,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#E9E5FF',
    color: '#5636C4',
    fontSize: 12,
    fontWeight: '700',
  },
  cover: {
    marginHorizontal: margin,
    minHeight: 134,
    borderRadius: 26,
    overflow: 'hidden',
    backgroundColor: '#302064',
    justifyContent: 'center',
    paddingLeft: 21,
    paddingRight: '37%',
    paddingTop: 19,
    paddingBottom: 10,
  },
  art: { position: 'absolute', width: '42%', height: '100%', right: 0, top: 0 },
  groupTitle: { fontSize: 26, fontWeight: '800', letterSpacing: -0.9, color: '#FFFFFF' },
  memberLink: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 44 },
  count: { fontSize: 14, fontWeight: '600', color: '#E4FFAC' },
  tabs: {
    marginHorizontal: margin,
    marginTop: 16,
    marginBottom: 4,
    padding: trackPadding,
    flexDirection: 'row',
    backgroundColor: '#E9E9F4',
    borderRadius: 18,
  },
  selection: {
    position: 'absolute',
    left: trackPadding,
    top: trackPadding,
    bottom: trackPadding,
    borderRadius: 14,
    backgroundColor: colors.surface,
    boxShadow: '0 2px 6px rgba(33, 26, 84, .08)',
  },
  segment: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  tab: { fontSize: 14, color: colors.textMuted, fontWeight: '600', letterSpacing: -0.25 },
  tabActive: { color: colors.primary, fontWeight: '800' },
  pager: { flex: 1 },
  members: { paddingHorizontal: margin, gap: 16, paddingTop: 16, paddingBottom: 32 },
  roster: { backgroundColor: colors.surface, borderRadius: 22, paddingHorizontal: 15 },
  member: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 16 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  nameColumn: { flex: 1, gap: 4 },
  memberName: { color: colors.text, fontWeight: '700', fontSize: 16, letterSpacing: -0.3 },
  role: { color: colors.textMuted, fontSize: 13 },
  avatar: { alignItems: 'center', justifyContent: 'center', width: 44, height: 44, borderRadius: 22 },
  initials: { fontSize: 15, fontWeight: '800', color: '#271B41' },
  inviteRow: { flexDirection: 'row', gap: 10 },
  invite: {
    flex: 1,
    flexDirection: 'row',
    gap: 7,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
    borderRadius: 17,
  },
  inviteText: { fontWeight: '700', fontSize: 14 },
});
