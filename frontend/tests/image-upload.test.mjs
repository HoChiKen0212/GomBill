import { beforeEach, expect, it, vi } from 'vitest';
import { MAX_IMAGE_BYTES } from '@gombill/contracts';
import { launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync } from 'expo-image-picker';
import { ImageManipulator } from 'expo-image-manipulator';
import { fetch as upload } from 'expo/fetch';
import { Linking } from 'react-native';
import { imageMessages as msg } from '@/i18n/vi';
import { pickUploadImage, prepareImage, putImage } from '@/shared/lib/imageUpload';
import { dragCorner, rotateCrop } from '@/shared/lib/imageCrop';
import { ImageField } from '@/shared/ui/ImageField';
import { Avatar } from '@/features/profile/components/Avatar';
import { useAvatarUrl } from '@/features/profile/api/useProfileCommands';

vi.mock('expo-image-picker', () => ({
  launchCameraAsync: vi.fn(), launchImageLibraryAsync: vi.fn(), requestCameraPermissionsAsync: vi.fn(),
}));
vi.mock('expo-image-manipulator', () => ({
  ImageManipulator: { manipulate: vi.fn() }, SaveFormat: { JPEG: 'jpeg' },
}));
vi.mock('expo-file-system', () => ({
  File: class {
    constructor(uri) { this.uri = uri; this.size = sizes.shift(); }
    delete() { deleted(this.uri); }
  },
}));
vi.mock('expo/fetch', () => ({ fetch: vi.fn() }));
vi.mock('react-native', () => ({
  View: 'View', Image: 'Image', Text: 'Text', Linking: { openSettings: vi.fn() },
}));
vi.mock('@/features/profile/api/useProfileCommands', () => ({ useAvatarUrl: vi.fn() }));
vi.mock('@/shared/ui/Kit', () => ({ ui: {} }));
vi.mock('@/shared/ui/ImageEditor', () => ({ ImageEditor: 'Editor' }));
vi.mock('@/shared/ui/SavingButton', () => ({ SavingButton: 'Button' }));
vi.mock('react', async (original) => ({
  ...await original(),
  useState(initial) {
    const index = cursor++;
    if (!(index in state)) state[index] = initial;
    return [state[index], (value) => { state[index] = value; }];
  },
  useRef: (current) => ({ current }),
}));

const deleted = vi.fn();
const picked = { canceled: false, assets: [{ uri: 'source.heic', width: 4032, height: 3024, fileSize: 12_000_000 }] };
const cancel = { canceled: true, assets: null };
let sizes, context, output, state, cursor;
beforeEach(() => {
  vi.resetAllMocks();
  sizes = [123456];
  state = [];
  cursor = 0;
  requestCameraPermissionsAsync.mockResolvedValue({ granted: true });
  launchCameraAsync.mockResolvedValue(picked);
  launchImageLibraryAsync.mockResolvedValue(picked);
  output = {
    width: 1600, height: 1200, release: vi.fn(),
    saveAsync: vi.fn().mockResolvedValue({ uri: 'compressed.jpg' }),
  };
  context = {
    resize: vi.fn(), rotate: vi.fn(), crop: vi.fn(), release: vi.fn(),
    renderAsync: vi.fn().mockResolvedValue(output),
  };
  ImageManipulator.manipulate.mockReturnValue(context);
});

it('chụp ảnh 12 MP, giới hạn kích thước khi giải mã và PUT đúng file JPEG đã nén', async () => {
  const image = await pickUploadImage('camera');
  expect(requestCameraPermissionsAsync).toHaveBeenCalledOnce();
  expect(launchCameraAsync).toHaveBeenCalledWith({ mediaTypes: ['images'], quality: 1 });
  expect(launchImageLibraryAsync).not.toHaveBeenCalled();
  expect(ImageManipulator.manipulate).toHaveBeenCalledWith('source.heic', { maxWidth: 1600, maxHeight: 1600 });
  expect(output.saveAsync).toHaveBeenCalledWith({ format: 'jpeg', compress: 0.7 });
  expect(image).toEqual({ uri: 'compressed.jpg', contentType: 'image/jpeg', sizeBytes: 123456, width: 1600, height: 1200 });
  upload.mockResolvedValue({ ok: true });
  await putImage('signed', image.uri, image.contentType);
  expect(upload).toHaveBeenCalledWith('signed', expect.objectContaining({
    method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: expect.objectContaining({ uri: 'compressed.jpg' }),
  }));
  expect(context.release).toHaveBeenCalledOnce();
  expect(output.release).toHaveBeenCalledOnce();
});

it.each([[4032, 3024, { width: 1600 }], [3024, 4032, { height: 1600 }]])(
  'thu nhỏ ảnh thư viện %i x %i theo cạnh dài, không xin quyền camera', async (width, height, resize) => {
    const release = vi.fn();
    context.renderAsync.mockResolvedValueOnce({ width, height, release });
    await pickUploadImage('library');
    expect(launchImageLibraryAsync).toHaveBeenCalledOnce();
    expect(requestCameraPermissionsAsync).not.toHaveBeenCalled();
    expect(context.resize).toHaveBeenCalledWith(resize);
    expect(release).toHaveBeenCalledOnce();
  },
);

it('không phóng to ảnh nhỏ và thử nén lại khi chạm đúng 5 MB', async () => {
  Object.assign(output, { width: 450, height: 600 });
  sizes = [MAX_IMAGE_BYTES, 350000];
  output.saveAsync.mockResolvedValueOnce({ uri: 'big.jpg' });
  const image = await pickUploadImage('library');
  expect(context.resize).not.toHaveBeenCalled();
  expect(deleted).toHaveBeenCalledWith('big.jpg');
  expect(output.saveAsync).toHaveBeenLastCalledWith({ format: 'jpeg', compress: 0.5 });
  expect(image.sizeBytes).toBe(350000);
});

it('chặn ảnh rỗng, quá dung lượng hoặc không giải mã được', async () => {
  sizes = [0, MAX_IMAGE_BYTES + 1, MAX_IMAGE_BYTES];
  await expect(prepareImage('empty')).rejects.toMatchObject({ reason: 'processFailed' });
  await expect(prepareImage('huge')).rejects.toMatchObject({ reason: 'tooLarge' });
  context.renderAsync.mockRejectedValueOnce(new Error('native error'));
  await expect(prepareImage('broken')).rejects.toMatchObject({ message: msg.processFailed });
  expect(context.release).toHaveBeenCalledTimes(3);
});

it('giới hạn khung cắt trong ảnh và giữ đúng vùng đã chọn khi xoay', async () => {
  const full = { originX: 0, originY: 0, width: 800, height: 600 };
  const top = dragCorner(full, true, 50, 100, 800, 600, 48);
  const crop = dragCorner(top, false, -120, 700, 800, 600, 48);
  expect(crop).toEqual({ originX: 50, originY: 100, width: 630, height: 500 });
  expect(dragCorner(crop, true, 900, 900, 800, 600, 48)).toMatchObject({ width: 48, height: 48 });
  const rotated = rotateCrop(crop, 600);
  expect(rotated).toEqual({ originX: 0, originY: 50, width: 500, height: 630 });
  await prepareImage('photo.jpg', { rotation: 90, crop: rotated });
  expect(context.rotate).toHaveBeenCalledWith(90);
  expect(context.rotate.mock.invocationCallOrder[0]).toBeLessThan(context.crop.mock.invocationCallOrder[0]);
  expect(context.crop).toHaveBeenCalledWith(rotated);
});

function field() {
  const onChange = vi.fn(), onPickingChange = vi.fn();
  function render() {
    cursor = 0;
    const root = ImageField({ value: { uri: 'old.jpg' }, onChange, onPickingChange, existing: true, busy: false });
    const nodes = [];
    function collect(node) {
      if (Array.isArray(node)) return node.forEach(collect);
      if (!node?.props) return;
      nodes.push(node);
      collect(node.props.children);
    }
    collect(root);
    return nodes;
  }
  const press = title => render().find(n => n.props.title === title).props.onPress();
  const idle = () => vi.waitFor(() => expect(onPickingChange).toHaveBeenLastCalledWith(false));
  return { onChange, render, press, idle };
}

it('từ chối camera vẫn mở được Cài đặt và chọn ảnh thư viện, không mất ảnh cũ', async () => {
  requestCameraPermissionsAsync.mockResolvedValue({ granted: false });
  Linking.openSettings.mockResolvedValue(undefined);
  const f = field();
  f.press(msg.camera);
  await f.idle();
  expect(f.render().some(n => n.props.children === msg.cameraDenied)).toBe(true);
  expect(launchCameraAsync).not.toHaveBeenCalled();
  expect(f.onChange).not.toHaveBeenCalled();
  f.press(msg.settings);
  expect(Linking.openSettings).toHaveBeenCalledOnce();
  f.press(msg.library);
  await f.idle();
  expect(f.onChange).toHaveBeenCalledWith(expect.objectContaining({ uri: 'compressed.jpg' }));
});

it('hủy chụp, chọn, sửa hoặc lỗi không thay ảnh, chỉ gỡ khi bấm Gỡ ảnh', async () => {
  launchCameraAsync.mockResolvedValue(cancel);
  launchImageLibraryAsync.mockResolvedValueOnce(cancel).mockRejectedValueOnce(new Error('native error'));
  const f = field();
  for (const label of [msg.camera, msg.library, msg.library]) {
    f.press(label);
    await f.idle();
  }
  expect(f.render().some(n => n.props.children === msg.pickFailed)).toBe(true);
  f.press(msg.edit);
  f.render().find(n => n.type === 'Editor').props.onCancel();
  expect(f.onChange).not.toHaveBeenCalled();
  expect(ImageManipulator.manipulate).not.toHaveBeenCalled();
  f.press(msg.remove);
  expect(f.onChange).toHaveBeenCalledWith(null);
});

it('avatar lỗi về chữ cái, tự đổi sang ảnh mới khi hồ sơ cập nhật', () => {
  const render = path => {
    cursor = 0;
    return Avatar({ path, size: 44, children: 'A' });
  };
  useAvatarUrl.mockReturnValue({ data: undefined });
  expect(render(null)).toBe('A');
  const refetch = vi.fn();
  useAvatarUrl.mockReturnValue({ data: { downloadUrl: 'url1', expiresAt: '2000-01-01' }, refetch });
  const avatar = render('path1');
  expect(avatar.props.source.uri).toBe('url1');
  avatar.props.onError();
  expect(refetch).toHaveBeenCalledOnce();
  expect(render('path1')).toBe('A');
  useAvatarUrl.mockReturnValue({ data: { downloadUrl: 'url2' } });
  expect(render('path2').props.source.uri).toBe('url2');
});
