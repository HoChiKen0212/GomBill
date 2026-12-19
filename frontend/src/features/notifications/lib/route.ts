import type { Href } from 'expo-router';
import type { InboxDoc } from '@/data/models';

export function routeForNotification(
  type: InboxDoc['type'] | (string & {}),
  data: Record<string, string | undefined>,
): Href {
  const { groupId, expenseId, settlementId } = data;
  if (!groupId) return '/notifications';
  switch (type) {
    case 'EXPENSE_CREATED':
    case 'EXPENSE_UPDATED':
    case 'EXPENSE_DELETED':
      return expenseId
        ? { pathname: '/groups/[groupId]/expenses/[expenseId]', params: { groupId, expenseId } }
        : { pathname: '/groups/[groupId]', params: { groupId } };
    case 'SETTLEMENT_REQUESTED':
    case 'SETTLEMENT_AWAITING_CONFIRM':
    case 'SETTLEMENT_REJECTED':
    case 'SETTLEMENT_CANCELLED':
      return settlementId
        ? { pathname: '/groups/[groupId]/settlements/[settlementId]', params: { groupId, settlementId } }
        : { pathname: '/groups/[groupId]', params: { groupId, tab: 'balances' } };
    case 'SETTLEMENT_CONFIRMED':
    case 'REMINDER':
      return { pathname: '/groups/[groupId]', params: { groupId, tab: 'balances' } };
    case 'MEMBER_ADDED':
      return { pathname: '/groups/[groupId]', params: { groupId } };
    default:
      return { pathname: '/groups/[groupId]', params: { groupId } };
  }
}
