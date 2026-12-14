import { PlaceholderScreen } from '@/shared/ui/PlaceholderScreen';

export default function Route() {
  return (
    <PlaceholderScreen
      code="S04 · US-01"
      title="Thiết lập ngân hàng (cho phép Để sau)"
      reads={['GET /v1/banks', 'identity-db/users/{uid}']}
      writes={['PUT /v1/me/payment-account']}
      hooks={['useBanks', 'usePutPaymentAccount', 'useMe']}
    />
  );
}
