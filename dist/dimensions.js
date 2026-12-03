// Layout uses 1080 units on the short edge, preserving the original square projects.
export function pageSize(slide = {}) {
  const width = slide.width ?? 2160, height = slide.height ?? 2160;
  const scale = 1080 / Math.min(width, height);
  return {width, height, w: width * scale, h: height * scale};
}
export function resizePage(slide, width, height) {
  const old = pageSize(slide);
  Object.assign(slide, {width, height});
  const next = pageSize(slide);
  for (const el of slide.elements) {
    const centerX = (el.x + el.w / 2) / old.w;
    const centerY = (el.y + el.h / 2) / old.h;
    const scale = Math.min(1, next.w / el.w, next.h / el.h);
    el.w *= scale;
    el.h *= scale;
    el.x = Math.max(0, Math.min(next.w - el.w, centerX * next.w - el.w / 2));
    el.y = Math.max(0, Math.min(next.h - el.h, centerY * next.h - el.h / 2));
  }
  if (Number.isFinite(slide.artStart)) slide.artStart *= next.h / old.h;
}
export function setPreviewSize(canvas, slide, edge) {
  const {width, height} = pageSize(slide);
  const scale = edge / Math.max(width, height);
  const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
}
