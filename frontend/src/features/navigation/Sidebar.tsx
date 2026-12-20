import { router, usePathname, type Href } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Keyboard,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDemo } from '../auth/AuthProvider';
import { useConfirmSignOut } from '../auth/useConfirmSignOut';
import { useMyGroups } from '../groups/realtime/useMyGroups';
import { useMe } from '../profile/realtime/useMe';
import { Avatar } from '../profile/components/Avatar';
import { GroupArt, Wash } from '@/shared/ui/Artwork';
import { Glyph, type GlyphName } from '@/shared/ui/Glyph';
import { Brand, ui } from '@/shared/ui/Kit';
import { Tap, useReducedMotion } from '@/shared/ui/Motion';
import { colors as c, shadow } from '@/shared/ui/theme';

const OpenMenu = createContext<(() => void) | null>(null);

export function MenuButton() {
  const open = useContext(OpenMenu);
  if (!open) return null;
  return (
    <Tap onPress={open} accessibilityLabel="Mở menu" style={styles.button}>
      <Glyph name="menu" />
    </Tap>
  );
}

export function Sidebar({ children, unread }: { children: ReactNode; unread: number }) {
  const [visible, setVisible] = useState(false);
  const { width } = useWindowDimensions();
  const panelWidth = Math.min(360, Math.round(width * 0.86));
  const progress = useRef(new Animated.Value(0)).current;
  const closing = useRef(false);
  const mounted = useRef(true);
  const visibleRef = useRef(false);
  visibleRef.current = visible;
  const reduced = useReducedMotion();

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      closing.current = false;
    };
  }, []);

  const open = useCallback(() => {
    Keyboard.dismiss();
    closing.current = false;
    progress.setValue(0);
    setVisible(true);
  }, [progress]);

  const animate = useCallback(
    (show: boolean, done?: (finished: boolean) => void) => {
      if (reduced) {
        progress.setValue(show ? 1 : 0);
        done?.(true);
        return;
      }
      Animated.timing(progress, {
        toValue: show ? 1 : 0,
        duration: show ? 245 : 185,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        done?.(finished);
      });
    },
    [progress, reduced],
  );

  const close = useCallback(
    (path?: Href) => {
      if (!visibleRef.current || closing.current) return;
      closing.current = true;
      animate(false, () => {
        if (!mounted.current || !closing.current) return;
        closing.current = false;
        progress.setValue(0);
        setVisible(false);
        if (path) router.navigate(path);
      });
    },
    [animate, progress],
  );

  const edgeStart = useRef(false);
  const edge = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponderCapture: (event) => {
          edgeStart.current = event.nativeEvent.pageX <= 24;
          return false;
        },
        onMoveShouldSetPanResponderCapture: (_, g) =>
          !visible && edgeStart.current && g.numberActiveTouches === 1 && g.dx > 12 && g.dx > 2 * Math.abs(g.dy),
        onPanResponderRelease: (_, g) => {
          if (!visibleRef.current && (g.dx > 45 || g.vx > 0.5)) open();
        },
      }),
    [open, visible],
  );
  const swipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) => !closing.current && g.dx < -12 && -g.dx > 2 * Math.abs(g.dy),
        onPanResponderMove: (_, g) => {
          if (!closing.current && !reduced) progress.setValue(Math.min(1, Math.max(0, 1 + g.dx / panelWidth)));
        },
        onPanResponderRelease: (_, g) => {
          if (closing.current) return;
          if (-g.dx > panelWidth * 0.26 || g.vx < -0.5) close();
          else animate(true);
        },
        onPanResponderTerminate: () => {
          if (!closing.current) animate(true);
        },
      }),
    [animate, close, panelWidth, progress, reduced],
  );

  return (
    <OpenMenu.Provider value={open}>
      <View style={{ flex: 1 }} {...edge.panHandlers}>
        {children}
      </View>
      {visible && (
        <Modal
          transparent
          statusBarTranslucent
          onRequestClose={() => close()}
          onShow={() => {
            if (!closing.current) animate(true);
          }}
        >
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#13093288', opacity: progress }]}>
            <Pressable
              accessibilityLabel="Đóng menu"
              accessibilityRole="button"
              style={StyleSheet.absoluteFill}
              onPress={() => close()}
            />
          </Animated.View>
          <Animated.View
            {...swipe.panHandlers}
            accessibilityViewIsModal
            onAccessibilityEscape={() => close()}
            style={[
              styles.panel,
              {
                width: panelWidth,
                transform: [
                  {
                    translateX: progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-panelWidth, 0],
                    }),
                  },
                ],
              },
            ]}
          >
            <MenuContent unread={unread} close={close} />
          </Animated.View>
        </Modal>
      )}
    </OpenMenu.Provider>
  );
}

function MenuContent({ unread, close }: { unread: number; close: (path?: Href) => void }) {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const demo = useDemo();
  const me = useMe().data;
  const groups = useMyGroups();
  const recentlyUpdated = groups.data?.filter((g) => g.status === 'ACTIVE').slice(0, 3);
  const logout = useConfirmSignOut();
  const link = (title: string, icon: GlyphName, path: Href, badge = 0) => {
    const selected = pathname === path;
    const color = selected ? c.primary : c.text;
    return (
      <Tap
        style={[styles.item, selected && { backgroundColor: c.lavender }]}
        accessibilityState={{ selected }}
        onPress={() => close(selected ? undefined : path)}
      >
        <Glyph name={icon} color={color} size={21} />
        <Text style={[ui.bold, { flex: 1, color }]}>{title}</Text>
        {badge > 0 ? (
          <Text style={styles.count}>{badge > 99 ? '99+' : badge}</Text>
        ) : (
          selected && <View style={styles.dot} />
        )}
      </Tap>
    );
  };
  return (
    <View style={{ flex: 1, paddingTop: insets.top + 10, paddingBottom: Math.max(12, insets.bottom) }}>
      <View style={[ui.line, styles.header]}>
        <Brand />
        <Tap style={styles.button} accessibilityLabel="Đóng menu" onPress={() => close()}>
          <Glyph name="close" size={20} />
        </Tap>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
        <Tap style={[ui.line, styles.profile]} onPress={() => close('/profile')}>
          <Wash dark />
          <View style={[ui.logo, { borderRadius: 22 }]}>
            <Avatar path={me?.avatarPath} size={44}>
              <Text style={ui.bold}>{me?.fullName.trim()[0]?.toUpperCase() || 'G'}</Text>
            </Avatar>
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text numberOfLines={1} style={[ui.bold, { color: 'white' }]}>
              {me?.fullName || 'Tài khoản'}
            </Text>
            <Text numberOfLines={1} style={styles.detail}>
              {demo ? 'Bản demo · Chỉ xem' : me?.email || me?.phone || 'Xem hồ sơ'}
            </Text>
          </View>
          <Glyph name="chevron" color="white" size={17} />
        </Tap>
        {link('Tổng quan', 'home', '/')}
        {link('Thông báo', 'bell', '/notifications', unread)}
        {link('Tài khoản', 'person', '/profile')}
        {!demo && (
          <>
            <Text style={styles.caption}>THAO TÁC NHANH</Text>
            {link('Tạo nhóm', 'plus', '/groups/new')}
            {link('Tham gia nhóm', 'scan', '/scan')}
            {link('Ngân hàng nhận tiền', 'card', '/settings/bank')}
          </>
        )}
        {!!recentlyUpdated?.length && (
          <>
            <Text style={styles.caption}>NHÓM MỚI CẬP NHẬT</Text>
            {recentlyUpdated.map((group) => (
              <Tap
                key={group.id}
                style={[styles.item, { paddingHorizontal: 7 }]}
                onPress={() => close({ pathname: '/groups/[groupId]', params: { groupId: group.id } })}
              >
                <GroupArt name={group.name} size={38} />
                <Text numberOfLines={1} style={[ui.label, { flex: 1 }]}>
                  {group.name}
                </Text>
                <Glyph name="chevron" color={c.textMuted} size={16} />
              </Tap>
            ))}
          </>
        )}
      </ScrollView>
      <View style={styles.footer}>
        <Tap onPress={logout} style={styles.item}>
          <Glyph name="logout" size={20} color={c.negative} />
          <Text style={[ui.bold, { color: c.negative }]}>Đăng xuất</Text>
        </Tap>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    flex: 1,
    backgroundColor: c.surface,
    borderTopRightRadius: 32,
    borderBottomRightRadius: 32,
    overflow: 'hidden',
  },
  button: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: c.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    boxShadow: shadow,
  },
  header: { justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 14 },
  body: { paddingHorizontal: 16, paddingBottom: 14, gap: 4 },
  profile: {
    backgroundColor: c.primary,
    paddingHorizontal: 15,
    paddingVertical: 19,
    borderRadius: 22,
    overflow: 'hidden',
    marginBottom: 11,
  },
  detail: { fontSize: 13, color: '#EAE5FF' },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    minHeight: 50,
    paddingHorizontal: 15,
    paddingVertical: 7,
    borderRadius: 16,
  },
  dot: { backgroundColor: c.primary, width: 7, height: 7, borderRadius: 4 },
  count: {
    color: c.text,
    backgroundColor: c.lime,
    overflow: 'hidden',
    fontWeight: '700',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 12,
  },
  caption: {
    color: c.textMuted,
    fontSize: 11,
    letterSpacing: 1.25,
    fontWeight: '700',
    paddingHorizontal: 10,
    marginTop: 15,
    marginBottom: 4,
  },
  footer: { marginHorizontal: 16, paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
});
