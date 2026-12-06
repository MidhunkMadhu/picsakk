// Composite each element once so overlapping letters, outlines, and shadows
// share the chosen opacity. A bounded working raster keeps large blurs responsive.
let buffer;
function blurPixels(ctx, width, height, radius) {
  const img = ctx.getImageData(0, 0, width, height);
  const bytes = img.data, a = new Float32Array(bytes.length), b = new Float32Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 4) {
    const alpha = bytes[i + 3] / 255;
    a[i] = bytes[i] * alpha;
    a[i + 1] = bytes[i + 1] * alpha;
    a[i + 2] = bytes[i + 2] * alpha;
    a[i + 3] = bytes[i + 3];
  }
  // Three separable box passes approximate a Gaussian. Clamp to outer pixels
  // so a blurred full-bleed photograph remains opaque along the canvas edge.
  const span = radius * 2 + 1;
  function pass(src, dst, horizontal) {
    const stride = horizontal ? 4 : width * 4;
    const lines = horizontal ? height : width, length = horizontal ? width : height;
    for (let line = 0; line < lines; line++) {
      const origin = horizontal ? line * width * 4 : line * 4;
      for (let channel = 0; channel < 4; channel++) {
        const start = origin + channel;
        let sum = src[start] * (radius + 1);
        for (let k = 1; k <= radius; k++) sum += src[start + Math.min(k, length - 1) * stride];
        for (let k = 0; k < length; k++) {
          dst[start + k * stride] = sum / span;
          sum += src[start + Math.min(k + radius + 1, length - 1) * stride] -
              src[start + Math.max(k - radius, 0) * stride];
        }
      }
    }
  }
  for (let i = 0; i < 3; i++) {
    pass(a, b, true);
    pass(b, a, false);
  }
  for (let i = 0; i < a.length; i += 4) {
    const alpha = a[i + 3], factor = alpha > 0 ? 255 / alpha : 0;
    bytes[i] = a[i] * factor;
    bytes[i + 1] = a[i + 1] * factor;
    bytes[i + 2] = a[i + 2] * factor;
    bytes[i + 3] = alpha;
  }
  ctx.putImageData(img, 0, 0);
}
export function composite(ctx, opacity, blur, draw) {
  if (opacity <= 0) return;
  const scale = ctx.getTransform().a;
  if (opacity >= 100 && !blur) {
    draw(ctx, scale);
    return;
  }
  if (!buffer) buffer = document.createElement('canvas');
  const width = ctx.canvas.width / scale, height = ctx.canvas.height / scale;
  const sampling = blur ? Math.min(scale, 1, 3 / blur, 1080 / Math.max(width, height)) : scale;
  const w = Math.max(1, Math.round(width * sampling)), h = Math.max(1, Math.round(height * sampling));
  if (buffer.width !== w) buffer.width = w;
  if (buffer.height !== h) buffer.height = h;
  const scratch = buffer.getContext('2d', {willReadFrequently: true});
  scratch.setTransform(1, 0, 0, 1, 0, 0);
  scratch.clearRect(0, 0, w, h);
  scratch.save();
  scratch.scale(w / width, h / height);
  try {
    draw(scratch, sampling);
  } catch (error) {
    buffer = null;
    throw error;
  }
  scratch.restore();
  if (blur) blurPixels(scratch, w, h, Math.max(1, Math.round(blur * sampling)));
  ctx.save();
  ctx.globalAlpha *= opacity / 100;
  ctx.drawImage(buffer, 0, 0, width, height);
  ctx.restore();
}
