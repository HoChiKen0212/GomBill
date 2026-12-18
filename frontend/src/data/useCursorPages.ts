import { useInfiniteQuery } from '@tanstack/react-query';

export function useCursorPages<T extends { nextCursor: string | null }>(
  queryKey: readonly string[],
  enabled: boolean,
  load: (query: { cursor?: string; limit: number }, signal: AbortSignal) => Promise<T>,
) {
  return useInfiniteQuery({
    queryKey,
    enabled,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => load({ limit: 20, ...(pageParam ? { cursor: pageParam } : {}) }, signal),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}
