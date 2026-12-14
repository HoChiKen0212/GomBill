import { PlaceholderScreen } from '@/shared/ui/PlaceholderScreen';

export default function Route() {
  return (
    <PlaceholderScreen
      code="S13 · US-07"
      title="Chi tiết khoản chi"
      reads={['expense-db/groups/{g}/expenses/{e}', '.../history', 'GET receipts/{id}:download-url']}
      writes={['DELETE expenses/{e} (If-Match)']}
      hooks={['useExpense', 'useDeleteExpense', 'useGroup']}
    />
  );
}
