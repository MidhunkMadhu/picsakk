import {pageSize} from './dimensions.js';
import {backgrounds, drawBackground} from './backgrounds.js';
import {attachBrandLibrary} from './brand.js';
import {fillLanguageMenu, languages} from './font-catalog.js';
import {displaySize, families, boxes, fitElement, loadImage, makeTextEditable, textHeight} from './render.js';
import {drawSticker, findItem, library} from './symbols.js';

const $ = id => document.getElementById(id);
const clamp = (v, min, max) => Math.round(Math.max(min, Math.min(v, max)));
function position(el, b, page) {
  Object.assign(el.style, {
    left: 100 * b.x / page.w + '%',
    top: 100 * b.y / page.h + '%',
    width: 100 * b.w / page.w + '%',
    height: 100 * b.h / page.h + '%',
    transform: 'rotate(' + (b.rotation || 0) + 'deg)'
  });
}
export function attachSurface(
    {current, edited, previewGesture, render, dialog, readFile, tab, status, sync, customNames, slides, changed}) {
  let selected = null, inline = null, drag = null, copiedStyle = null, placing = false, frame = 0, lastTap = null;
  const layer = $('hit-layer'), editor = $('inline-text');
  const obj = () => typeof selected === 'number' ? current().elements[selected] : null;
  const label = el => el.brandName ||
      (el.type === 'sticker'  ? findItem(el.icon).name :
           el.type === 'text' ? 'Text box' :
                                'Image');
  const textValue = (s, k) => typeof k === 'number' ? s.elements[k].text :
      k === 'signature'                             ? s.style.signature :
                                                      s[k];
  function endEdit() {
    inline = null;
    editor.hidden = true;
  }
  const effects = {
    italic: false,
    underline: false,
    rotation: 0,
    fill: '#ffffff',
    radius: 0,
    borderWidth: 0,
    borderColor: '#202421',
    padding: 0,
    outlineWidth: 0,
    outlineColor: '#202421',
    shadow: 'Off',
    shadowColor: '#666666',
    shadowBlur: 12,
    shadowX: 6,
    shadowY: 6
  };
  const adjustments = {opacity: [100, '%'], blur: [0, 'px'], fillOpacity: [100, '%']};
  function inspector() {
    const el = obj();
    $('selection-pane').hidden = !el;
    $('settings-tabs').hidden = $('settings-heading').hidden = !!el;
    if (el) $('inspector').hidden = false;
    if (!el) return;
    $('text-pane').hidden = $('style-pane').hidden = true;
    $('selected-name').textContent = label(el);
    for (const [key, [defaultValue, unit]] of Object.entries(adjustments)) {
      const range = $('layer-' + key);
      range.value = el[key] ?? defaultValue;
      $('layer-' + key + '-value').value = range.value + ' ' + unit;
    }
    const isText = el.type === 'text';
    for (const id of ['layer-text-label', 'layer-type', 'layer-size-label', 'layer-format', 'layer-fit'])
      $(id).hidden = !isText;
    $('layer-color-label').hidden = el.type === 'image';
    for (const id of ['x', 'y', 'w', 'h', 'color', 'size', 'align', 'text']) {
      if (el[id] !== undefined) $('layer-' + id).value = el[id];
    }
    $('layer-w').max = pageSize(current()).w;
    $('layer-h').max = pageSize(current()).h;
    $('edit-words').hidden = !isText;
    $('layer-bold').checked = !!el.bold;
    $('text-effects').hidden = !isText;
    if (isText) {
      $('paste-style').disabled = !copiedStyle;
      $('layer-filled').checked = !!el.fill;
      for (const [key, fallback] of Object.entries(effects)) {
        const control = $('layer-' + key);
        if (control.type === 'checkbox')
          control.checked = !!el[key];
        else
          control.value = key === 'fill' ? (el.fill || fallback) : (el[key] ?? fallback);
      }
    }
    if (isText) {
      fillLanguageMenu($('layer-lang'), el.lang);
      const language = languages.find(l => l.id === el.lang);
      const fonts = [...new Set([...language.fonts, ...customNames, el.family])];
      $('layer-family').replaceChildren(...fonts.map(f => new Option(f, f)));
      $('layer-family').value = el.family;
    }
    $('layer-back').disabled = selected === 0;
    $('layer-front').disabled = selected === current().elements.length - 1;
  }
  function select(key) {
    endEdit();
    selected = key;
    $('inspector').hidden = key === null;
    tab(true);
    inspector();
    drawHits();
  }
  function reset() {
    endEdit();
    selected = null;
    drag = lastTap = null;
    cancelPlacement();
    cancelAnimationFrame(frame);
    frame = 0;
    $('inspector').hidden = $('selection-pane').hidden = true;
    $('settings-heading').hidden = $('settings-tabs').hidden = false;
  }
  function drawHits() {
    const s = current(), all = boxes(s);
    const describe = b => typeof b.key === 'string' ?
        ({text: 'Slide text', title: 'Slide title', signature: 'Signature'})[b.key] :
        (b.type === 'text' ? ('Text · ' + (b.text.trim().slice(0, 32) || 'Empty box')) : label(b)) +
            (b.opacity === 0 ? ' · 0%' : '');
    const page = pageSize(s);
    // Keep focus and pointer targets stable while objects move or text changes.
    const existing = new Map([...layer.children].map(node => [node.dataset.key, node]));
    for (const [index, b] of all.entries()) {
      const key = String(b.key), isText = typeof b.key === 'string' || b.type === 'text';
      const el = existing.get(key) || document.createElement('button');
      existing.delete(key);
      el.dataset.key = key;
      el.className = 'hit movable' + (isText ? ' text-hit' : '') + (selected === b.key ? ' active' : '');
      el.setAttribute('aria-label', 'Select ' + describe(b));
      position(el, b, page);
      if (el !== layer.children[index]) layer.insertBefore(el, layer.children[index] || null);
      if (selected !== b.key) el.replaceChildren();
      else if (!el.childElementCount) {
        for (const corner of ['nw', 'ne', 'sw', 'se']) {
          const grip = document.createElement('span');
          grip.className = 'resize-grip ' + corner;
          grip.dataset.corner = corner;
          el.append(grip);
        }
      }
    }
    for (const node of existing.values()) node.remove();
    if (inline !== null) {
      const b = all.find(b => b.key === inline);
      if (!b) return;
      const el = typeof inline === 'number' ? s.elements[inline] : null;
      const size = el?.size ??
          (inline === 'title'         ? s.style.size * s.style.title_scale :
               inline === 'signature' ? 23 :
                                        s.style.size);
      position(editor, b, page);
      const names = families(el ? {text: el.text, style: el} : s);
      editor.style.fontSize = Math.max(12, displaySize(size, names) * layer.clientWidth / page.w) + 'px';
      editor.style.fontFamily = names.map(name => JSON.stringify(name)).join(',') + ', sans-serif';
      editor.style.fontWeight = el?.bold || inline === 'title' ? 'bold' : 'normal';
      editor.style.fontStyle = el?.italic ? 'italic' : 'normal';
      editor.style.textDecoration = el?.underline ? 'underline' : 'none';
      editor.style.textAlign = (el?.align || s.style.align).toLowerCase();
    }
  }
  function startText(key, selectAll = false) {
    if (typeof key === 'string') {
      key = makeTextEditable(current(), key);
      sync();
      edited();
    }
    select(key);
    inline = key;
    editor.value = textValue(current(), key);
    editor.hidden = false;
    editor.lang = obj()?.lang || current().lang;
    drawHits();
    editor.focus({preventScroll: true});
    if (selectAll)
      editor.select();
    else
      editor.setSelectionRange(editor.value.length, editor.value.length);
  }
  editor.oninput = () => {
    if (inline === null) return;
    const el = obj();
    el.text = editor.value;
    el.h = Math.max(el.h, Math.min(pageSize(current()).h - el.y, textHeight(el)));
    $('layer-text').value = editor.value;
    edited(editor);
  };
  editor.onblur = () => {
    endEdit();
    drawHits();
  };
  editor.onkeydown = e => {
    if (e.isComposing) return;
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
      e.preventDefault();
      editor.blur();
    }
  };
  const decode = button => /^\d+$/.test(button.dataset.key) ? Number(button.dataset.key) : button.dataset.key;
  function cancelPlacement() {
    placing = false;
    layer.classList.remove('placing');
    $('insert-text').setAttribute('aria-pressed', 'false');
    $('place-hint').hidden = true;
  }
  function placeAt(x, y) {
    cancelPlacement();
    const page = pageSize(current()), el = textBox('');
    el.x = clamp(x, 0, page.w - 24);
    el.y = clamp(y, 0, page.h - 24);
    el.w = Math.min(el.w, page.w - el.x);
    el.h = Math.min(Math.ceil(el.size * 2.2), page.h - el.y);
    append(el);
    startText(selected);
  }
  function editableKey(key) {
    if (typeof key === 'number') return key;
    const index = makeTextEditable(current(), key);
    sync();
    edited();
    return index;
  }
  layer.onpointerdown = e => {
    if (e.button !== 0 || !e.isPrimary || drag) return;
    const rect = layer.getBoundingClientRect(), page = pageSize(current());
    if (placing) {
      e.preventDefault();
      placeAt((e.clientX - rect.left) * page.w / rect.width, (e.clientY - rect.top) * page.h / rect.height);
      return;
    }
    const hit = e.target.closest('.hit');
    if (!hit) {
      lastTap = null;
      select(null);
      return;
    }
    e.preventDefault();
    const corner = e.target.dataset.corner, key = editableKey(decode(hit));
    select(key);
    drag = {key, corner, original: {...obj()}, slide: current(), rect, page, id: e.pointerId,
            x: e.clientX, y: e.clientY, moved: false};
    layer.setPointerCapture(e.pointerId);
  };
  function drawGesture() {
    frame = 0;
    if (!drag) return;
    position(layer.querySelector('.active'), obj(), drag.page);
    previewGesture();
  }
  function moveGesture(e) {
    if (!drag || drag.id !== e.pointerId || current() !== drag.slide) return;
    const dx = (e.clientX - drag.x) * drag.page.w / drag.rect.width;
    const dy = (e.clientY - drag.y) * drag.page.h / drag.rect.height;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 3) return;
    drag.moved = true;
    const base = drag.original, el = obj(), {w, h} = drag.page, corner = drag.corner;
    if (corner) {
      const sx = corner.endsWith('e') ? 1 : -1, sy = corner.startsWith('s') ? 1 : -1;
      const theta = (base.rotation || 0) * Math.PI / 180, cos = Math.cos(theta), sin = Math.sin(theta);
      el.w = clamp(base.w + sx * (dx * cos + dy * sin), 24, w);
      el.h = clamp(base.h + sy * (dy * cos - dx * sin), 24, h);
      const ox = sx * (el.w - base.w) / 2, oy = sy * (el.h - base.h) / 2;
      el.x = clamp(base.x + (base.w - el.w) / 2 + ox * cos - oy * sin, 0, w - el.w);
      el.y = clamp(base.y + (base.h - el.h) / 2 + ox * sin + oy * cos, 0, h - el.h);
    } else {
      el.x = clamp(base.x + dx, 0, w - el.w);
      el.y = clamp(base.y + dy, 0, h - el.h);
    }
    if (!frame) frame = requestAnimationFrame(drawGesture);
  }
  layer.onpointermove = moveGesture;
  function finishGesture(e, canceled) {
    if (!drag || drag.id !== e.pointerId) return;
    if (!canceled) moveGesture(e);
    const d = drag;
    drag = null;
    cancelAnimationFrame(frame);
    frame = 0;
    if (layer.hasPointerCapture(e.pointerId)) layer.releasePointerCapture(e.pointerId);
    if (d.moved) {
      lastTap = null;
      if (canceled) Object.assign(obj(), d.original);
      inspector();
      drawHits();
      if (canceled) render(); else edited();
    } else if (!canceled && !d.corner && obj()?.type === 'text') {
      const now = performance.now();
      if (lastTap?.key === d.key && now - lastTap.time < 420 && Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<12) {
        lastTap = null;
        startText(d.key);
      } else lastTap = {key: d.key, time: now, x: e.clientX, y: e.clientY};
    }
  }
  layer.onpointerup = e => finishGesture(e, false);
  layer.onpointercancel = e => finishGesture(e, true);
  layer.onclick = e => {
    const hit = e.target.closest('.hit');
    if (hit && e.detail === 0) {
      const key = editableKey(decode(hit));
      if (selected === key && obj()?.type === 'text') startText(key);
      else select(key);
      if (inline === null) layer.querySelector('.active')?.focus({preventScroll: true});
    }
  };
  document.addEventListener('keydown', e => {
    if (!placing) return;
    if (e.key === 'Escape') {cancelPlacement(); $('insert-text').focus();}
    if (e.key === 'Enter' && e.target === layer) {
      e.preventDefault();
      const p = pageSize(current());
      placeAt(p.w / 2, p.h / 2);
    }
  });
  function append(el) {
    cancelPlacement();
    current().elements.push(el);
    select(current().elements.length - 1);
    edited();
  }
  function textBox(text = 'Your text', symbol = false) {
    const s = current(), size = symbol ? 85 : s.style.size;
    return {
      type: 'text',
      x: (pageSize(s).w - (symbol ? 330 : 760)) / 2,
      y: (pageSize(s).h - (symbol ? 210 : 245)) / 2,
      w: symbol ? 330 : 760,
      h: symbol ? 210 : 245,
      text,
      size,
      color: s.style.foreground,
      family: s.style.family,
      autoTypography: !!s.style.autoTypography,
      lang: s.lang,
      bold: false,
      align: s.style.align === 'Justify' ? 'Left' : s.style.align
    };
  }
  attachBrandLibrary({
    dialog,
    status,
    insert: (asset, picture, all) => {
      let el;
      if (picture) {
        const size = asset.kind === 'Watermark' ? 360 : 235, k = size / Math.max(picture.w, picture.h);
        const w = clamp(picture.w * k, 24, 1080), h = clamp(picture.h * k, 24, 1080);
        el = {
          type: 'image',
          src: picture.src,
          w,
          h,
          x: pageSize(current()).w - w - 55,
          y: pageSize(current()).h - h - 55,
          opacity: asset.kind === 'Watermark' ? 35 : 100,
          brandName: asset.name
        };
      } else {
        el = {...textBox(asset.text), x: 65, y: 875, w: 840, h: 135, size: 38, brandName: asset.name};
      }
      for (const row of all ? slides() : [current()]) row.elements.push({...el});
      select(current().elements.length - 1);
      changed();
      render(all);
      status(asset.kind + ' inserted on ' + (all ? 'every slide.' : 'this slide.'));
    }
  });
  $('insert-text').onclick = () => {
    if (placing) {cancelPlacement(); return;}
    select(null);
    placing = true;
    layer.classList.add('placing');
    $('place-hint').hidden = false;
    $('insert-text').setAttribute('aria-pressed', 'true');
    layer.focus({preventScroll: true});
  };
  $('insert-image').onclick = () => $('insert-image-file').click();
  $('insert-image-file').onchange = async e => {
    const f = e.target.files[0], s = current();
    e.target.value = '';
    if (!f) return;
    try {
      if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) throw Error('Choose a PNG, JPEG, WebP or GIF.');
      const src = await readFile(f), img = await loadImage(src);
      if (current() !== s) return;
      const scale = 560 / Math.max(img.width, img.height), w = clamp(img.width * scale, 24, 1080),
            h = clamp(img.height * scale, 24, 1080);
      append({type: 'image', src, w, h, x: Math.round((pageSize(s).w - w) / 2), y: Math.round((pageSize(s).h - h) / 2)});
    } catch (error) {
      status(error.message, true);
    }
  };
  $('background-tool').onclick = () => {
    endEdit();
    dialog(
        'Slide background',
        '<label>Collection<select id="bg-collection"></select></label><div id="bg-grid" aria-label="Background presets"></div><div class="pair"><label>Custom solid color<input id="bg-custom" type="color"></label><button id="bg-use-custom">Use custom color</button></div><div class="fx-pair"><label class="fx-control">Opacity <output id="bg-alpha-value"></output><input type="range" id="bg-alpha" min="0" max="100"></label><label class="fx-control">Blur <output id="bg-blur-value"></output><input type="range" id="bg-blur" min="0" max="40"></label></div><div class="pair"><button id="bg-effects">Apply adjustments</button><button id="bg-transparent">Transparent background</button></div><label class="check"><input type="checkbox" id="bg-everywhere">Apply to every slide</label>');
    const s = current(), picker = $('bg-collection'), grid = $('bg-grid');
    $('bg-custom').value = s.style.background;
    const alpha = $('bg-alpha'), blur = $('bg-blur');
    alpha.value = s.style.backgroundOpacity ?? 100;
    blur.value = s.style.backgroundBlur || 0;
    function values() {
      $('bg-alpha-value').value = alpha.value + ' %';
      $('bg-blur-value').value = blur.value + ' px';
    }
    alpha.oninput = blur.oninput = values;
    values();
    picker.replaceChildren(
        new Option('All backgrounds', ''),
        ...[...new Set(backgrounds.map(p => p.group))].map(group => new Option(group, group)));
    function apply(id, color, name) {
      const all = $('bg-everywhere').checked;
      for (const row of all ? slides() : [s]) {
        row.style.background_preset = id;
        row.style.background = color;
        row.style.backgroundOpacity = +alpha.value;
        row.style.backgroundBlur = +blur.value;
      }
      sync();
      inspector();
      $('dialog').close();
      changed();
      render(all);
      status(name + ' background applied to ' + (all ? 'all slides.' : 'this slide.'));
    }
    function refresh() {
      grid.replaceChildren(...backgrounds.filter(p => !picker.value || p.group === picker.value).map(p => {
        const button = document.createElement('button'), c = document.createElement('canvas');
        c.width = 180;
        c.height = 100;
        const ctx = c.getContext('2d');
        ctx.scale(c.width / 1080, c.height / 1080);
        drawBackground(ctx, p.id, p.color);
        button.append(c, document.createTextNode(p.name));
        button.setAttribute(
            'aria-pressed',
            String(
                s.style.background_preset === p.id ||
                (!s.style.background_preset && p.group === backgrounds[0].group &&
                 s.style.background.toLowerCase() === p.color.toLowerCase())));
        button.onclick = () => apply(p.id, p.color, p.name);
        return button;
      }));
    }
    picker.onchange = refresh;
    refresh();
    $('bg-effects').onclick = () => apply(s.style.background_preset, s.style.background, 'Adjusted');
    $('bg-transparent').onclick = () => {
      alpha.value = 0;
      apply(s.style.background_preset, s.style.background, 'Transparent');
    };
    $('bg-use-custom').onclick = () => apply('', $('bg-custom').value, 'Custom');
  };
  $('layer-filled').onchange = e => {
    obj().fill = e.target.checked ? $('layer-fill').value : '';
    edited();
  };
  for (const key of Object.keys(effects)) {
    const control = $('layer-' + key);
    control.addEventListener(control.type === 'number' ? 'change' : 'input', () => {
      const el = obj();
      if (!el) return;
      if (control.type === 'number' && (!control.value || !control.validity.valid)) {
        inspector();
        return;
      }
      el[key] = control.type === 'checkbox' ? control.checked :
          control.type === 'number'         ? +control.value :
                                              control.value;
      if (key === 'fill') $('layer-filled').checked = true;
      edited();
    });
  }
  for (const [key, [, unit]] of Object.entries(adjustments)) {
    const range = $('layer-' + key);
    range.oninput = () => {
      const el = obj();
      if (!el) return;
      el[key] = +range.value;
      $('layer-' + key + '-value').value = range.value + ' ' + unit;
      edited(range);
    };
  }
  $('edit-words').onclick = () => startText(selected);
  $('finish-element').onclick = () => select(null);
  for (const id of ['text', 'x', 'y', 'w', 'h', 'size', 'color', 'bold', 'align', 'lang', 'family']) {
    const field = $('layer-' + id);
    field.addEventListener(['text', 'color'].includes(id) ? 'input' : 'change', () => {
      const el = obj();
      if (!el) return;
      if (field.type === 'number') {
        if (!field.value || !Number.isFinite(+field.value)) {
          inspector();
          return;
        }
        const bounds = {
          x: [0, pageSize(current()).w - el.w],
          y: [0, pageSize(current()).h - el.h],
          w: [24, pageSize(current()).w - el.x],
          h: [24, pageSize(current()).h - el.y],
          size: [0.1, Number.MAX_SAFE_INTEGER]
        };
        el[id] = id === 'size' ? Math.max(.1, +field.value) : clamp(+field.value, ...bounds[id]);
        field.value = el[id];
      } else
        el[id] = field.type === 'checkbox' ? field.checked : field.value;
      if (id === 'lang' || id === 'family') el.autoTypography = false;
      if (id === 'lang') {
        const l = languages.find(l => l.id === el.lang);
        el.family = l.fonts[0];
        el.align = l.dir === 'rtl' ? 'Right' : 'Left';
        inspector();
      }
      edited(id === 'text' ? field : null);
    });
  }
  const styleKeys = [
    'family', 'autoTypography', 'lang', 'size', 'color', 'bold', 'align', 'lineHeight', 'paragraphGap', 'opacity', 'blur',
    'fillOpacity', ...Object.keys(effects)
  ];
  $('copy-style').onclick = () => {
    copiedStyle = Object.fromEntries(styleKeys.map(key => [key, obj()[key]]));
    inspector();
    status('Text style copied. Select another text box and choose Paste style.');
  };
  $('paste-style').onclick = () => {
    const el = obj();
    if (!copiedStyle || el?.type !== 'text') return;
    Object.assign(el, copiedStyle);
    inspector();
    edited();
    status('Text style applied.');
  };
  $('layer-fit').onclick = () => {
    fitElement(obj());
    inspector();
    edited();
  };
  $('layer-copy').onclick = () => {
    const el = structuredClone(obj());
    el.x = Math.min(pageSize(current()).w - el.w, el.x + 20);
    el.y = Math.min(pageSize(current()).h - el.h, el.y + 20);
    append(el);
  };
  $('layer-delete').onclick = () => {
    current().elements.splice(selected, 1);
    select(null);
    edited();
  };
  for (const [id, d] of [['layer-back', -1], ['layer-front', 1]])
    $(id).onclick = () => {
      const a = current().elements, to = selected + d;
      if (to < 0 || to >= a.length) return;
      a.splice(to, 0, a.splice(selected, 1)[0]);
      select(to);
      edited();
    };
  $('insert-symbol').onclick = () => {
    dialog(
        'Symbols & stickers',
        '<div class="pair"><label>Search<input id="library-search" type="search" placeholder="Heart, arrow, music…"></label><label>Category<select id="library-group"></select></label></div><div id="library-grid"></div><p id="library-count" role="status"></p>');
    const group = $('library-group'), search = $('library-search'), grid = $('library-grid');
    group.replaceChildren(
        new Option('All categories', ''),
        ...[...new Set(library.map(x => x.group))].map(x => new Option(x, x)));
    function refresh() {
      const query = search.value.trim().toLowerCase();
      const items = library.filter(
          x => (!group.value || x.group === group.value) &&
              [x.name, x.group, x.keywords, x.text].join(' ').toLowerCase().includes(query));
      grid.replaceChildren(...items.map(item => {
        const b = document.createElement('button');
        b.title = 'Insert ' + item.name;
        if (item.text) {
          const sample = document.createElement('span');
          sample.className = 'glyph';
          sample.textContent = item.text;
          b.append(sample);
        } else {
          const c = document.createElement('canvas');
          c.width = c.height = 64;
          drawSticker(c.getContext('2d'), item.id, 3, 3, 58, 58, '#3345a3');
          b.append(c);
        }
        b.append(document.createTextNode(item.name));
        b.onclick = () => {
          $('dialog').close();
          append(item.text ? textBox(item.text, true) : {
            type: 'sticker',
            icon: item.id,
            color: current().style.accent,
            x: (pageSize(current()).w - 230) / 2,
            y: (pageSize(current()).h - 230) / 2,
            w: 230,
            h: 230
          });
        };
        return b;
      }));
      $('library-count').textContent =
          items.length ? items.length + ' items' : 'No matches. Try another word or category.';
    }
    search.oninput = group.onchange = refresh;
    refresh();
    search.focus();
  };
  new ResizeObserver(drawHits).observe(layer);
  return {reset, drawHits, inspector, cancelPlacement};
}
