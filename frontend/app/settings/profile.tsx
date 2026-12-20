import { useState } from 'react';
import { router } from 'expo-router';
import { Text } from 'react-native';
import { useDeleteAccount, useProfile, useUpdateProfile, useUploadAvatar } from '@/features/profile/api/useProfileCommands';
import type { UploadImage } from '@/shared/lib/imageUpload';
import { Screen } from '@/shared/ui/Screen';
import { Field, ui } from '@/shared/ui/Kit';
import { ImageField } from '@/shared/ui/ImageField';
import { Avatar } from '@/features/profile/components/Avatar';
import { imageMessages } from '@/i18n/vi';
import { RequestError } from '@/shared/ui/RequestError';
import { SavingButton } from '@/shared/ui/SavingButton';
import { LoadingState, ErrorState } from '@/shared/ui/States';
import { confirmAction } from '@/shared/ui/confirmAction';

export default function EditProfile() {
  const profile = useProfile();
  const update = useUpdateProfile();
  const upload = useUploadAvatar();
  const remove = useDeleteAccount();
  const [name, setName] = useState<string>();
  const [phone, setPhone] = useState<string>();
  const [picture, setPicture] = useState<UploadImage | null>();
  const [picking, setPicking] = useState(false);
  if (profile.isLoading) return <LoadingState />;
  if (!profile.data) return <ErrorState message="Không tải được hồ sơ." onRetry={() => void profile.refetch()} />;

  const fullName = name ?? profile.data.fullName;
  const number = phone ?? profile.data.phone ?? '';
  const valid = !number || /^0\d{9,10}$/.test(number);
  const busy = picking || update.isPending || upload.isPending || remove.isPending;
  const save = (avatarPath?: string | null) => update.mutate(
    { fullName: fullName.trim(), phone: number || null, avatarPath },
    { onSuccess: () => router.back() },
  );

  return (
    <Screen>
      <Field label="Họ và tên" value={fullName} maxLength={100} onChangeText={setName} editable={!busy} />
      <Field label="Số điện thoại" value={number} keyboardType="phone-pad" maxLength={11}
        onChangeText={setPhone} editable={!busy} />
      {!valid && <Text style={ui.error}>Nhập 10 hoặc 11 chữ số, bắt đầu bằng 0.</Text>}
      <ImageField title={imageMessages.avatar} existing={!!profile.data.avatarPath}
        value={picture} onChange={(image) => { upload.reset(); setPicture(image); }}
        onPickingChange={setPicking} busy={busy}
        preview={<Avatar path={profile.data.avatarPath} size={96}><Text style={ui.heading}>{fullName[0]}</Text></Avatar>} />
      <RequestError error={upload.error} fallback="Không tải được ảnh đại diện." />
      <RequestError error={update.error} />
      <SavingButton title="Lưu thay đổi" saving={update.isPending || upload.isPending}
        disabled={!valid || !fullName.trim() || busy}
        onPress={() => {
          if (picture) upload.mutate(picture, { onSuccess: (path) => save(path) });
          else save(picture);
        }} />
      <SavingButton title="Xóa tài khoản" variant="secondary" saving={remove.isPending} disabled={busy}
        onPress={() => confirmAction('Xóa vĩnh viễn tài khoản?',
          'Hồ sơ sẽ được ẩn danh và bạn sẽ mất quyền đăng nhập. Thao tác này không thể hoàn tác.',
          'Xóa tài khoản', () => remove.mutate())} />
      <RequestError error={remove.error} fallback="Không xóa được tài khoản." />
    </Screen>
  );
}
