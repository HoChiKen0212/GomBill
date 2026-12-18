import { limit, orderBy, query, where } from 'firebase/firestore';
import { refs } from '@/data/refs';
import { useLiveDoc, useLiveQuery } from '@/data/realtime';
import { useDemo } from '@/features/auth/AuthProvider';

export const EXPENSE_PAGE_SIZE = 30;

/**
 * S09 Tab Chi tiêu: 30 khoản mới nhất, realtime (index có sẵn ở expense-db).
 * Tải thêm: tăng `pages` (đơn giản) hoặc chuyển sang `startAfter` khi danh sách dài.
 */
export function useExpenses(groupId: string, pages = 1) {
  const demo = useDemo();
  const sample = demo?.find(groupId);
  return useLiveQuery(
    query(
      refs.expenses(groupId),
      where('status', '==', 'ACTIVE'),
      orderBy('expenseDate', 'desc'),
      limit(EXPENSE_PAGE_SIZE * pages),
    ),
    [groupId, pages],
    demo ? (sample ? [sample.expense] : []) : undefined,
  );
}

/** S13 Chi tiết khoản chi */
export function useExpense(groupId: string, expenseId: string) {
  const demo = useDemo();
  const expense = demo?.find(groupId)?.expense;
  return useLiveDoc(
    refs.expense(groupId, expenseId),
    [groupId, expenseId],
    demo ? (expense?.id === expenseId ? expense : null) : undefined,
  );
}
