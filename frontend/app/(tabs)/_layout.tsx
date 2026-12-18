import { Tabs } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View, Text } from 'react-native';
import { useInbox } from '@/features/notifications/realtime/useInbox';
import { Glyph, type GlyphName } from '@/shared/ui/Glyph';
import { Tap, useReducedMotion } from '@/shared/ui/Motion';
import { colors as c } from '@/shared/ui/theme';
import { Sidebar } from '@/features/navigation/Sidebar';

const items = [
  { name: 'index', title: 'Tổng quan', icon: 'home' },
  { name: 'notifications', title: 'Thông báo', icon: 'bell' },
  { name: 'profile', title: 'Tài khoản', icon: 'person' },
] as const;
export function Dock({
  active,
  onSelect,
  bottom,
  unread,
}: {
  active: number;
  onSelect: (index: number) => void;
  bottom: number;
  unread: number;
}) {
  const [width, measure] = useState(0);
  const position = useRef(new Animated.Value(active)).current,
    reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) {
      position.setValue(active);
      return;
    }
    const slide = Animated.spring(position, { toValue: active, bounciness: 5, speed: 22, useNativeDriver: true });
    slide.start();
    return () => slide.stop();
  }, [active, position, reduced]);
  const unit = width / items.length;
  return (
    <View
      style={{
        backgroundColor: c.background,
        paddingHorizontal: 16,
        paddingBottom: Math.max(10, bottom - 5),
        paddingTop: 6,
      }}
    >
      <View style={styles.dock}>
        <View
          accessibilityRole="tablist"
          onLayout={(e) => measure(e.nativeEvent.layout.width)}
          style={{ flexDirection: 'row' }}
        >
          {width > 0 && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.selection,
                { width: unit, transform: [{ translateX: Animated.multiply(position, unit) }] },
              ]}
            />
          )}
          {items.map(({ name, title, icon }, index) => {
            const current = active === index,
              badge = name === 'notifications' && unread > 0;
            return (
              <Tap
                key={name}
                accessibilityRole="tab"
                accessibilityState={{ selected: current }}
                accessibilityLabel={badge ? title + ', ' + unread + ' chưa đọc' : title}
                onPress={() => onSelect(index)}
                style={styles.tab}
              >
                <View>
                  <Glyph name={icon as GlyphName} color={current ? 'white' : c.textMuted} size={21} />
                  {badge && <View style={styles.dot} />}
                </View>
                <Text style={[styles.label, current && { color: 'white' }]}>{title}</Text>
              </Tap>
            );
          })}
        </View>
      </View>
    </View>
  );
}
export default function TabsLayout() {
  const { unreadCount } = useInbox();
  return (
    <Sidebar unread={unreadCount}>
      <Tabs
        screenOptions={{ headerShown: false }}
        tabBar={({ state, emitter, navigateToTab, insets }) => (
          <Dock
            bottom={insets.bottom}
            active={items.findIndex((i) => i.name === state.routes[state.index]?.name)}
            unread={unreadCount}
            onSelect={(i) => {
              const route = state.routes.find((r) => r.name === items[i]?.name);
              if (!route) return;
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!event.defaultPrevented && route.key !== state.routes[state.index]?.key)
                navigateToTab(route.key);
            }}
          />
        )}
      >
        {items.map(({ name, title }) => (
          <Tabs.Screen key={name} name={name} options={{ title }} />
        ))}
      </Tabs>
    </Sidebar>
  );
}
const styles = StyleSheet.create({
  dock: {
    backgroundColor: c.surface,
    padding: 6,
    borderRadius: 28,
    boxShadow: '0px 4px 24px rgba(29,22,77,.10)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    width: '100%',
    maxWidth: 610,
    alignSelf: 'center',
  },
  selection: { position: 'absolute', top: 0, bottom: 0, left: 0, borderRadius: 23, backgroundColor: c.primary },
  tab: { flex: 1, minHeight: 55, alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 6 },
  label: { color: c.textMuted, fontWeight: '700', fontSize: 11.5 },
  dot: {
    width: 9,
    height: 9,
    position: 'absolute',
    top: -1,
    right: -2,
    backgroundColor: '#FF6677',
    borderWidth: 1,
    borderRadius: 5,
    borderColor: 'white',
  },
});
