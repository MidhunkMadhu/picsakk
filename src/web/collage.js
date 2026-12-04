// Slot edges are fractions of the collage frame, so resizing preserves the layout.
export const collageLayouts = ['Grid', 'Featured', 'Rows', 'Columns', 'Filmstrip', 'Mosaic', 'Pinwheel', 'Postcards', 'Freestyle'];
export function bounded(value, min, max, fallback) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}
export function normalizeCrop(value = {}) {
  const c = value.cropRect;
  const valid = c && [c.x,c.y,c.w,c.h].every(Number.isFinite) && c.x >= 0 && c.y >= 0 &&
      c.x < 1 && c.y < 1 && c.w > 0 && c.h > 0 && c.x+c.w <= 1.000001 && c.y+c.h <= 1.000001;
  return {
    cropRect: valid ? {x:c.x,y:c.y,w:Math.min(1-c.x,c.w),h:Math.min(1-c.y,c.h)} : null,
    zoom: bounded(value.zoom, 1, 8, 1),
    panX: bounded(value.panX, 0, 1, .5),
    panY: bounded(value.panY, 0, 1, .5)
  };
}
export const maxGridSide = 12;
export function validGrid(rows, columns) {
  return [rows, columns].every(n => Number.isInteger(n) && n >= 1 && n <= maxGridSide);
}
export function arrangeSlots(slots, layout, gridColumns) {
  const count = slots.length;
  const cols = layout === 'Grid' && gridColumns ? gridColumns : layout === 'Rows' ? 1 : layout === 'Columns' ? count : Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  for (let i = 0; i < count; i++) {
    let x, y, w, h;
    if (layout === 'Pinwheel' && count === 5) {
      [x, y, w, h] = [[0,0,2,1], [2,0,1,2], [1,2,2,1], [0,1,1,2], [1,1,1,1]][i].map(n => n / 3);
    } else if (layout === 'Filmstrip' && count > 1) {
      [x, y, w, h] = i ? [(i - 1) / (count - 1), .68, 1 / (count - 1), .32] : [0, 0, 1, .68];
    } else if (layout === 'Mosaic') {
      const row = Math.floor(i / 2), left = row % 2 ? .36 : .64;
      h = 1 / Math.ceil(count / 2);
      x = i % 2 ? left : 0;
      w = i % 2 ? 1 - left : i + 1 === count ? 1 : left;
      y = row * h;
    } else if (layout === 'Postcards' && count > 1) {
      const row = Math.floor(i / cols), edge = Math.min(cols, count - row * cols);
      w = 1 / (1 + .82 * (edge - 1));
      h = .83 / rows;
      x = (i % cols) * w * .82;
      y = (row + (i % 2 ? .16 : .01)) / rows;
    } else if (layout === 'Featured' && count > 1) {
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
    return {src: slot.src, x, y, w, h, ...normalizeCrop(slot),
      ...(typeof slot.cellId === 'string' ? {cellId: slot.cellId} : {})};
  });
  const grid = el.layout === 'Grid' && validGrid(el.gridRows, el.gridColumns) &&
      el.gridRows * el.gridColumns === slots.length ? {gridRows: el.gridRows, gridColumns: el.gridColumns} : {};
  return {slots, ...grid, ...(el.photoLayers === true ? {photoLayers: true} : {}), layout: collageLayouts.includes(el.layout) ? el.layout : 'Grid',
    gap: bounded(el.gap, 0, 100, 8), corner: bounded(el.corner, 0, 300, 0),
    frameColor: /^#[0-9a-f]{6}$/i.test(el.frameColor) ? el.frameColor : '#ffffff'};
}
export function slotRect(el, slot) {
  const w = slot.w * el.w, h = slot.h * el.h;
  const gap = Math.min(el.gap, w * .8, h * .8);
  return {x: slot.x * el.w + gap / 2, y: slot.y * el.h + gap / 2, w: w - gap, h: h - gap};
}
// A finished collage uses ordinary image layers. The cell ID reconnects each
// image to its layout even when objects are reordered, deleted or reloaded.
export function collageForEditing(slide, layout) {
  const model = structuredClone(layout);
  if (!layout.photoLayers) return model;
  const photos = new Map(slide.elements.filter(el => el.cellId).map(el => [el.cellId, el]));
  for (const slot of model.slots) {
    const photo = photos.get(slot.cellId);
    if (!photo) continue;
    Object.assign(slot, {src: photo.src}, normalizeCrop(photo));
    const frame = slotRect(layout, slot);
    const actual = {x: photo.x - layout.x, y: photo.y - layout.y, w: photo.w, h: photo.h};
    if (Object.keys(frame).some(k => Math.abs(frame[k] - actual[k]) > .01)) {
      slot.customFrame = {actual, x:slot.x, y:slot.y, w:slot.w, h:slot.h, gap:layout.gap};
    }
  }
  return model;
}
export function collagePhotoFrame(layout, slot) {
  const custom = slot.customFrame;
  if (slot.src && custom && custom.gap === layout.gap &&
      ['x','y','w','h'].every(k => slot[k] === custom[k])) return custom.actual;
  return slotRect(layout, slot);
}
export function updateCollageLayers(slide, layout, model) {
  const ids = new Set(layout.slots.map(slot => slot.cellId).filter(Boolean));
  const owned = slide.elements.filter(el => el.type === 'image' && ids.has(el.cellId));
  const byId = new Map(owned.map(photo => [photo.cellId, photo]));
  const kept = new Set();
  let insertion = slide.elements.indexOf(layout) + 1;
  for (const slot of model.slots) {
    if (!slot.cellId) slot.cellId = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');
    if (!slot.src) continue;
    let photo = byId.get(slot.cellId);
    if (!photo) {
      photo = {type:'image', cellId:slot.cellId, cover:true};
      slide.elements.splice(insertion, 0, photo);
    }
    const rect = collagePhotoFrame(model, slot);
    Object.assign(photo, rect, normalizeCrop(slot), {x: model.x + rect.x, y: model.y + rect.y,
      src: slot.src, corner: model.corner});
    kept.add(photo);
    insertion = slide.elements.indexOf(photo) + 1;
  }
  for (const photo of owned) {
    if (!kept.has(photo)) slide.elements.splice(slide.elements.indexOf(photo), 1);
  }
  for (const key of ['layout', 'gridRows', 'gridColumns', 'gap', 'corner', 'frameColor']) layout[key] = model[key];
  layout.photoLayers = true;
  layout.slots = model.slots.map(({cellId, x, y, w, h}) => ({cellId, x, y, w, h, src:''}));
}
export function photoRect(frame, image, crop, cover) {
  const c = crop.cropRect;
  const scale = (cover ? Math.max : Math.min)(frame.w / (image.width * (c?.w ?? 1)),
      frame.h / (image.height * (c?.h ?? 1))) * (crop.zoom ?? 1);
  const w = image.width * scale, h = image.height * scale;
  return {x:frame.x + (frame.w - w*(c?.w ?? 1))*(crop.panX ?? .5) - w*(c?.x ?? 0),
    y:frame.y + (frame.h - h*(c?.h ?? 1))*(crop.panY ?? .5) - h*(c?.y ?? 0), w, h};
}
export function drawPhoto(ctx, frame, image, crop, cover, radius = 0) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(frame.x, frame.y, frame.w, frame.h, Math.min(radius, frame.w / 2, frame.h / 2));
  ctx.clip();
  const r = photoRect(frame, image, crop, cover);
  const c = crop.cropRect;
  if (c) ctx.drawImage(image, c.x*image.width, c.y*image.height, c.w*image.width, c.h*image.height,
      r.x+c.x*r.w, r.y+c.y*r.h, c.w*r.w, c.h*r.h);
  else ctx.drawImage(image, r.x, r.y, r.w, r.h);
  ctx.restore();
}
export function drawCollage(ctx, el, pictures) {
  ctx.fillStyle = el.frameColor;
  ctx.fillRect(0, 0, el.w, el.h);
  el.slots.forEach((slot, i) => {
    const rect = slotRect(el, slot);
    if (pictures?.[i]) drawPhoto(ctx, rect, pictures[i], slot, true, el.corner);
    else {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(rect.x, rect.y, rect.w, rect.h, Math.min(el.corner, rect.w / 2, rect.h / 2));
      ctx.fill();
    }
  });
}
