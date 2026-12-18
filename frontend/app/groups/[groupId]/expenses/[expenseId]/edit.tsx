import { useLocalSearchParams } from 'expo-router';

import { LoadingState, ErrorState } from '@/shared/ui/States';

import { useExpense } from '@/features/expenses/realtime/useExpenses';
import { AddExpenseScreen } from '@/features/expenses/screens/AddExpenseScreen';
export default function Edit() {
  const { groupId, expenseId } = useLocalSearchParams<{ groupId: string; expenseId: string }>();
  const exp = useExpense(groupId, expenseId);
  if (exp.loading) return <LoadingState />;
  return exp.data?.status === 'ACTIVE' ? (
    <AddExpenseScreen initial={exp.data} />
  ) : (
    <ErrorState message="Không tìm thấy khoản chi." />
  );
}
