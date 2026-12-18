import { useMutation } from '@tanstack/react-query';
import { api, unwrap } from '@/data/api';
import type { components } from '@/data/schema';

export function useBootstrapMe() {
  return useMutation({
    networkMode: 'always',
    mutationFn: (body: components['schemas']['BootstrapMeRequest']) => unwrap(api.POST('/v1/me:bootstrap', { body })),
  });
}
