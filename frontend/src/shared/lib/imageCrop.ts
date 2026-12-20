import type { Crop } from './imageUpload';

export function rotateCrop(crop: Crop, height: number): Crop {
  return {
    originX: height - crop.originY - crop.height,
    originY: crop.originX,
    width: crop.height,
    height: crop.width,
  };
}

export function dragCorner(
  crop: Crop, start: boolean, dx: number, dy: number, width: number, height: number, minSize: number,
): Crop {
  const right = crop.originX + crop.width;
  const bottom = crop.originY + crop.height;
  const minW = Math.min(width, minSize);
  const minH = Math.min(height, minSize);
  if (start) {
    const originX = Math.max(0, Math.min(right - minW, crop.originX + dx));
    const originY = Math.max(0, Math.min(bottom - minH, crop.originY + dy));
    return { originX, originY, width: right - originX, height: bottom - originY };
  }
  return {
    ...crop,
    width: Math.min(width - crop.originX, Math.max(minW, crop.width + dx)),
    height: Math.min(height - crop.originY, Math.max(minH, crop.height + dy)),
  };
}
