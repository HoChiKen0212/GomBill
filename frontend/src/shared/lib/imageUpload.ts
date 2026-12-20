import { File } from 'expo-file-system';
import { fetch as expoFetch } from 'expo/fetch';
import { launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync } from 'expo-image-picker';
import { ImageManipulator, SaveFormat, type ImageRef } from 'expo-image-manipulator';
import { MAX_IMAGE_BYTES } from '@gombill/contracts';
import { imageMessages } from '@/i18n/vi';
import type { components } from '@/data/schema';

export type UploadImage = components['schemas']['UploadUrlRequest'] & { uri: string; width: number; height: number };
export type ImageSource = 'camera' | 'library';
export type Crop = { originX: number; originY: number; width: number; height: number };
export type ImageEdit = { rotation: number; crop: Crop };
const MAX_EDGE = 1600;

export class ImageError extends Error {
  constructor(readonly reason: 'cameraDenied' | 'processFailed' | 'tooLarge') {
    super(imageMessages[reason]);
  }
}

export async function prepareImage(uri: string, edit?: ImageEdit): Promise<UploadImage> {
  const context = ImageManipulator.manipulate(uri, { maxWidth: MAX_EDGE, maxHeight: MAX_EDGE });
  let image: ImageRef | undefined;
  try {
    if (edit) {
      if (edit.rotation) context.rotate(edit.rotation);
      context.crop(edit.crop);
    }
    image = await context.renderAsync();
    if (Math.max(image.width, image.height) > MAX_EDGE) {
      context.resize(image.width >= image.height ? { width: MAX_EDGE } : { height: MAX_EDGE });
      image.release();
      image = undefined;
      image = await context.renderAsync();
    }
    if (Math.min(image.width, image.height) < 1 || Math.max(image.width, image.height) > MAX_EDGE) {
      throw new ImageError('processFailed');
    }
    for (const compress of [0.7, 0.5]) {
      const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress });
      const file = new File(saved.uri);
      const sizeBytes = file.size;
      if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 1) throw new ImageError('processFailed');
      if (sizeBytes < MAX_IMAGE_BYTES) {
        return { uri: saved.uri, width: image.width, height: image.height, contentType: 'image/jpeg', sizeBytes };
      }
      file.delete();
    }
    throw new ImageError('tooLarge');
  } catch (error) {
    if (error instanceof ImageError) throw error;
    throw new ImageError('processFailed');
  } finally {
    image?.release();
    context.release();
  }
}

export async function pickUploadImage(source: ImageSource = 'library'): Promise<UploadImage | null> {
  if (source === 'camera' && !(await requestCameraPermissionsAsync()).granted) {
    throw new ImageError('cameraDenied');
  }
  const launch = source === 'camera' ? launchCameraAsync : launchImageLibraryAsync;
  const result = await launch({ mediaTypes: ['images'], quality: 1 });
  if (result.canceled) return null;
  const asset = result.assets?.[0];
  if (!asset?.uri) throw new ImageError('processFailed');
  return prepareImage(asset.uri);
}

export async function putImage(url: string, uri: string, contentType: UploadImage['contentType']) {
  const response = await expoFetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    body: new File(uri),
  });
  if (!response.ok) throw new Error(imageMessages.uploadFailed);
}
