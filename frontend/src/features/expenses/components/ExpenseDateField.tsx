import { useMemo, useState } from 'react';
import { Keyboard, StyleSheet, Text, View } from 'react-native';
import { formatDate, vietnamCalendarDay } from '@/shared/lib/date';
import { Glyph } from '@/shared/ui/Glyph';
import { ui } from '@/shared/ui/Kit';
import { Tap } from '@/shared/ui/Motion';
import { colors } from '@/shared/ui/theme';

const weekdays = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export function ExpenseDateField({ value, onChange }: { value: Date; onChange: (date: Date) => void }) {
  const [month, setMonth] = useState<Date | null>(null);
  const selected = useMemo(() => vietnamCalendarDay(value), [value]);
  const label = useMemo(() => formatDate(value), [value]);
  const year = (month ?? selected).getUTCFullYear();
  const index = (month ?? selected).getUTCMonth();
  const first = (new Date(Date.UTC(year, index, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
  const showMonth = (offset: number) => setMonth(new Date(Date.UTC(year, index + offset, 1)));
  const select = (day: Date) => {
    onChange(new Date(value.getTime() + (day.getTime() - selected.getTime())));
    setMonth(null);
  };

  return (
    <View style={{ gap: 8 }}>
      <Text style={ui.label}>Ngày chi</Text>
      <Tap
        style={[ui.line, ui.input]}
        accessibilityLabel={'Ngày chi ' + label}
        accessibilityState={{ expanded: !!month }}
        onPress={() => {
          Keyboard.dismiss();
          if (month) setMonth(null);
          else showMonth(0);
        }}
      >
        <Glyph name="calendar" color={colors.primary} />
        <Text style={[ui.bold, { flex: 1 }]}>{label}</Text>
        <Text style={ui.link}>{month ? 'Đóng' : 'Đổi ngày'}</Text>
      </Tap>
      {month && (
        <View style={ui.card}>
          <View style={[ui.line, { justifyContent: 'space-between' }]}>
            <Tap accessibilityLabel="Tháng trước" style={styles.arrow} onPress={() => showMonth(-1)}>
              <Glyph name="back" color={colors.primary} />
            </Tap>
            <Text style={ui.bold}>Tháng {index + 1}, {year}</Text>
            <Tap accessibilityLabel="Tháng sau" style={styles.arrow} onPress={() => showMonth(1)}>
              <Glyph name="arrowRight" color={colors.primary} />
            </Tap>
          </View>
          <View style={styles.grid}>
            {weekdays.map(label => <Text key={label} style={[ui.note, styles.weekday]}>{label}</Text>)}
            {Array.from({ length: first + days }, (_, pos) => {
              const day = pos - first + 1;
              if (day < 1) return <View key={pos} style={styles.cell} />;
              const date = new Date(Date.UTC(year, index, day));
              const active = date.getTime() === selected.getTime();
              return (
                <Tap key={pos} accessibilityLabel={day + '/' + (index + 1) + '/' + year}
                  accessibilityState={{ selected: active }} onPress={() => select(date)}
                  style={[styles.cell, active && styles.selected]}>
                  <Text style={[ui.label, active && { color: colors.surface }]}>{day}</Text>
                </Tap>
              );
            })}
          </View>
          <Tap style={styles.today} onPress={() => select(vietnamCalendarDay(new Date()))}>
            <Text style={ui.link}>Hôm nay</Text>
          </Tap>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: '14.28%', textAlign: 'center', marginBottom: 6 },
  cell: { width: '14.28%', minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  selected: { borderRadius: 16, backgroundColor: colors.primary },
  arrow: { padding: 11 },
  today: { alignItems: 'center', padding: 12, backgroundColor: colors.lavender, borderRadius: 14 },
});
