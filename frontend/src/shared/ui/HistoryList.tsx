import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { Row, ui } from './Kit';
import { RequestError } from './RequestError';
import { SavingButton } from './SavingButton';
import { LoadingState } from './States';
import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';

export function HistoryList<T>({ title, open, toggle, query, render }: {
  title: string;
  open: boolean;
  toggle: () => void;
  query: UseInfiniteQueryResult<InfiniteData<{ items: T[] }>>;
  render: (item: T) => ReactNode;
}) {
  const items = query.data?.pages.flatMap((p) => p.items);
  return (
    <View style={{ gap: 10 }}>
      <Row title={title} icon="clock" detail={open ? 'Thu gọn' : 'Xem lịch sử'}
        onPress={toggle} />
      {open && (
        <>
          {query.isLoading && <LoadingState />}
          {items?.length === 0 && <Text style={ui.note}>Chưa có lịch sử.</Text>}
          {items?.map(render)}
          <RequestError error={query.error} fallback="Không tải được lịch sử." />
          {(query.hasNextPage || query.isError) && (
            <SavingButton title={query.isError ? 'Thử lại' : 'Xem thêm'} variant="secondary"
              saving={query.isFetching} busyLabel="Đang tải…"
              onPress={() => {
                if (!query.isError || query.isFetchNextPageError) void query.fetchNextPage();
                else void query.refetch();
              }} />
          )}
        </>
      )}
    </View>
  );
}
