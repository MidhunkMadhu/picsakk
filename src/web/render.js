import {hasStyledText, textSegments} from './text-runs.js';
import {drawCollage, drawPhoto} from './collage.js';
import {pageSize} from './dimensions.js';
import {drawBackground} from './backgrounds.js';
import {composite} from './effects.js';
import {languages, loadFaceSet, loadFont} from './font-catalog.js';
import {drawSticker} from './symbols.js';

const measure = document.createElement('canvas').getContext('2d');
const images = new Map();
const collageImages = new WeakMap();
const customFaces = new Set();
export function registerCustom(family) {
  customFaces.add(family);
}
// Match representative word heights in the installed fonts. Each matched face
// is scoped to its script so Latin glyphs in an Indic font cannot mask Lato.
const scriptData = [
  ['Malayalam','ml','U+0D00-0D7F','മലയാളം ഭാഷ അക്ഷരം വാക്കുകൾ കേരളം'],
  ['Devanagari','hi','U+0900-097F,U+A8E0-A8FF','हिन्दी भाषा भारत शब्द अक्षर'],
  ['Bengali','bn','U+0980-09FF','বাংলা ভাষা অক্ষর কথা মানুষ'],
  ['Gujarati','gu','U+0A80-0AFF','ગુજરાતી ભાષા અક્ષર શબ્દ ભારત'],
  ['Gurmukhi','pa','U+0A00-0A7F','ਪੰਜਾਬੀ ਭਾਸ਼ਾ ਅੱਖਰ ਸ਼ਬਦ ਲੋਕ'],
  ['Oriya','or','U+0B00-0B7F','ଓଡ଼ିଆ ଭାଷା ଅକ୍ଷର ଶବ୍ଦ ଲୋକ'],
  ['Tamil','ta','U+0B80-0BFF','தமிழ் மொழி எழுத்து மக்கள் சொல்'],
  ['Telugu','te','U+0C00-0C7F','తెలుగు భాష అక్షరం పదాలు ప్రజలు'],
  ['Kannada','kn','U+0C80-0CFF','ಕನ್ನಡ ಭಾಷೆ ಅಕ್ಷರ ಪದಗಳು ಜನರು'],
  ['Arabic','ur','U+0600-06FF,U+0750-077F,U+08A0-08FF,U+FB50-FDFF,U+FE70-FEFF','اردو زبان لفظ حروف لوگ'],
  ['Ol_Chiki','sat','U+1C50-1C7F','ᱥᱟᱱᱛᱟᱲᱤ ᱯᱟᱹᱨᱥᱤ ᱦᱚᱲ'],
  ['Meetei_Mayek','mni','U+AAE0-AAFF,U+ABC0-ABFF','ꯃꯤꯇꯩ ꯂꯣꯟ ꯃꯅꯤꯄꯨꯔ'],
  ['Latin','en','U+0000-024F,U+1E00-1EFF','English language letter people reading']
];
const scripts = scriptData.map(([script,id,range,sample]) => ({
  id, range, sample, pattern: new RegExp('\\p{Script=' + script + '}', 'u'),
  count: new RegExp('\\p{Script=' + script + '}', 'gu'),
  font: languages.find(l => l.id === id).fonts[0]
}));
const languageScripts = new Map(languages.map(l => [l.id, scripts.find(s => s.pattern.test(l.nativeName))]));
const matchesByFont = new Map();
for (const language of languages) {
  const script = languageScripts.get(language.id);
  if (script) matchesByFont.set(language.fonts[0], script);
}
function detectLanguage(text, preferred) {
  const letters = text.replace(/[^\p{L}]/gu, '');
  let winner = languageScripts.get(preferred), best = 0;
  for (const script of scripts) {
    const n = letters.match(script.count)?.length || 0;
    if (n > best || (n && n === best && script === languageScripts.get(preferred))) {
      winner = script;
      best = n;
    }
  }
  const id = !winner || winner === languageScripts.get(preferred) ? preferred : winner.id;
  return languages.find(l => l.id === id) || languages[0];
}
function sourceFamilies(slide) {
  const sample = [slide.title, slide.text, slide.style.signature].join(' ');
  return [...new Set([slide.style.family, ...scripts.filter(s => s.pattern.test(sample)).map(s => s.font)])];
}
const matchedName = name => 'Picsakk Matched ' + name;
const fontLoads = new Map(), fallbackScale = new Map();
function wordHeight(family, sample) {
  measure.font = '100px ' + JSON.stringify(family);
  const heights = sample.split(' ').map(word => {
    const m = measure.measureText(word);
    return m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  }).sort((a,b) => a-b);
  return heights[Math.floor(heights.length/2)];
}
function matchedFont(family) {
  if (!fontLoads.has(family)) {
    const pending = Promise.all([loadFont('Gayathri'), loadFont(family)]).then(() => {
      const script = matchesByFont.get(family), alias = matchedName(family);
      const ratio = wordHeight('Gayathri', matchesByFont.get('Gayathri').sample) / wordHeight(family, script.sample);
      const scale = Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
      const descriptors = {unicodeRange: script.range};
      if ('sizeAdjust' in FontFace.prototype) descriptors.sizeAdjust = (scale * 100) + '%';
      else fallbackScale.set(alias, scale);
      return loadFaceSet(family, alias, descriptors);
    }).catch(error => {fontLoads.delete(family); throw error;});
    fontLoads.set(family, pending);
  }
  return fontLoads.get(family);
}
export function families(slide) {
  const names = sourceFamilies(slide);
  return slide.style.autoTypography ? [...names.map(n => matchesByFont.has(n) ? matchedName(n) : n), names[0]] : names;
}
export function displaySize(size, names) {
  return size * (fallbackScale.get(names[0]) || 1);
}
function prepareFaces(slide) {
  return Promise.all(sourceFamilies(slide).filter(f => !customFaces.has(f)).map(f =>
    slide.style.autoTypography && matchesByFont.has(f) ? matchedFont(f) : loadFont(f)));
}
export async function prepare(slide) {
  await prepareFaces(slide);
  const [background, base, extra] = await Promise.all([
    loadImage(slide.style.backgroundImage),
    loadImage(slide.image), Promise.all((slide.elements || []).map(async el => {
      if (el.type === 'image') return loadImage(el.src);
      if (el.type === 'collage') {
        if (el.photoLayers) return null;
        // Applying a collage creates a new slot list. Reuse its decoded photos between edits.
        if (!collageImages.has(el.slots)) {
          const pending = Promise.all(el.slots.map(slot => loadImage(slot.src)));
          collageImages.set(el.slots, pending);
          pending.catch(() => collageImages.delete(el.slots));
        }
        return collageImages.get(el.slots);
      }
      if (el.type === 'text') {
        await prepareFaces({text:el.text, style:el});
        const fonts = new Set(el.runs?.map(r=>r.family).filter(Boolean));
        await Promise.all([...fonts].filter(f=>!customFaces.has(f)).map(f=>loadFont(f)));
      }
      return null;
    }))
  ]);
  return {background, base, extra};
}
function elementFamilies(el) {
  return families({text:el.text, style:el});
}
export function loadImage(src) {
  if (!src) return null;
  if (!images.has(src)) {
    const img = new Image();
    const ready = new Promise((resolve, reject) => {
      img.onload = () => resolve(img);
      img.onerror = () => reject(Error('The slide image could not be opened.'));
    });
    img.src = src.startsWith('data:') ? src : 'data:image/png;base64,' + src;
    if (images.size >= 32) images.delete(images.keys().next().value);
    images.set(src, ready);
    ready.catch(() => images.delete(src));
  }
  return images.get(src);
}
function face(names, px, bold) {
  return (bold ? 'bold ' : '') + displaySize(px, names) + 'px ' + names.map(n => JSON.stringify(n)).join(',') + ', sans-serif';
}
function wrap(line, width, locale, preserveSpaces) {
  if (!line) return [''];
  const pieces = line.match(/\S+|\s+/gu) || [];
  const rows = [];
  let current = '', spaces = '';
  for (const piece of pieces) {
    if (/^\s/u.test(piece)) {
      spaces += piece;
      continue;
    }
    if (current && measure.measureText(current + spaces + piece).width > width) {
      rows.push(current);
      current = '';
      spaces = '';
    }
    current += spaces;
    spaces = '';
    if (measure.measureText(piece).width <= width) {
      current += piece;
      continue;
    }
    const chars = new Intl.Segmenter(locale, {granularity: 'grapheme'}).segment(piece);
    for (const {segment} of chars) {
      if (current && measure.measureText(current + segment).width > width) {
        rows.push(current);
        current = '';
      }
      current += segment;
    }
  }
  rows.push(preserveSpaces ? current+spaces : current);
  return rows;
}
function block(text, style, names, width, title, locale, preserveLines = false) {
  const size = title ? Math.round(style.size * (style.title_scale || 1.3)) : style.size;
  const font = (style.italic ? 'italic ' : '') + face(names, size, title || style.bold);
  measure.canvas.lang = locale;
  measure.lang = locale;
  measure.font = font;
  const rows = [];
  let height = 0;
  const input = preserveLines ? text : text.trim();
  if (!input) return {rows, height, font};
  const paragraphs = preserveLines && style.paragraph_gap == null ? [input] :
      input.split(preserveLines ? /\n[ \t]*\n/ : /\n[ \t]*\n+/);
  for (const [p, para] of paragraphs.entries()) {
    if (p) height += style.paragraph_gap;
    for (const line of para.split('\n')) {
      const flow = wrap(line, width, locale, preserveLines);
      for (const [j, value] of flow.entries()) {
        const metrics = measure.measureText(value || 'M');
        const ascent = Math.max(size * .8, metrics.actualBoundingBoxAscent);
        const descent = Math.max(size * .2, metrics.actualBoundingBoxDescent);
        const advance = Math.max(size, ascent + descent) * style.line_height;
        rows.push({
          value,
          baseline: height + (advance - ascent - descent) / 2 + ascent,
          justify: j < flow.length - 1,
          tooWide: metrics.width > width + .25
        });
        height += advance;
      }
    }
  }
  return {rows, height, font};
}
function geometry(slide) {
  const page = pageSize(slide), s = slide.style, width = page.w - 2 * s.margin, names = families(slide);
  const title = block(slide.title, s, names, width, true, slide.lang);
  const body = block(slide.text, s, names, width, false, slide.lang);
  const picture = slide.image && s.image_mode === 'Above text' ? 388 : 0;
  const total = title.height + (title.height && body.height ? 24 : 0) + picture + body.height;
  const bottom = page.h - s.margin - (s.numbers || s.signature ? 48 : 0);
  const top = Number.isFinite(slide.startPercent) ? page.h * slide.startPercent / 100 : s.margin + (s.vertical === 'Center' ? Math.max(0, (bottom - s.margin - total) / 2) : 0);
  return {width, title, body, picture, top, bottom, total, names};
}
function inset(el) {
  return (el.padding || 0) + (el.borderWidth || 0) / 2;
}
export function styledText(el, style) {
  const resolved = {...el, ...style};
  if (style.family) resolved.autoTypography = false;
  const names = elementFamilies(resolved);
  const size = displaySize(resolved.size, names);
  return {
    size, color:resolved.color, underline:!!resolved.underline,
    family:names.map(n => JSON.stringify(n)).join(',') + ', sans-serif',
    weight:resolved.bold ? 'bold' : 'normal', slant:resolved.italic ? 'italic' : 'normal'
  };
}

export function textSpans(el) {
  const base = styledText(el, {});
  return textSegments(el).map(({start,end,style}) => {
    const span = document.createElement('span'), face = styledText(el, style);
    const baseline = style.baseline ?? el.baseline ?? 'baseline';
    span.textContent = el.text.slice(start,end);
    Object.assign(span.style, {
      fontFamily:face.family, fontSize:(face.size/base.size * (baseline === 'baseline' ? 1 : .75))+'em',
      verticalAlign:baseline, fontWeight:face.weight,
      fontStyle:face.slant, color:face.color, textDecoration:face.underline ? 'underline' : 'none'
    });
    return span;
  });
}

// Ask the browser to lay out mixed fonts together. DOM ranges retain visual
// positions for bidirectional text, wrapped words and script-specific shaping.
let richCache = new WeakMap();
document.fonts?.addEventListener?.('loadingdone', () => {richCache = new WeakMap();});
function richBlock(el) {
  const width = Math.max(1,el.w-2*inset(el));
  const signature = [el.text,width,el.family,el.size,el.color,el.bold,el.italic,el.underline,el.baseline,
    el.align,el.lineHeight,el.lang,el.autoTypography];
  const cached = richCache.get(el);
  if (cached && cached.runs === el.runs && signature.every((v,i)=>v===cached.signature[i])) return cached.block;
  const host = document.createElement('div'), base = styledText(el,{});
  host.lang = el.lang;
  host.dir = 'auto';
  Object.assign(host.style, {position:'fixed',left:'0',top:'0',visibility:'hidden',pointerEvents:'none',
    width:width+'px',whiteSpace:'pre-wrap',overflowWrap:'anywhere',lineHeight:String(el.lineHeight || 1.16),
    fontSize:base.size+'px',fontFamily:base.family,textAlign:el.align.toLowerCase(),margin:'0',padding:'0'});
  host.append(...textSpans(el));
  document.body.append(host);
  try {
    const origin = host.getBoundingClientRect(), rows = [], range = document.createRange();
    for (const span of host.children) {
      const node = span.firstChild, style = getComputedStyle(span), size = parseFloat(style.fontSize);
      const font = style.fontStyle+' '+style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
      measure.font = font;
      const metrics = measure.measureText('Mg');
      const ascent = metrics.fontBoundingBoxAscent ?? size*.8, descent = metrics.fontBoundingBoxDescent ?? size*.2;
      function capture(a,b) {
        range.setStart(node,a); range.setEnd(node,b);
        const rects = [...range.getClientRects()];
        if (!rects.length) return;
        if (rects.length > 1 && b-a>1) {
          const parts = [...new Intl.Segmenter(el.lang,{granularity:'grapheme'}).segment(node.data.slice(a,b))];
          if (parts.length>1) {
            const mid = a+parts[Math.floor(parts.length/2)].index;
            capture(a,mid); capture(mid,b); return;
          }
        }
        const rect=rects[0];
        rows.push({value:node.data.slice(a,b),x:rect.left-origin.left,width:rect.width,
          baseline:rect.top-origin.top+(rect.height-ascent-descent)/2+ascent,
          font,color:style.color,underline:span.style.textDecoration==='underline',size,
          tooWide:rect.width>width+.25});
      }
      for (const match of node.data.matchAll(/[^\s]+|[^\S\n]+/gu))
        capture(match.index,match.index+match[0].length);
    }
    const block = {rows,height:origin.height};
    richCache.set(el,{runs:el.runs,signature,block});
    return block;
  } finally {host.remove();}
}

function elementBlock(el) {
  if (hasStyledText(el)) return richBlock(el);
  return block(
      el.text, {
        size: el.size,
        bold: el.bold,
        italic: el.italic,
        line_height: el.lineHeight || 1.16,
        paragraph_gap: el.paragraphGap
      },
      elementFamilies(el), Math.max(1, el.w - 2 * inset(el)), false, el.lang, true);
}
export function textHeight(el) {
  return Math.ceil(elementBlock(el).height + 2 * inset(el) + 1);
}
export function elementFits(el) {
  if (el.type !== 'text') return true;
  const b = elementBlock(el);
  return b.height <= el.h - 2 * inset(el) + .5 && b.rows.every(r => !r.tooWide);
}
export function boxes(slide) {
  const g = geometry(slide), s = slide.style;
  const bodyY = g.top + g.title.height + (g.title.height && g.body.height ? 24 : 0) + g.picture;
  const flow = (key, y, h) => ({key, x: s.margin, y, w: g.width, h: Math.max(28, h)});
  const result = [];
  if (slide.title) result.push(flow('title', g.top, g.title.height));
  if (slide.text) result.push(flow('text', bodyY, g.body.height));
  if (s.signature)
    result.push(
        {key: 'signature', x: s.margin, y: pageSize(slide).h - s.margin - 31, w: g.width - (s.numbers ? 113 : 0), h: 35});
  if (slide.image && g.picture)
    result.push({key:'photo', type:'image', x:s.margin, y:bodyY-g.picture, w:g.width, h:360});
  return result.concat((slide.elements || []).map((el, i) => ({...el, key: i})));
}
// Detach automatic text into positioned boxes in a single undoable edit.
export function makeTextEditable(s, key) {
  const before = boxes(s), g = geometry(s), style = s.style, placed = [];
  let chosen = 0;
  for (const item of before.filter(b => typeof b.key === 'string' && b.key !== 'photo')) {
    const k = item.key, footer = k === 'signature', title = k === 'title';
    const size = footer ? 23 : title ? Math.round(style.size * style.title_scale) : style.size;
    if (k === key) chosen = placed.length;
    if (footer) {
      const metric = block(
          style.signature, {...style, size: 23, bold: false, line_height: 1}, g.names, item.w, false, s.lang);
      item.y = pageSize(s).h - style.margin - (metric.rows[0]?.baseline || 23);
    }
    placed.push({
      type: 'text',
      x: item.x,
      y: item.y,
      w: item.w,
      h: Math.min(pageSize(s).h - item.y, Math.max(36, item.h + 3)),
      text: footer ? style.signature : s[k],
      color: title ? style.accent : style.foreground,
      lang: s.lang,
      family: style.family,
      autoTypography: !!style.autoTypography,
      size,
      bold: title || (!footer && style.bold),
      align: footer ? 'Left' : style.align,
      lineHeight: footer ? 1 : style.line_height,
      paragraphGap: style.paragraph_gap
    });
  }
  if (s.image && style.image_mode === 'Above text') {
    if (key === 'photo') chosen = placed.length;
    placed.push({
      type: 'image',
      src: s.image.startsWith('data:') ? s.image : 'data:image/png;base64,' + s.image,
      x: style.margin,
      y: g.top + g.title.height + (g.title.height && g.body.height ? 24 : 0),
      w: g.width,
      h: 360,
      cropRect:s.photoCrop, zoom:style.photoZoom, panX:style.photoPanX, panY:style.photoPanY,
      opacity: style.photoOpacity ?? 100,
      blur: style.photoBlur || 0
    });
    s.image = '';
    delete s.photoCrop;
  }
  s.artStart = Math.max(g.top + g.total + 26, g.bottom - 435);
  s.elements.unshift(...placed);
  s.title = '';
  s.text = '';
  s.style.signature = '';
  return chosen;
}
// Use physical line origins for canvas text. The frame supplies the alignment
// and the canvas still shapes the complete line in its writing direction.
function lineLeft(align, width, advance, rtl) {
  if (align === 'Center') return (width - advance) / 2;
  return align === 'Right' || (align === 'Justify' && rtl) ? width - advance : 0;
}
function drawTextElement(ctx, el, scale, editing) {
  const pad = inset(el), width = Math.max(1, el.w - pad * 2);
  const border = el.borderWidth || 0, edge = border / 2;
  const shadow = () => {
    ctx.shadowColor = el.shadowColor || '#666666';
    ctx.shadowBlur = (el.shadowBlur ?? 12) * scale;
    ctx.shadowOffsetX = (el.shadowX ?? 6) * scale;
    ctx.shadowOffsetY = (el.shadowY ?? 6) * scale;
  };
  ctx.save();
  ctx.beginPath();
  const bw = Math.max(0, el.w - border), bh = Math.max(0, el.h - border);
  ctx.roundRect(edge, edge, bw, bh, Math.min(el.radius || 0, bw / 2, bh / 2));
  if (el.shadow === 'Box') shadow();
  if (el.fill) {
    ctx.save();
    ctx.globalAlpha *= (el.fillOpacity ?? 100) / 100;
    ctx.fillStyle = el.fill;
    ctx.fill();
    ctx.restore();
  }
  if (border) {
    ctx.lineWidth = border;
    ctx.strokeStyle = el.borderColor || '#202421';
    ctx.stroke();
  }
  ctx.restore();
  if (editing) return;
  const b = elementBlock(el);
  ctx.save();
  ctx.translate(pad, pad);
  ctx.lang = el.lang;
  if (b.font) ctx.font = b.font;
  ctx.fillStyle = el.color;
  const rtl = languages.find(l => l.id === el.lang)?.dir === 'rtl';
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = 'left';
  if (el.shadow === 'Text') shadow();
  for (const r of b.rows) {
    if (r.font) {
      ctx.font = r.font;
      ctx.fillStyle = r.color;
      write(r.value,r.x);
      if (r.underline) ctx.fillRect(r.x,r.baseline+Math.max(1,r.size*.08),r.width,Math.max(1,r.size*.055));
      continue;
    }
    let textWidth = ctx.measureText(r.value).width;
    const gaps = (r.value.match(/\s/gu) || []).length;
    const justify = el.align === 'Justify' && r.justify && gaps > 0;
    function write(text, at) {
      if (el.outlineWidth) {
        ctx.lineWidth = el.outlineWidth;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = el.outlineColor || '#202421';
        ctx.strokeText(text, at, r.baseline);
      }
      ctx.fillText(text, at, r.baseline);
    }
    if (justify && !('wordSpacing' in ctx)) {
      const words = r.value.split(/\s+/u), sizes = words.map(w => ctx.measureText(w).width);
      const space = (width - sizes.reduce((a, v) => a + v, 0)) / (words.length - 1);
      let at = rtl ? width : 0;
      words.forEach((w, i) => {
        write(w, rtl ? at - sizes[i] : at);
        at += (rtl ? -1 : 1) * (sizes[i] + space);
      });
      textWidth = width;
    } else {
      if (justify) {
        ctx.wordSpacing = Math.max(0, (width - textWidth) / gaps) + 'px';
        textWidth = width;
      }
      write(r.value, lineLeft(el.align, width, textWidth, rtl));
      if ('wordSpacing' in ctx) ctx.wordSpacing = '0px';
    }
    if (el.underline) {
      ctx.fillRect(lineLeft(el.align, width, textWidth, rtl),
          r.baseline + Math.max(1, el.size * .08), textWidth, Math.max(1, el.size * .055));
    }
  }
  ctx.restore();
}
export function fitElement(el) {
  if (el.type !== 'text' || elementFits(el)) return;
  const original = el.size, runs = el.runs;
  function scaleText(size) {
    el.size = size;
    if (runs) el.runs = runs.map(r=>r.size ? {...r,size:r.size*size/original} : r);
  }
  let lo = 0.1, hi = el.size;
  for (let i = 0; i < 36; i++) {
    const mid = (lo + hi) / 2;
    scaleText(mid);
    if (elementFits(el))
      lo = mid;
    else
      hi = mid;
  }
  scaleText(Math.max(.1, Math.floor(lo * 10) / 10));
}
export function fits(slide) {
  const g = geometry(slide);
  return (slide.elements || []).every(elementFits) && g.top + g.total <= g.bottom + .1 &&
      [...g.title.rows, ...g.body.rows].every(r => !r.tooWide);
}
function art(ctx, style, start, end) {
  const height = end - start;
  if (!style.art || height < 65) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, start, 1080, height);
  ctx.clip();
  ctx.translate(0, start);
  ctx.scale(1, height / 420);
  ctx.strokeStyle = style.accent;
  ctx.lineWidth = 1.9;
  if (style.art === 'wave') {
    for (let i = 0; i < 56; i++) {
      const n = i / 55;
      ctx.beginPath();
      ctx.moveTo(-100, 380 + i * 4.5);
      ctx.bezierCurveTo(170, 465 - i * 1.1, 220, 380 - i * 3.1, 380, 345 - i * 3);
      ctx.bezierCurveTo(570, 305 - i * 3, 590, 10 + i * .48, 764, 24 + i * 2.7);
      ctx.bezierCurveTo(
          920, 30 + i * 3.8, 1000, 250 + i * 4.1, 1175, 170 + i * 5 + Math.sin(n * Math.PI) * 20);
      ctx.stroke();
    }
  } else {
    ctx.translate(680, 335);
    ctx.rotate(-.27);
    for (let i = 0; i < 51; i++) {
      ctx.beginPath();
      ctx.ellipse(0, 0, 85 + i * 9, 45 + i * 4.8, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}
export function paintBackground(ctx, page, s, picture) {
  composite(ctx, s.backgroundOpacity ?? 100, s.backgroundBlur || 0, (back) => {
    if (picture) {
      drawPhoto(back, {x:0, y:0, w:page.w, h:page.h}, picture, {}, true);
      return;
    }
    back.save();
    back.scale(page.w / 1080, page.h / 1080);
    drawBackground(back, s.background_preset, s.background);
    back.restore();
  });
}

export function paint(canvas, slide, index, total, assets, editingText = null, omitFlowText = false) {
  try {
    paintSlide(canvas, slide, index, total, assets, editingText, omitFlowText);
  } catch (error) {
    // A failed layer may leave translations and clipping on the saved state stack.
    // Reset the bitmap and context before the next preview reuses this canvas.
    canvas.width = canvas.width;
    throw error;
  }
}
function paintSlide(canvas, slide, index, total, assets, editingText, omitFlowText) {
  const img = assets?.base;
  canvas.lang = slide.lang;
  const ctx = canvas.getContext('2d'), s = slide.style, g = geometry(slide);
  ctx.lang = slide.lang;
  ctx.save();
  const page = pageSize(slide);
  ctx.scale(canvas.width / page.w, canvas.height / page.h);
  ctx.clearRect(0, 0, page.w, page.h);
  paintBackground(ctx, page, s, assets?.background);
  const photoCrop = {cropRect:slide.photoCrop, zoom:s.photoZoom, panX:s.photoPanX, panY:s.photoPanY};
  if (img && s.image_mode === 'Watermark') {
    composite(ctx, (s.photoOpacity ?? 100) * s.image_opacity, s.photoBlur || 0, (photo) => {
      drawPhoto(photo, {x:0, y:0, w:page.w, h:page.h}, img, photoCrop, true);
    });
  }
  if (s.art)
    composite(ctx, assets?.background ? 100 : s.backgroundOpacity ?? 100, assets?.background ? 0 : s.backgroundBlur || 0, (back) => {
      back.save();
      back.scale(page.w / 1080, 1);
      art(back, s, slide.artStart ?? Math.max(g.top + g.total + 26, g.bottom - 435), g.bottom - 12);
      back.restore();
    });
  const rtl = languages.find(l => l.id === slide.lang)?.dir === 'rtl';
  const draw = (b, y, color) => {
    if (b.font) ctx.font = b.font;
    ctx.fillStyle = color;
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textAlign = 'left';
    for (const r of b.rows) {
      const words = r.value.trim().split(/\s+/u);
      if (s.align === 'Justify' && r.justify && words.length > 1) {
        // Native word spacing keeps the entire bidi line in one shaping operation.
        if ('wordSpacing' in ctx)
          ctx.wordSpacing =
              Math.max(0, (g.width - ctx.measureText(r.value).width) / (r.value.match(/\s/gu) || []).length) +
              'px';
      }
      const advance = ctx.measureText(r.value).width;
      ctx.fillText(r.value, s.margin + lineLeft(s.align, g.width, advance, rtl), y + r.baseline);
      if ('wordSpacing' in ctx) ctx.wordSpacing = '0px';
    }
  };
  ctx.save();
  ctx.beginPath();
  const clipTop = Math.min(s.margin, g.top);
  ctx.rect(s.margin, clipTop, g.width, g.bottom - clipTop);
  ctx.clip();
  let y = g.top;
  if (!omitFlowText) draw(g.title, y, s.accent);
  y += g.title.height + (g.title.height && g.body.height ? 24 : 0);
  if (img && g.picture) {
    composite(ctx, s.photoOpacity ?? 100, s.photoBlur || 0, photo =>
      drawPhoto(photo, {x:s.margin, y, w:g.width, h:360}, img, photoCrop, false));
    y += g.picture;
  }
  if (!omitFlowText) draw(g.body, y, s.foreground);
  ctx.restore();
  if (s.numbers || s.signature) {
    const baseline = page.h - s.margin;
    if (s.art) {
      ctx.strokeStyle = s.accent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(s.margin, baseline - 52);
      ctx.lineTo(page.w - s.margin, baseline - 52);
      ctx.stroke();
    }
    ctx.fillStyle = s.foreground;
    ctx.font = face(g.names, 23, false);
    ctx.textAlign = 'left';
    ctx.direction = rtl ? 'rtl' : 'ltr';
    if (!omitFlowText) ctx.fillText(s.signature, s.margin, baseline, g.width - (s.numbers ? 113 : 0));
    if (s.numbers) {
      ctx.direction = 'ltr';
      ctx.textAlign = 'right';
      ctx.fillText(
          String(index + 1).padStart(2, '0') + ' / ' + String(total).padStart(2, '0'), page.w - s.margin,
          baseline);
    }
  }
  for (const [i, el] of (slide.elements || []).entries()) {
    composite(ctx, el.opacity ?? 100, el.blur || 0, (ctx, scale) => {
      ctx.save();
      ctx.translate(el.x, el.y);
      if (el.rotation) {
        ctx.translate(el.w / 2, el.h / 2);
        ctx.rotate(el.rotation * Math.PI / 180);
        ctx.translate(-el.w / 2, -el.h / 2);
      }
      if (el.type !== 'image' && el.zoom > 1) {
        ctx.beginPath();
        ctx.rect(0, 0, el.w, el.h);
        ctx.clip();
        ctx.translate(el.w * (1 - el.zoom) * (el.panX ?? .5), el.h * (1 - el.zoom) * (el.panY ?? .5));
        ctx.scale(el.zoom, el.zoom);
      }
      if (el.type === 'sticker') {
        drawSticker(ctx, el.icon, 0, 0, el.w, el.h, el.color);
      } else if (el.type === 'collage') {
        drawCollage(ctx, el, assets?.extra[i]);
      } else if (el.type === 'image') {
        const image = assets?.extra[i];
        if (image) drawPhoto(ctx, {x:0, y:0, w:el.w, h:el.h}, image, el, el.cover, el.corner || 0);
      } else {
        drawTextElement(ctx, el, scale, i === editingText);
      }
      ctx.restore();
    });
  }
  ctx.restore();
}
export function paginate(source, template, separate = false, maxWords = Infinity, firstStart = NaN) {
  const slides = [];
  const sentences = new Intl.Segmenter(template.lang, {granularity:'sentence'});
  const shortTail = Math.min(3, Math.max(1, Math.floor(maxWords / 10)));
  const style = template.style;
  const make = text => {
    const lang = detectLanguage(text, template.lang);
    const align = ['Center','Justify'].includes(style.align) ? style.align : (lang.dir === 'rtl' ? 'Right' : 'Left');
    return {...template, startPercent: !slides.length && Number.isFinite(firstStart) ? firstStart : undefined, text, title:'', image:'', elements:[], lang:lang.id,
      style:{...style, autoTypography:true, family:lang.fonts[0], align}};
  };
  // Find the longest fitting prefix without repeatedly measuring the entire remaining document.
  function fittingPrefix(units, start, prefix) {
    const fitsCount = n => {
      const text = prefix + units.slice(start, start + n).join('').trimEnd();
      return (!Number.isFinite(maxWords) || (text.match(/\S+/gu) || []).length <= maxWords) && fits(make(text));
    };
    const remaining = units.length - start;
    let low = 0, high = 1;
    while (high < remaining && fitsCount(high)) {low = high; high = Math.min(remaining, high * 2);}
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (fitsCount(mid)) low = mid;
      else high = mid - 1;
    }
    return low;
  }
  for (const section of source.replace(/\r\n?/g, '\n').split(/^[ \t]*---[ \t]*$/m)) {
    let current = '';
    for (const para of section.split('\n').map(line => line.trim()).filter(Boolean)) {
      let tokens = para.match(/\S+\s*/gu) || [], start = 0;
      const lastSentence = sentences.segment(para).containing(para.length - 1);
      let sentenceStart = (para.slice(0, lastSentence.index).match(/\S+/gu) || []).length;
      while (start < tokens.length) {
        const prefix = current ? current + '\n\n' : '';
        let count = fittingPrefix(tokens, start, prefix);
        if (!count) {
          if (current) {slides.push(make(current)); current = ''; continue;}
          const [word] = tokens.slice(start, start + 1);
          const parts = Array.from(new Intl.Segmenter(template.lang, {granularity:'grapheme'}).segment(word), g => g.segment);
          if (parts.length === 1 && !slides.length && Number.isFinite(firstStart)) throw Error('There is too little space below the first-slide start. Choose a lower percentage or a smaller text size.');
          if (parts.length === 1) throw Error('A character exceeds this slide. Reduce the font size or margins.');
          sentenceStart = sentenceStart > start ? sentenceStart - start + parts.length - 1 : sentenceStart - start;
          tokens = [...parts, ...tokens.slice(start + 1)];
          start = 0;
          continue;
        }
        const remaining = tokens.length - start - count;
        if (remaining > 0 && remaining <= shortTail) {
          const rest = tokens.slice(start).join('').trimEnd();
          if (fits(make(prefix + rest))) {
            count += remaining;
          } else if (sentenceStart >= start && sentenceStart < start + count && (sentenceStart > start || current)) {
            const ending = tokens.slice(sentenceStart).join('').trimEnd();
            const before = (prefix + tokens.slice(start, sentenceStart).join('')).trimEnd();
            if (fits(make(before))) {
              slides.push(make(before));
              current = '';
              start = sentenceStart;
              if (!fits(make(ending))) continue;
              if (separate) slides.push(make(ending));
              else current = ending;
              break;
            }
          }
        }
        current = prefix + tokens.slice(start, start + count).join('').trimEnd();
        start += count;
        if (start < tokens.length || separate) {slides.push(make(current)); current = '';}
      }
    }
    if (current) slides.push(make(current));
  }
  return slides;
}
