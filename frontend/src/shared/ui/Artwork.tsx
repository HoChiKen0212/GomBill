import { useCallback, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Stop, Path, Ellipse, Rect, G, Circle } from 'react-native-svg';
import { colors as c } from './theme';
import { useReducedMotion } from './Motion';

export function Wash({ dark = false }: { dark?: boolean }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 360 240">
        <Defs>
          <LinearGradient id="wash" x1="0" y1="0" x2="100%" y2="100%">
            <Stop offset="0" stopColor={dark ? '#241754' : '#5034CF'} />
            <Stop offset={0.55} stopColor={dark ? '#402791' : '#6848EF'} />
            <Stop offset="1" stopColor={dark ? '#7951F2' : '#9268FF'} />
          </LinearGradient>
        </Defs>
        <Rect width={360} height={240} fill="url(#wash)" />
        <Path d="M130 240Q206 8 360 16V240Z" fill="#CBA7FF" opacity=".09" />
        <Path d="M192 240Q205 151 360 98V240Z" fill="#D8C6FF" opacity=".09" />
        <G fill="none" stroke="#FFFFFF" opacity=".17">
          <Ellipse cx="326" cy="70" rx="168" ry="59" transform="rotate(-38 326 70)" />
          <Ellipse cx="326" cy="70" rx="177" ry="65" transform="rotate(-38 326 70)" />
        </G>
      </Svg>
    </View>
  );
}

function Coin({ transform }: { transform: string }) {
  return (
    <G transform={transform}>
      <Circle r={19} cy={4} fill="#A95315" />
      <Circle r={19} cy={2} fill="#ED911E" />
      <Circle r={19} fill="url(#gold)" stroke="#FFED98" strokeWidth={1.4} />
      <Circle r={14} fill="#FFB72F" stroke="#E7941D" strokeWidth={1.4} />
      <Path
        d="M5 -7V6M1 -5H9M5 1A4.5 4.5 0 1 0 5 2M-5 9H4"
        stroke="#A95710"
        fill="none"
        strokeWidth={2.5}
        strokeLinecap="round"
      />
    </G>
  );
}
export function Mascot({ size = 156 }: { size?: number }) {
  const reduced = useReducedMotion();
  const float = useRef(new Animated.Value(0)).current;
  useFocusEffect(
    useCallback(() => {
      if (reduced) {
        float.setValue(0);
        return;
      }
      const travel = (toValue: number) =>
        Animated.timing(float, {
          toValue,
          duration: 1850,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
          isInteraction: false,
        });
      const animation = Animated.loop(Animated.sequence([travel(-5), travel(0)]));
      animation.start();
      return () => animation.stop();
    }, [reduced, float]),
  );
  return (
    <Animated.View pointerEvents="none" style={{ width: size, height: size, transform: [{ translateY: float }] }}>
      <Svg viewBox="0 0 200 200" width="100%" height="100%" fill="none">
        <Defs>
          <LinearGradient id="paper" x1="0" x2="60%" y1="0" y2="100%">
            <Stop stopColor="#FFF" offset="0" />
            <Stop stopColor="#FFFDF9" offset={0.55} />
            <Stop stopColor="#DED5FF" offset="1" />
          </LinearGradient>
          <LinearGradient id="gold" x1="0" x2="80%" y1="0" y2="100%">
            <Stop stopColor="#FFFFA5" offset="0" />
            <Stop stopColor="#FFBA27" offset={0.8} />
          </LinearGradient>
        </Defs>
        <Ellipse cx="103" cy="178" rx="49" ry="6" fill="#251364" opacity=".21" />
        <Coin transform="translate(159 48) rotate(22) scale(.8)" />
        <G transform="rotate(13 101 100)">
          <Path
            d="M59 49Q59 31 76 31H139Q155 31 155 49V143L143 155L131 145L120 157L108 146L96 158L84 147L72 156L61 149Z"
            fill="#321A8F"
            opacity=".42"
            transform="translate(0 7)"
          />
          <Path d="M48 52Q48 28 66 28H134Q151 28 151 46H77V55H48Z" fill="#B69DFD" />
          <Path d="M53 45Q52 26 69 26H137Q120 26 119 49Z" fill="#DDCFFF" />
          <Path
            d="M69 26H138Q154 27 155 44L151 133Q151 146 144 153L132 144L120 155L108 146L96 157L84 147L72 157L60 148L50 154Q59 122 62 91L65 42Q65 29 53 30Q59 26 69 26Z"
            fill="#B4A3FA"
            transform="translate(3 3)"
          />
          <Path
            d="M69 26H138Q154 27 155 44L151 133Q151 146 144 153L132 144L120 155L108 146L96 157L84 147L72 157L60 148L50 154Q59 122 62 91L65 42Q65 29 53 30Q59 26 69 26Z"
            fill="url(#paper)"
            stroke="#FFF"
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
          <Rect x="77" y="43" width="40" height="7" rx="3.5" fill="#7450F2" />
          <Rect x="122" y="43" width="19" height="7" rx="3.5" fill="#CEC3FF" />
          <Path
            d="M76 61H141M72 119H135"
            stroke="#BDACEF"
            strokeWidth="2.8"
            strokeDasharray="3 6"
            strokeLinecap="round"
          />
          <G fill="#251744">
            <Ellipse cx="88" cy="83" rx="5.8" ry="9" />
            <Ellipse cx="126" cy="83" rx="5.8" ry="9" />
            <Path d="M94 94Q107 99 119 94Q116 111 105 110Q97 109 94 94Z" />
          </G>
          <Path d="M100 106Q105 101 112 106Q105 113 100 106" fill="#FF729C" />
          <G fill="#FFF">
            <Circle cx={89} cy={80} r={1.9} />
            <Circle cx={127} cy={80} r={1.9} />
          </G>
          <G fill="#FFACAB">
            <Ellipse cx="77" cy="96" rx="7" ry="4" />
            <Ellipse cx="135" cy="96" rx="7" ry="4" />
          </G>
          <Path d="M71 132H94M113 132H133" stroke="#A389F7" strokeWidth="5" strokeLinecap="round" />
        </G>
        <Coin transform="translate(48 140) rotate(-22) scale(1.22)" />
        <G fill={c.lime}>
          <Path d="M42 30Q44 48 61 50Q44 52 42 70Q40 52 23 50Q40 48 42 30Z" />
          <Path d="M166 108Q168 124 182 126Q168 128 166 144Q164 128 150 126Q164 124 166 108Z" />
        </G>
        <Path d="M179 82L185 89L179 97L173 89Z M25 86L30 92L25 99L20 92Z" fill="#FFF" />
        <Path
          d="M68 14L66 7M57 19L50 15M145 167L149 176M155 158L164 161"
          stroke="#FFBFAC"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
      </Svg>
    </Animated.View>
  );
}

export function GroupArt({ name, size = 56 }: { name: string; size?: number }) {
  const key = name.toLocaleLowerCase('vi');
  const kind = /nhà|trọ|home|chung cư|phòng trọ|điện|nước/.test(key)
    ? 'home'
    : /ăn|cơm|trưa|cà phê|coffee|bún|tối|pizza|food/.test(key)
      ? 'food'
      : /đà lạt|biển|trip|đi |du lịch|homestay|chuyến|bay/.test(key)
        ? 'trip'
        : 'party';
  const bg = { trip: '#D3EEFF', home: '#E7DFFF', food: '#FFE2CA', party: '#FCD9EB' }[kind];
  return (
    <View
      style={{ width: size, height: size, borderRadius: size * 0.34, backgroundColor: bg, overflow: 'hidden' }}
    >
      <Svg width="100%" height="100%" viewBox="0 0 64 64">
        <Ellipse cx="32" cy="51" rx="19" ry="3" fill="#40275C" opacity=".12" />
        {kind === 'trip' ? (
          <G>
            <Circle cx={43} cy={20} r={9} fill="#FFB341" />
            <Path d="M14 23Q12 17 18 17Q22 9 28 17Q34 16 34 23Z" fill="#FFF" />
            <Path d="M7 47L26 19Q28 16 30 19L49 47Z" fill="#21947F" />
            <Path d="M18 31L26 19Q28 16 30 19L37 30L30 28L27 33L24 28Z" fill="#FFF" />
            <Path d="M20 49Q34 28 52 39L58 48Q39 54 20 49" fill="#84C655" />
            <Path d="M43 46V37" stroke="#382745" strokeWidth="3" />
            <Path d="M43 23L35 37H39L34 42H52L47 37H51Z" fill="#20695C" />
            <Path d="M27 50Q25 44 38 41Q31 44 34 51" fill="#FFF69C" />
          </G>
        ) : kind === 'food' ? (
          <G>
            <Path d="M33 35L51 11M38 37L56 15" stroke="#904121" strokeWidth={3} strokeLinecap="round" />
            <Path d="M14 34Q14 21 25 24Q36 16 46 32Z" fill="#FDB531" />
            <Circle cx="24" cy="27" r="10" fill="#FFFFF3" />
            <Circle cx="24" cy="27" r="5" fill="#FFA613" />
            <Path d="M33 32Q29 20 43 25Q52 28 46 35" fill="#54B45A" />
            <Rect x={24} y={45} width={17} height={6} rx={2} fill="#AA393E" />
            <Path d="M10 31H54C51 55 13 55 10 31" fill="#FC6650" />
            <Path d="M12 35H52" stroke="#FFF4B1" strokeWidth={3} />
            <Path d="M20 40L25 44" stroke="white" strokeWidth="3" strokeLinecap="round" />
          </G>
        ) : kind === 'home' ? (
          <G>
            <Path d="M14 28L31 15L50 27V49H14Z" fill="#FFF6DF" />
            <Path d="M38 15H46V27H38Z" fill="#5635CA" />
            <Path
              d="M11 30L31 13L53 30"
              fill="none"
              stroke="#7753F3"
              strokeWidth="7"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <Rect x={21} y={33} width={11} height={16} rx={2} fill="#FF9572" />
            <Rect x={36} y={31} width={9} height={9} rx={2} fill="#8BBAFF" />
            <Path d="M37 50Q36 42 44 43Q47 35 53 42L56 50Z" fill="#56B487" />
          </G>
        ) : (
          <G>
            <Path d="M10 53L21 21L41 42Z" fill="#7948F0" />
            <Path d="M17 34L28 47M12 44L18 51" stroke="#FCD451" strokeWidth="5" />
            <Ellipse
              cx={31}
              cy={31}
              rx={15}
              ry={6}
              transform="rotate(45 31 31)"
              fill="#522593"
              stroke="#A77BFF"
              strokeWidth={3}
            />
            <Path
              d="M29 25Q39 20 32 11M36 30Q49 33 49 24"
              stroke="#F66589"
              strokeWidth={4}
              fill="none"
              strokeLinecap="round"
            />
            <Path d="M45 8L48 15L55 18L48 21L45 28L42 21L36 18L42 15Z" fill="#FFAF29" />
            <Circle cx={20} cy={12} r={3} fill="#6B45ED" />
            <Circle cx={53} cy={39} r={3} fill="#25AA8B" />
          </G>
        )}
      </Svg>
    </View>
  );
}
