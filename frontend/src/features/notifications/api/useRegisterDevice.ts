import { useEffect } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { randomUUID } from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import { useMutation } from '@tanstack/react-query';
import { api, unwrap } from '@/data/api';

/**
 * Push (docs/04 mục 3): xin quyền → Expo push token → PUT /v1/devices/{installationId}.
 * `installationId` là UUID sinh một lần cho mỗi lần cài app, lưu ở AsyncStorage.
 */
const INSTALLATION_KEY = 'gombill.installationId';

export async function getInstallationId(): Promise<string> {
  const existing = await AsyncStorage.getItem(INSTALLATION_KEY);
  if (existing) return existing;
  const id = randomUUID();
  await AsyncStorage.setItem(INSTALLATION_KEY, id);
  return id;
}

async function registerThisDevice(): Promise<'registered' | 'denied' | 'unsupported'> {
  // Bản sideload (Apple ID miễn phí) không có quyền push — xem app.config.ts / FE-05
  if (!Device.isDevice || Constants.expoConfig?.extra?.sideload === true) return 'unsupported';
  const { status } = await Notifications.requestPermissionsAsync();
  if (status !== 'granted') return 'denied';
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  const { data: expoPushToken } = await Notifications.getExpoPushTokenAsync({ projectId });
  const installationId = await getInstallationId();
  await unwrap(
    api.PUT('/v1/devices/{installationId}', {
      params: { path: { installationId } },
      body: {
        expoPushToken,
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
        appVersion: Constants.expoConfig?.version ?? '0.0.0',
      },
    }),
  );
  return 'registered';
}

/** Gọi khi đăng xuất (AuthProvider.signOut) */
export async function unregisterThisDevice(): Promise<void> {
  const installationId = await getInstallationId();
  await unwrap(api.DELETE('/v1/devices/{installationId}', { params: { path: { installationId } } }));
}

/** Đặt ở layout sau đăng nhập: đăng ký một lần mỗi phiên */
export function useRegisterDevice(enabled: boolean) {
  const mutation = useMutation({ mutationFn: registerThisDevice });
  useEffect(() => {
    if (enabled) mutation.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);
  return mutation;
}
