import { useState } from 'react';
import { router } from 'expo-router';
import { Share, Text, View } from 'react-native';
import { Field, ui } from '@/shared/ui/Kit';
import { SavingButton } from '@/shared/ui/SavingButton';
import { latestMutationError } from '@/shared/lib/errors';
import { RequestError } from '@/shared/ui/RequestError';
import { confirmAction } from '@/shared/ui/confirmAction';
import { useCreateClaimLink, useRemoveMember, useUpdateMember } from '../api/useGroupCommands';
import type { GroupView } from '../realtime/useGroup';

export function MemberActions({ view, memberId }: { view: GroupView; memberId: string }) {
  const { id, version } = view.group;
  const member = view.group.members[memberId];
  const update = useUpdateMember(id, memberId);
  const remove = useRemoveMember(id, memberId);
  const claim = useCreateClaimLink(id, memberId);
  const [draft, edit] = useState<{ name: string; version: number }>();
  const [shareError, setShareError] = useState<unknown>();
  if (!member || member.status === 'REMOVED' || !view.isAdmin || view.readOnly) return null;

  const name = draft?.name ?? member.displayName;
  const busy = update.isPending || remove.isPending || claim.isPending;
  const promote = member.role !== 'ADMIN';
  const roleLabel = promote ? 'Cấp quyền quản trị' : 'Thu hồi quyền quản trị';
  return (
    <View style={[ui.card, { gap: 12 }]}>
      <Field label="Tên hiển thị" value={name} maxLength={50} editable={!busy}
        onChangeText={(value) => edit({ name: value, version: draft?.version ?? version })} />
      <SavingButton title="Lưu tên" saving={update.isPending}
        disabled={busy || !name.trim() || name.trim() === member.displayName}
        onPress={() => {
          setShareError(undefined);
          update.mutate({ displayName: name.trim(), version: draft?.version ?? version }, { onSuccess: () => edit(undefined) });
        }} />
      {!!draft && <SavingButton title="Hủy chỉnh sửa" variant="secondary" disabled={busy}
        onPress={() => { edit(undefined); setShareError(undefined); update.reset(); }} />}
      {member.status === 'GUEST' ? (
        <SavingButton title="Chia sẻ liên kết nhận hồ sơ" variant="secondary" icon="send"
          disabled={busy} saving={claim.isPending}
          onPress={() => {
            setShareError(undefined);
            claim.mutate(undefined, {
              onSuccess: ({ claimLink }) => {
                void Share.share({ message: claimLink }).catch(setShareError);
              },
            });
          }} />
      ) : memberId === view.myMemberId && view.isOnlyAdmin ? (
        <Text style={ui.note}>
          Nhóm cần ít nhất một quản trị viên. Hãy cấp quyền quản trị cho thành viên khác trước khi tự bỏ quyền.
        </Text>
      ) : (
        <SavingButton title={roleLabel} variant="secondary" disabled={busy || !!draft}
          onPress={() => confirmAction(roleLabel + '?', member.displayName, 'Xác nhận', () => {
            setShareError(undefined);
            update.mutate({ role: promote ? 'ADMIN' : 'MEMBER', version });
          })} />
      )}
      {memberId !== view.myMemberId && (
        <SavingButton title="Xóa khỏi nhóm" variant="secondary" disabled={busy} saving={remove.isPending}
          onPress={() => confirmAction('Xóa khỏi nhóm?', member.displayName + ' sẽ không còn trong nhóm.',
            'Xóa', () => {
              setShareError(undefined);
              remove.mutate(undefined, { onSuccess: () => router.back() });
            })} />
      )}
      <RequestError error={latestMutationError(update, remove, claim)} />
      <RequestError error={shareError} fallback="Không mở được trình chia sẻ." />
    </View>
  );
}
