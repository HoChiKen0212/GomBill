import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { MenuButton } from '@/features/navigation/Sidebar';
import { useConfirmSignOut } from '@/features/auth/useConfirmSignOut';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Screen } from '@/shared/ui/Screen';
import { Row, ui } from '@/shared/ui/Kit';
import { useMe } from '@/features/profile/realtime/useMe';
import { Avatar } from '@/features/profile/components/Avatar';
import { useAuth } from '@/features/auth/AuthProvider';
import { Wash } from '@/shared/ui/Artwork';
import { Glyph } from '@/shared/ui/Glyph';
import { Tap, Reveal } from '@/shared/ui/Motion';
import { colors as c } from '@/shared/ui/theme';

export default function Profile() {
  const me = useMe(),
    { state } = useAuth(),
    inset = useSafeAreaInsets();
  const demo = state.status === 'demo',
    bank = me.data?.paymentAccount;
  const initials = me.data?.fullName
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((n) => n[0])
    .join('')
    .toUpperCase();
  const logout = useConfirmSignOut();
  return (
    <Screen>
      <View style={[ui.line, { marginTop: inset.top }]}>
        <MenuButton />
        <Text style={ui.heading}>Tài khoản</Text>
      </View>
      <View style={[ui.hero, { alignItems: 'center', gap: 7, paddingVertical: 25 }]}>
        <Wash dark />
        <View
          style={[
            ui.logo,
            { width: 75, height: 75, borderRadius: 40, borderWidth: 3, borderColor: 'white', marginBottom: 7 },
          ]}
        >
          <Avatar path={me.data?.avatarPath} size={69}>
            <Text style={ui.heading}>{initials || 'G'}</Text>
          </Avatar>
        </View>
        <Text style={[ui.amount, { fontSize: 23 }]}>{me.data?.fullName || 'GomBill'}</Text>
        <Text style={{ color: '#E9E6FF' }}>{me.data?.email || me.data?.phone}</Text>
      </View>
      {me.error && <Text style={ui.error}>Không tải được thông tin cá nhân.</Text>}
      <Reveal delay={85} style={{ gap: 12 }}>
        {!demo && (
          <Row icon="edit" title="Chỉnh sửa hồ sơ" detail="Họ tên, số điện thoại và ảnh đại diện"
            onPress={() => router.push('/settings/profile')} />
        )}
        {demo ? (
          <Row
            icon="sparkles"
            tint={c.peach}
            title="Bạn đang dùng bản demo"
            detail="Xem thử các nhóm, khoản chi và công nợ. Dữ liệu mẫu không phát sinh giao dịch thật."
          />
        ) : (
          <Row
            icon="card"
            tint={c.lime}
            title="Ngân hàng nhận tiền"
            detail={bank ? bank.bankShortName + ' •••• ' + bank.accountNumber.slice(-4) : 'Thiết lập VietQR'}
            onPress={() => router.push('/settings/bank')}
          />
        )}
        <Row
          icon="bell"
          tint={c.sky}
          title={demo ? 'Thông báo' : 'Cài đặt thông báo'}
          detail={demo ? 'Xem hoạt động trong các nhóm' : 'Nhắc nợ tự động và giờ yên lặng'}
          onPress={() => router.push(demo ? '/notifications' : '/settings/notifications')}
        />
        <Tap
          style={[
            ui.line,
            {
              justifyContent: 'center',
              minHeight: 52,
              marginTop: 7,
              borderRadius: 17,
              backgroundColor: '#FFE8EF',
            },
          ]}
          onPress={logout}
        >
          <Glyph name="logout" color={c.negative} size={19} />
          <Text style={[ui.bold, { color: c.negative }]}>Đăng xuất</Text>
        </Tap>
      </Reveal>
    </Screen>
  );
}
