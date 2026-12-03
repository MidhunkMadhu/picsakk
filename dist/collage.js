// Slot edges are fractions of the collage frame, so resizing preserves the layout.
export const collageLayouts = ['Grid', 'Featured', 'Rows', 'Columns', 'Freestyle'];
export function bounded(value, min, max, fallback) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}
export function normalizeCrop(value = {}) {
  return {
    zoom: bounded(value.zoom, 1, 8, 1),
    panX: bounded(value.panX, 0, 1, .5),
    panY: bounded(value.panY, 0, 1, .5)
  };
}
export function arrangeSlots(slots, layout) {
  const count = slots.length;
  const cols = layout === 'Rows' ? 1 : layout === 'Columns' ? count : Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  for (let i = 0; i < count; i++) {
    let x, y, w, h;
    if (layout === 'Featured' && count > 1) {
      const across = Math.ceil(Math.sqrt((count - 1) / 2));
      const row = Math.floor((i - 1) / across);
      h = i ? 1 / Math.ceil((count - 1) / across) : 1;
      w = i ? .45 / Math.min(across, count - 1 - row * across) : .55;
      x = i ? .55 + ((i - 1) % across) * w : 0;
      y = i ? row * h : 0;
    } else {
      const row = Math.floor(i / cols);
      w = 1 / Math.min(cols, count - row * cols);
      h = 1 / rows;
      x = (i % cols) * w;
      y = row * h;
      if (layout === 'Freestyle') {
        x += w * .04; y += h * .04; w *= .92; h *= .92;
      }
    }
    Object.assign(slots[i], {x, y, w, h});
  }
}
export function normalizeCollage(el) {
  if (!Array.isArray(el.slots) || !el.slots.length) throw Error('A collage needs at least one photo slot.');
  const slots = el.slots.map(slot => {
    if (!slot || typeof slot.src !== 'string' ||
        (slot.src && !/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/.test(slot.src)))
      throw Error('A collage photo is invalid.');
    const {x, y, w, h} = slot;
    if (![x, y, w, h].every(Number.isFinite) || x < 0 || y < 0 || w <= 0 || h <= 0 ||
        x + w > 1.000001 || y + h > 1.000001) throw Error('A collage slot is outside its frame.');
    return {src: slot.src, x, y, w, h, ...normalizeCrop(slot)};
  });
  return {slots, layout: collageLayouts.includes(el.layout) ? el.layout : 'Grid',
    gap: bounded(el.gap, 0, 100, 8), corner: bounded(el.corner, 0, 300, 0),
    frameColor: /^#[0-9a-f]{6}$/i.test(el.frameColor) ? el.frameColor : '#ffffff'};
}
export function slotRect(el, slot) {
  const w = slot.w * el.w, h = slot.h * el.h;
  const gap = Math.min(el.gap, w * .8, h * .8);
  return {x: slot.x * el.w + gap / 2, y: slot.y * el.h + gap / 2, w: w - gap, h: h - gap};
}
export function photoRect(frame, image, crop, cover) {
  const scale = (cover ? Math.max : Math.min)(frame.w / image.width, frame.h / image.height) * (crop.zoom ?? 1);
  const w = image.width * scale, h = image.height * scale;
  return {x: frame.x + (frame.w - w) * (crop.panX ?? .5), y: frame.y + (frame.h - h) * (crop.panY ?? .5), w, h};
}
export function drawPhoto(ctx, frame, image, crop, cover, radius = 0) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(frame.x, frame.y, frame.w, frame.h, Math.min(radius, frame.w / 2, frame.h / 2));
  ctx.clip();
  const r = photoRect(frame, image, crop, cover);
  ctx.drawImage(image, r.x, r.y, r.w, r.h);
  ctx.restore();
}
export function drawCollage(ctx, el, pictures) {
  ctx.fillStyle = el.frameColor;
  ctx.fillRect(0, 0, el.w, el.h);
  el.slots.forEach((slot, i) => {
    if (pictures?.[i]) drawPhoto(ctx, slotRect(el, slot), pictures[i], slot, true, el.corner);
  });
}
