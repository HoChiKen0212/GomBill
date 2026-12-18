import Svg, { Path } from 'react-native-svg';
import { colors } from './theme';

const paths = {
  menu: 'M3 5.5H21M3 12H16M3 18.5H21',
  home: 'M3 10Q3 9 4 8L10 3Q12 1 14 3L20 8Q21 9 21 10V19Q21 21 19 21H15V15Q12 13 9 15V21H5Q3 21 3 19Z',
  bell: 'M4 17Q3 17 4 15L6 12V9A6 6 0 0 1 18 9V12L20 15Q21 17 20 17ZM10 20Q12 23 14 20',
  person: 'M16 7A4 4 0 1 1 8 7A4 4 0 1 1 16 7M4 20C4 12 20 12 20 20Q12 22 4 20Z',
  users: 'M14 7A4 4 0 1 1 6 7A4 4 0 1 1 14 7M2 20C2 12 18 12 18 20M17 4Q22 7 17 10M19 14Q22 15 22 19',
  scan: 'M3 8V5Q3 3 5 3H8M16 3H19Q21 3 21 5V8M21 16V19Q21 21 19 21H16M8 21H5Q3 21 3 19V16M4 12H20M8 8V9M16 15V16',
  plus: 'M12 4V20M4 12H20',
  chevron: 'M9 6L15 12L9 18',
  back: 'M20 12H4M11 5L4 12L11 19',
  arrowRight: 'M4 12H20M13 5L20 12L13 19',
  arrowUp: 'M5 19L19 5M6 5H19V18',
  arrowDown: 'M19 5L5 19M18 19H5V6',
  receipt: 'M5 5Q5 3 7 3H17Q19 3 19 5V21L15.5 18L12 21L8.5 18L5 21ZM9 8H15M9 12H13',
  search: 'M17.5 10.5a7 7 0 1 1-14 0a7 7 0 1 1 14 0ZM16 16L21 21',
  eye: 'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
  eyeOff: 'M3 3L21 21M10 5Q17 4 22 12L19 16M6 7L2 12Q8 21 16 18M10 10Q8 15 14 14',
  close: 'M6 6L18 18M6 18L18 6',
  check: 'M4 12L9 17L20 6',
  archive: 'M3 4H21V9H3ZM5 9V18Q5 20 7 20H17Q19 20 19 18V9M10 13H14',
  mail: 'M5 5H19Q21 5 21 7V17Q21 19 19 19H5Q3 19 3 17V7Q3 5 5 5ZM4 7L12 13L20 7',
  lock: 'M7 10V7A5 5 0 0 1 17 7V10M7 10H17Q20 10 20 13V18Q20 21 17 21H7Q4 21 4 18V13Q4 10 7 10M12 15V17',
  sparkles: 'M10 4Q11 12 18 13Q11 14 10 22Q9 14 2 13Q9 12 10 4ZM19 2V8M16 5H22',
  card: 'M5 5H19Q22 5 22 8V16Q22 19 19 19H5Q2 19 2 16V8Q2 5 5 5ZM2 10H22M6 15H10',
  wallet: 'M3 7L16 3Q18 3 18 5V7M5 7H19Q21 7 21 9V18Q21 20 19 20H5Q3 20 3 18V7M21 11H17A2.5 2.5 0 0 0 17 16H21',
  logout: 'M10 4H6Q3 4 3 7V17Q3 20 6 20H10M9 12H21L16 7M21 12L16 17',
  clock: 'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0M12 7V12L16 14',
  calendar: 'M6 5H18Q21 5 21 8V18Q21 21 18 21H6Q3 21 3 18V8Q3 5 6 5M3 10H21M8 3V7M16 3V7M8 15H10',
  edit: 'M4 16L16 4Q18 2 20 4Q22 6 20 8L8 20L3 21ZM14 6L18 10',
  send: 'M3 10L21 3L14 21L11 13L3 10ZM11 13L21 3',
  food: 'M4 3V9Q4 13 8 13Q12 13 12 9V3M8 3V21M19 3Q15 6 15 14H19M19 3V21',
  info: 'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0M12 11V16M12 7.5V7.6',
};
export type GlyphName = keyof typeof paths;
export function Glyph({
  name,
  color = colors.text,
  size = 22,
}: {
  name: GlyphName;
  color?: string;
  size?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path
        d={paths[name]}
        stroke={color}
        strokeWidth={1.95}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
