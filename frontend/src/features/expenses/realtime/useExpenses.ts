import { limit, orderBy, query, where } from 'firebase/firestore';
import { refs } from '@/data/refs';
import { useLiveDoc, useLiveQuery } from '@/data/realtime';

export const EXPENSE_PAGE_SIZE = 30;

/**
 * S09 Tab Chi tiêu: 30 khoản mới nhất, realtime (index có sẵn ở expense-db).
 * Tải thêm: tăng `pages` (đơn giản) hoặc chuyển sang `startAfter` khi danh sách dài.
 */
export function useExpenses(groupId: string, pages = 1) {
  return useLiveQuery(
    query(
      refs.expenses(groupId),
      where('status', '==', 'ACTIVE'),
      orderBy('expenseDate', 'desc'),
      limit(EXPENSE_PAGE_SIZE * pages),
    ),
    [groupId, pages],
  );
}

/** S13 Chi tiết khoản chi */
export function useExpense(groupId: string, expenseId: string) {
  return useLiveDoc(refs.expense(groupId, expenseId), [groupId, expenseId]);
}
