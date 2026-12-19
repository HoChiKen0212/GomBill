import { useState } from 'react';
import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { Field, Row, ui } from '@/shared/ui/Kit';
import { RequestError } from '@/shared/ui/RequestError';
import { SavingButton } from '@/shared/ui/SavingButton';
import { confirmAction } from '@/shared/ui/confirmAction';
import type { GroupView } from '../realtime/useGroup';
import { useArchiveGroup, useLeaveGroup, useUpdateGroup } from '../api/useGroupCommands';

export function GroupActions({ view }: { view: GroupView }) {
  const { id, name, version } = view.group;
  const rename = useUpdateGroup(id);
  const archive = useArchiveGroup(id);
  const leave = useLeaveGroup(id);
  const [draft, edit] = useState<{ name: string; version: number }>();
  const busy = rename.isPending || archive.isPending || leave.isPending;
  const done = () => router.replace('/');

  return (
    <View style={{ gap: 12 }}>
      {view.isAdmin && (
        <>
          <Row icon="edit" title={draft ? 'Hủy đổi tên' : 'Đổi tên nhóm'}
            onPress={() => {
              if (!busy) {
                rename.reset();
                edit(draft ? undefined : { name, version });
              }
            }}
          />
          {draft && (
            <View style={ui.card}>
              <Field label="Tên nhóm" value={draft.name} maxLength={80}
                onChangeText={(value) => edit({ ...draft, name: value })} />
              <SavingButton title="Lưu tên nhóm" saving={rename.isPending}
                disabled={busy || !draft.name.trim() || draft.name.trim() === name}
                onPress={() => rename.mutate({ name: draft.name.trim(), version: draft.version }, {
                  onSuccess: () => edit(undefined),
                })} />
              <RequestError error={rename.error} />
            </View>
          )}
          <SavingButton title="Lưu trữ nhóm" variant="secondary" icon="archive"
            disabled={busy} saving={archive.isPending}
            onPress={() => confirmAction('Lưu trữ nhóm?', 'Nhóm sẽ chuyển sang chỉ xem và mã mời sẽ hết hiệu lực.',
              'Lưu trữ', () => archive.mutate(undefined, { onSuccess: done }))} />
          <RequestError error={archive.error} />
        </>
      )}
      {view.mustTransferBeforeLeaving && (
        <Text style={ui.note}>
          Bạn là quản trị viên duy nhất. Hãy chọn một thành viên khác và cấp quyền quản trị trước khi rời nhóm.
        </Text>
      )}
      <SavingButton title="Rời nhóm" variant="secondary" icon="logout"
        disabled={busy || view.mustTransferBeforeLeaving} saving={leave.isPending}
        onPress={() => confirmAction('Rời nhóm?', 'Bạn sẽ mất quyền xem nhóm và các khoản chi.',
          'Rời nhóm', () => leave.mutate(undefined, { onSuccess: done }))} />
      <RequestError error={leave.error} />
    </View>
  );
}
