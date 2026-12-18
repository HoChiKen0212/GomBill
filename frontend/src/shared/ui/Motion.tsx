import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  type PressableProps,
  type ViewProps,
  type ViewStyle,
  type StyleProp,
} from 'react-native';

const ReducedMotion = createContext(false);
export function MotionProvider({ children }: { children: ReactNode }) {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (mounted) setReduce(value);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);
  return <ReducedMotion.Provider value={reduce}>{children}</ReducedMotion.Provider>;
}
export function useReducedMotion() {
  return useContext(ReducedMotion);
}

export function Reveal({
  delay = 0,
  from = 'bottom',
  style,
  ...props
}: ViewProps & { delay?: number; from?: 'top' | 'bottom' | 'right' | 'zoom' }) {
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) {
      progress.setValue(1);
      return;
    }
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 380,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
      isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [progress, reduced, delay]);
  const slide = progress.interpolate({ inputRange: [0, 1], outputRange: [from === 'top' ? -14 : 18, 0] });
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [0.93, 1] });
  return (
    <Animated.View
      {...props}
      style={[
        style,
        !reduced && {
          opacity: progress,
          transform:
            from === 'zoom' ? [{ scale }] : from === 'right' ? [{ translateX: slide }] : [{ translateY: slide }],
        },
      ]}
    />
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
export function Tap({
  style,
  onPressIn,
  onPressOut,
  accessibilityRole = 'button',
  ...props
}: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const scale = useRef(new Animated.Value(1)).current;
  function press(toValue: number) {
    if (reduced) return;
    Animated.spring(scale, { toValue, speed: 36, bounciness: 5, useNativeDriver: true }).start();
  }
  return (
    <AnimatedPressable
      {...props}
      accessibilityRole={accessibilityRole}
      onPressIn={(e) => {
        press(0.965);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        press(1);
        onPressOut?.(e);
      }}
      style={[style, !reduced && { transform: [{ scale }] }]}
    />
  );
}
