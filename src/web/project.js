import {normalizeRuns} from './text-runs.js';
import {normalizeCollage, normalizeCrop} from './collage.js';
import {pageSize} from './dimensions.js';
import {findBackground} from './backgrounds.js';
import {fontFiles, languages} from './font-catalog.js';
import {findItem} from './symbols.js';

const ml = () => languages.find(l => l.id === 'ml');
export const styleDefaults = {
  family: 'Gayathri',
  size: 38,
  margin: 80,
  line_height: 1.25,
  paragraph_gap: 27,
  foreground: '#202421',
  background: '#ffffff',
  background_preset: '',
  backgroundImage: '',
  backgroundOpacity: 100,
  backgroundBlur: 0,
  photoOpacity: 100,
  photoBlur: 0,
  photoZoom: 1,
  photoPanX: .5,
  photoPanY: .5,
  accent: '#3044bf',
  align: 'Left',
  vertical: 'Top',
  bold: false,
  signature: '',
  numbers: true,
  image_mode: 'Above text',
  image_opacity: .1,
  art: '',
  title_scale: 1.3
};
export const defaultProjectName = 'Untitled carousel';
export function displayProjectName(name) {
  return name.trim() === defaultProjectName ? '' : name;
}
export function blankProject(name = defaultProjectName, width = 2160, height = 2160) {
  return {
    version: 4,
    name,
    source: '',
    slides: [{
      width, height,
      title: '',
      text: '',
      lang: 'ml',
      image: '',
      elements: [],
      style: {...styleDefaults, family: ml().fonts[0], numbers: false}
    }]
  };
}
export function normalizeElements(rows, style, lang, customFamilies, warnings, page) {
  if (rows === undefined) return [];
  if (!Array.isArray(rows)) throw Error('A slide has invalid elements.');
  return rows.map(el => {
    if (!el || !['text', 'image', 'sticker', 'collage'].includes(el.type)) throw Error('Unknown slide element.');
    const clamp = (n, min, max, base) => Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : base;
    const minSide = el.type === 'image' && typeof el.cellId === 'string' ? .001 : 24;
    const w = clamp(el.w, minSide, page.w, 360), h = clamp(el.h, minSide, page.h, 120);
    const box = {
      type: el.type,
      ...normalizeCrop(el),
      rotation: clamp(el.rotation, -180, 180, 0),
      x: clamp(el.x, 0, page.w - w, 0),
      y: clamp(el.y, 0, page.h - h, 0),
      w,
      h,
      opacity: clamp(el.opacity, 0, 100, 100),
      blur: clamp(el.blur, 0, 40, 0)
    };
    if (typeof el.brandName === 'string' && el.brandName) box.brandName = el.brandName.slice(0, 255);
    if (el.type === 'collage') return {...box, ...normalizeCollage(el)};
    if (el.type === 'image') {
      if (typeof el.src !== 'string' ||
          !/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/.test(el.src))
        throw Error('An inserted image is invalid.');
      return {...box, src: el.src, cover: el.cover === true,
        ...(typeof el.cellId === 'string' ? {cellId:el.cellId} : {}),
        ...(Number.isFinite(el.corner) ? {corner:clamp(el.corner, 0, 300, 0)} : {})};
    }
    const color = /^#[0-9a-f]{6}$/i.test(el.color) ? el.color : style.foreground;
    if (el.type === 'sticker') {
      if (!findItem(el.icon)?.vector) throw Error('An inserted sticker is unavailable.');
      return {...box, color, icon: el.icon};
    }
    const language = languages.find(l => l.id === el.lang) || lang;
    const family = Object.hasOwn(fontFiles, el.family) || customFamilies.includes(el.family) ?
        el.family :
        language.fonts[0];
    if (el.family && family !== el.family)
      warnings.add('Replaced missing font ' + el.family + ' with ' + family + '.');
    const text = typeof el.text === 'string' ? el.text : '';
    const runs = normalizeRuns(text, el.runs, f => Object.hasOwn(fontFiles, f) || customFamilies.includes(f));
    const hex = (v, fallback) => /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;
    return {
      ...box,
      color,
      ...(['sub','super'].includes(el.baseline) ? {baseline:el.baseline} : {}),
      text, ...(runs.length ? {runs} : {}),
      lang: language.id,
      family,
      autoTypography: el.autoTypography === true,
      size: Number.isFinite(el.size) && el.size > 0 ? el.size : 48,
      bold: !!el.bold,
      italic: !!el.italic,
      underline: !!el.underline,
      align: ['Left', 'Center', 'Right', 'Justify'].includes(el.align) ? el.align : 'Left',
      fill: hex(el.fill, ''),
      fillOpacity: clamp(el.fillOpacity, 0, 100, 100),
      radius: clamp(el.radius, 0, 540, 0),
      padding: clamp(el.padding, 0, 300, 0),
      borderWidth: clamp(el.borderWidth, 0, 100, 0),
      borderColor: hex(el.borderColor, '#202421'),
      outlineWidth: clamp(el.outlineWidth, 0, 60, 0),
      outlineColor: hex(el.outlineColor, '#202421'),
      shadow: ['Text', 'Box'].includes(el.shadow) ? el.shadow : 'Off',
      shadowColor: hex(el.shadowColor, '#666666'),
      shadowBlur: clamp(el.shadowBlur, 0, 200, 12),
      shadowX: clamp(el.shadowX, -540, 540, 6),
      shadowY: clamp(el.shadowY, -540, 540, 6),
      lineHeight: clamp(el.lineHeight, 1, 2.5, 1.16),
      ...(Number.isFinite(el.paragraphGap) ? {paragraphGap: clamp(el.paragraphGap, 0, 350, 8)} : {})
    };
  });
}
const limits = {
  backgroundOpacity: [0, 100],
  backgroundBlur: [0, 40],
  photoOpacity: [0, 100],
  photoBlur: [0, 40],
  photoZoom: [1, 8],
  photoPanX: [0, 1],
  photoPanY: [0, 1],
  size: [16, 140],
  margin: [24, 200],
  line_height: [1, 2.5],
  paragraph_gap: [0, 350],
  image_opacity: [0, 1],
  title_scale: [1, 2.5]
};
export function openProject(data, customFamilies = []) {
  if (!data || ![1, 2, 3, 4].includes(data.version) || !Array.isArray(data.slides) || !data.slides.length)
    throw Error('Choose a Picsakk JSON project containing at least one slide.');
  const warnings = new Set();
  const page = pageSize(data.version === 4 ? data.slides[0] || {} : {});
  if (![page.width, page.height].every(n => Number.isInteger(n) && n >= 64 && n <= 4096))
    throw Error('Slide dimensions must be between 64 and 4096 pixels.');
  const slides = data.slides.map(row => {
    if (!row || typeof row.text !== 'string' || (row.title != null && typeof row.title !== 'string'))
      throw Error('A slide has invalid text.');
    const raw = row.style || {}, style = {...styleDefaults};
    const lang =
        languages.find(l => l.id === row.lang) || languages.find(l => l.fonts.includes(raw.family)) || ml();
    for (const [key, [min, max]] of Object.entries(limits)) {
      if (typeof raw[key] === 'number' && Number.isFinite(raw[key]))
        style[key] = Math.max(min, Math.min(max, raw[key]));
    }
    for (const key of ['background', 'foreground', 'accent'])
      if (/^#[0-9a-f]{6}$/i.test(raw[key])) style[key] = raw[key];
    for (const key of ['numbers', 'bold'])
      if (typeof raw[key] === 'boolean') style[key] = raw[key];
    for (const [key, allowed] of Object.entries({
           art: ['', 'wave', 'orbit'],
           align: ['Left', 'Center', 'Right', 'Justify'],
           vertical: ['Top', 'Center'],
           image_mode: ['Above text', 'Watermark']
         }))
      if (allowed.includes(raw[key])) style[key] = raw[key];
    style.autoTypography = raw.autoTypography === true;
    if (raw.backgroundImage) {
      if (typeof raw.backgroundImage !== 'string' || !/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/.test(raw.backgroundImage))
        throw Error('A slide contains an unsupported background picture.');
      style.backgroundImage = raw.backgroundImage;
    } else {
      style.background_preset = findBackground(raw.background_preset)?.id || '';
    }
    style.signature = typeof raw.signature === 'string' ? raw.signature : '';
    style.family =
        raw.family && (Object.hasOwn(fontFiles, raw.family) || customFamilies.includes(raw.family)) ?
        raw.family :
        lang.fonts[0];
    if (raw.family && raw.family !== style.family)
      warnings.add('Replaced missing font ' + raw.family + ' with ' + style.family + '.');
    let image = row.image || '';
    if (typeof image !== 'string' ||
        (image && !/^(?:data:image\/(?:png|jpeg|webp|gif);base64,)?[\w+/=\s]+$/.test(image)))
      throw Error('A slide contains an unsupported image.');
    return {
      width: page.width, height: page.height,
      lang: lang.id,
      ...(Number.isFinite(row.startPercent) ? {startPercent: Math.max(0, Math.min(100, row.startPercent))} : {}),
      title: row.title || '',
      text: row.text,
      image,
      photoCrop: image ? normalizeCrop({cropRect:row.photoCrop}).cropRect : null,
      style,
      elements: normalizeElements(row.elements, style, lang, customFamilies, warnings, page),
      ...(Number.isFinite(row.artStart) ? {artStart: Math.max(0, Math.min(page.h, row.artStart))} : {})
    };
  });
  return {
    project: {
      version: 4,
      name: typeof data.name === 'string' ? (data.name.trim() ? data.name : defaultProjectName) : 'Imported carousel',
      source: typeof data.source === 'string' ? data.source : '',
      slides
    },
    warning: [...warnings].join(' ')
  };
}
const crcTable = Uint32Array.from({length: 256}, (_, i) => {
  let n = i;
  for (let bit = 0; bit < 8; bit++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
export async function makeZip(files) {
  const blocks = [], directory = [];
  let offset = 0, dirSize = 0;
  function header(length, magic) {
    const data = new Uint8Array(length);
    const v = new DataView(data.buffer);
    v.setUint32(0, magic, true);
    return [data, (i, n) => v.setUint16(i, n, true), (i, n) => v.setUint32(i, n, true)];
  }
  for (const [filename, blob] of files) {
    const bytes = new Uint8Array(await blob.arrayBuffer()), name = new TextEncoder().encode(filename);
    let crc = 0xffffffff;
    for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
    crc = (crc ^ 0xffffffff) >>> 0;
    const [local, l16, l32] = header(30, 0x04034b50);
    l16(4, 20);
    l16(12, 33);
    l32(14, crc);
    l32(18, bytes.length);
    l32(22, bytes.length);
    l16(26, name.length);
    blocks.push(local, name, blob);
    const [central, c16, c32] = header(46, 0x02014b50);
    c16(4, 20);
    c16(6, 20);
    c16(14, 33);
    c32(16, crc);
    c32(20, bytes.length);
    c32(24, bytes.length);
    c16(28, name.length);
    c32(42, offset);
    directory.push(central, name);
    dirSize += central.length + name.length;
    offset += local.length + name.length + bytes.length;
    if (offset > 0xffffffff || files.length > 65535)
      throw Error('The export exceeds the ZIP format limit. Export smaller projects.');
  }
  const [end, e16, e32] = header(22, 0x06054b50);
  e16(8, files.length);
  e16(10, files.length);
  e32(12, dirSize);
  e32(16, offset);
  return new Blob([...blocks, ...directory, end], {type: 'application/zip'});
}
