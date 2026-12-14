import { PlaceholderScreen } from '@/shared/ui/PlaceholderScreen';

export default function Route() {
  return (
    <PlaceholderScreen
      code="S12 · US-07"
      title="Sửa khoản chi"
      reads={['expense-db: splitInput + version']}
      writes={['PUT expenses/{e} (If-Match) — 412 → tải lại']}
      hooks={['useExpense', 'useUpdateExpense', 'previewSplits']}
    />
  );
}
