import { File } from 'expo-file-system';
import { fetch as expoFetch } from 'expo/fetch';
import { launchImageLibraryAsync } from 'expo-image-picker';
import type { components } from '@/data/schema';

export type UploadImage = components['schemas']['UploadUrlRequest'] & { uri: string };

export async function pickUploadImage(): Promise<UploadImage | null> {
  const result = await launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
  const asset = result.assets?.[0];
  if (!asset) return null;
  const file = new File(asset.uri);
  const contentType = file.type || asset.mimeType;
  if (contentType !== 'image/jpeg' && contentType !== 'image/png' && contentType !== 'image/heic') {
    throw new Error('Chọn ảnh JPG, PNG hoặc HEIC.');
  }
  if (!file.size || file.size > 5 * 1024 * 1024) throw new Error('Ảnh phải có dung lượng tối đa 5 MB.');
  return { uri: asset.uri, contentType, sizeBytes: file.size };
}

export async function putImage(url: string, uri: string, contentType: UploadImage['contentType']) {
  const response = await expoFetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    body: new File(uri),
  });
  if (!response.ok) throw new Error('Không tải được ảnh lên. Hãy thử lại.');
}
