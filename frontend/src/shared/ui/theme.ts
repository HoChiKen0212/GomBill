/** Token tối thiểu (FE-03 mục 3). Bạn FE thay bằng design system thật khi có Figma. */
export const colors = {
  positive: '#1B873F', // sắp nhận
  negative: '#C62828', // đang nợ
  neutral: '#5F6368',
  pending: '#B26A00', // đang chờ xác nhận
  primary: '#0B6BCB',
  background: '#FFFFFF',
  surface: '#F5F6F8',
  text: '#1F1F1F',
  textMuted: '#5F6368',
  border: '#E0E3E7',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
export const radius = { sm: 6, md: 10, lg: 16 } as const;
