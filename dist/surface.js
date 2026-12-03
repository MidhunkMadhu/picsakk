import {editCollage} from './collage-editor.js';
import {normalizeCrop} from './collage.js';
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
    {centerNewText, current, edited, previewGesture, render, dialog, readFile, tab, status, sync, customNames, slides, changed}) {
  let selected = null, inline = null, drag = null, copiedStyle = null, frame = 0;
  const layer = $('hit-layer'), editor = $('inline-text');
  const ribbon = $('text-ribbon');
  const toggles = document.querySelectorAll('[data-toggle]');
  const alignButtons = ribbon.querySelectorAll('[data-align]');
  const ribbonFields = ribbon.querySelectorAll('[data-field]');
  const obj = () => typeof selected === 'number' ? current().elements[selected] : null;
  const label = el => el.brandName ||
      (el.type === 'sticker'  ? findItem(el.icon).name :
           el.type === 'text' ? 'Text formatting' : el.type === 'collage' ? 'Collage' :
                                'Image');
  function endEdit() {
    if (inline === null) return;
    inline = null;
    $('inline-frame').hidden = editor.hidden = true;
    layer.classList.remove('editing');
    previewGesture();
  }
  const effects = {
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
  const extraFormat = $('extra-format');
  const moreFormat = $('more-format');
  // Both panels use the same controls and route edits through the inspector handlers.
  for (const section of [$('layer-lang').parentElement, $('text-effects'), $('layer-opacity').closest('.fx-pair'), $('layer-fit')]) {
    const copy = section.cloneNode(true);
    for (const node of [copy, ...copy.querySelectorAll('[id]')]) {
      if (!node.id) continue;
      node.dataset.source = node.id;
      node.id = 'ribbon-' + node.id;
    }
    extraFormat.append(copy);
  }
  function syncExtraFormat() {
    if (extraFormat.hidden) return;
    for (const field of extraFormat.querySelectorAll('input, select, output, button')) {
      const source = $(field.dataset.source);
      if (field.tagName === 'SELECT' && field.options.length !== source.options.length)
        field.replaceChildren(...Array.from(source.options, o => new Option(o.text, o.value)));
      field.value = source.value;
      if (field.type === 'checkbox') field.checked = source.checked;
      field.disabled = source.disabled;
    }
  }
  for (const event of ['change', 'input', 'click']) {
    extraFormat.addEventListener(event, e => {
      const field = e.target.closest('input, select, button');
      if (!field) return;
      const source = $(field.dataset.source);
      if (event === 'click') {
        if (field.tagName === 'BUTTON') source.click();
      } else {
        source.value = field.value;
        if (field.type === 'checkbox') source.checked = field.checked;
        source.dispatchEvent(new Event(event, {bubbles: true}));
      }
    });
    $('selection-pane').addEventListener(event, syncExtraFormat);
  }
  function showExtraFormat(open) {
    extraFormat.hidden = !open;
    moreFormat.setAttribute('aria-expanded', String(open));
    syncExtraFormat();
  }
  function syncFormat(el) {
    for (const button of toggles) button.setAttribute('aria-pressed', String(!!el[button.dataset.toggle]));
    for (const button of alignButtons) button.setAttribute('aria-pressed', String(el.align === button.dataset.align));
    for (const field of ribbonFields) field.value = $('layer-' + field.dataset.field).value;
  }
  function showInspector(open) {
    $('inspector').hidden = !open;
    $('slide-settings').setAttribute('aria-expanded', String(open));
  }
  function inspector() {
    const el = obj();
    $('layer-delete').hidden = !el;
    ribbon.disabled = el?.type !== 'text';
    if (ribbon.disabled) showExtraFormat(false);
    $('selection-pane').hidden = !el;
    $('settings-tabs').hidden = !!el;
    $('inspector-title').textContent = el ? label(el) : 'Slide settings';
    if (!el) return;
    $('text-pane').hidden = $('style-pane').hidden = true;
    for (const [key, [defaultValue, unit]] of Object.entries(adjustments)) {
      const range = $('layer-' + key);
      range.value = el[key] ?? defaultValue;
      $('layer-' + key + '-value').value = range.value + ' ' + unit;
    }
    const isText = el.type === 'text';
    $('edit-collage').hidden = el.type !== 'collage';
    $('image-cover-label').hidden = el.type !== 'image';
    $('image-cover').checked = !!el.cover;
    for (const [key, value] of Object.entries(normalizeCrop(el))) $('object-' + key).value = value;
    for (const id of ['layer-type', 'layer-size-label', 'layer-format', 'layer-fit'])
      $(id).hidden = !isText;
    $('layer-color-label').hidden = ['image', 'collage'].includes(el.type);
    for (const id of ['x', 'y', 'w', 'h', 'color', 'size', 'align']) {
      if (el[id] !== undefined) $('layer-' + id).value = el[id];
    }
    $('layer-w').max = pageSize(current()).w;
    $('layer-h').max = pageSize(current()).h;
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
      ribbon.querySelector('[data-field="family"]').replaceChildren(...fonts.map(f => new Option(f, f)));
      $('layer-lineHeight').value = el.lineHeight ?? 1.16;
      syncFormat(el);
      syncExtraFormat();
    }
    $('layer-back').disabled = selected === 0;
    $('layer-front').disabled = selected === current().elements.length - 1;
  }
  function select(key) {
    setPlacement(false);
    endEdit();
    selected = key;
    tab(true);
    inspector();
    drawHits();
  }
  function reset() {
    setPlacement(false);
    endEdit();
    selected = null;
    drag = null;
    cancelAnimationFrame(frame);
    frame = 0;
    tab(true);
    inspector();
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
        if (isText) {
          for (const side of ['top', 'right', 'bottom', 'left']) {
            const edge = document.createElement('span');
            edge.className = 'move-edge ' + side;
            el.append(edge);
          }
        }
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
      const el = s.elements[inline], scale = layer.clientWidth / page.w;
      position($('inline-frame'), b, page);
      const zoom = el.zoom ?? 1;
      editor.style.transformOrigin = (el.panX ?? .5) * 100 + '% ' + (el.panY ?? .5) * 100 + '%';
      editor.style.transform = 'scale(' + zoom + ')';
      const names = families({text: el.text, style: el});
      Object.assign(editor.style, {
        fontSize: displaySize(el.size, names) * scale + 'px',
        fontFamily: names.map(name => JSON.stringify(name)).join(',') + ', sans-serif',
        fontWeight: el.bold ? 'bold' : 'normal',
        fontStyle: el.italic ? 'italic' : 'normal',
        textDecoration: el.underline ? 'underline' : 'none',
        textAlign: el.align.toLowerCase(),
        lineHeight: String(el.lineHeight ?? 1.16),
        color: el.color,
        caretColor: el.color,
        padding: ((el.padding || 0) + (el.borderWidth || 0) / 2) * scale + 'px'
      });
      editor.dir = languages.find(l => l.id === el.lang)?.dir || 'ltr';
    }
  }
  function startText(key) {
    if (selected !== key) select(key);
    inline = key;
    editor.value = obj().text;
    layer.classList.add('editing');
    previewGesture();
    $('inline-frame').hidden = editor.hidden = false;
    editor.lang = obj()?.lang || current().lang;
    drawHits();
    editor.focus({preventScroll: true});
    editor.setSelectionRange(editor.value.length, editor.value.length);
  }
  editor.oninput = () => {
    if (inline === null) return;
    const el = obj();
    el.text = editor.value;
    el.h = Math.max(el.h, Math.min(pageSize(current()).h - el.y, textHeight(el)));
    edited(editor);
  };
  editor.onblur = () => {
    endEdit();
    drawHits();
  };
  editor.onkeydown = e => {
    if (e.isComposing) return;
    const toggle = {b: 'bold', i: 'italic', u: 'underline'}[e.key.toLowerCase()];
    if (toggle && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      $('layer-' + toggle).click();
      return;
    }
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
      e.preventDefault();
      editor.blur();
      layer.querySelector('.active')?.focus({preventScroll: true});
    }
  };
  const decode = button => /^\d+$/.test(button.dataset.key) ? Number(button.dataset.key) : button.dataset.key;
  function editableKey(key) {
    if (typeof key === 'number') return key;
    const index = makeTextEditable(current(), key);
    sync();
    edited();
    return index;
  }
  layer.onpointerdown = e => {
    if (e.button !== 0 || !e.isPrimary || drag) return;
    const page = pageSize(current());
    if (layer.classList.contains('placing-text')) {
      e.preventDefault();
      const bounds = layer.getBoundingClientRect();
      insertTextAt((e.clientX - bounds.left) * page.w / bounds.width,
                   (e.clientY - bounds.top) * page.h / bounds.height);
      return;
    }
    const hit = e.target.closest('.hit');
    if (!hit) {
      select(null);
      return;
    }
    e.preventDefault();
    const corner = e.target.dataset.corner, edge = e.target.classList.contains('move-edge');
    const key = editableKey(decode(hit));
    select(key);
    layer.focus({preventScroll: true});
    drag = {key, corner, edge, original: {...obj()}, slide: current(), rect: layer.getBoundingClientRect(), page, id: e.pointerId,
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
      if (canceled) Object.assign(obj(), d.original);
      inspector();
      drawHits();
      if (canceled) render(); else edited();
    } else if (!canceled && !d.corner) {
      showInspector(true);
      if (!d.edge && obj()?.type === 'text') startText(d.key);
    }
  }
  layer.onpointerup = e => finishGesture(e, false);
  layer.onpointercancel = e => finishGesture(e, true);
  layer.onclick = e => {
    const hit = e.target.closest('.hit');
    if (hit && e.detail === 0) {
      showInspector(true);
      const key = editableKey(decode(hit));
      if (current().elements[key]?.type === 'text') startText(key);
      else select(key);
      if (inline === null) layer.querySelector('.active')?.focus({preventScroll: true});
    }
  };
  function append(el) {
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
      align: s.style.align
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
  function insertTextAt(x, y) {
    const el = textBox(''), page = pageSize(current());
    el.h = Math.min(page.h, Math.ceil(el.size * 2.2));
    el.y = y === undefined ? (page.h - el.h) / 2 : clamp(y, 0, page.h - el.h);
    if (x !== undefined) {
      el.x = clamp(x, 0, page.w - 24);
      el.w = Math.min(el.w, page.w - el.x);
    }
    append(el);
    startText(selected);
  }
  function setPlacement(on) {
    layer.classList.toggle('placing-text', on);
    if (!centerNewText) $('insert-text').setAttribute('aria-pressed', String(on));
    $('placement-hint').hidden = !on;
  }
  const addText = $('insert-text');
  addText.onpointerdown = e => {
    if (layer.classList.contains('placing-text')) e.preventDefault();
  };
  addText.onclick = () => {
    if (layer.classList.contains('placing-text')) {
      setPlacement(false);
      addText.focus();
      return;
    }
    if (centerNewText) { insertTextAt(); return; }
    select(null);
    setPlacement(true);
    layer.focus({preventScroll: true});
  };
  layer.addEventListener('blur', () => setPlacement(false));
  layer.addEventListener('keydown', e => {
    if (!layer.classList.contains('placing-text') || e.isComposing) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      $('insert-text').focus();
    } else if (e.key === 'Enter' && !e.repeat) {
      e.preventDefault();
      insertTextAt();
    }
  });
  function openCollage(existing) {
    const slide = current();
    editCollage({dialog, readFile, page:pageSize(slide), existing, apply: model => {
      if (slide !== current()) return;
      if (!existing) {append(model); return;}
      const index = slide.elements.indexOf(existing);
      if (index < 0) return;
      slide.elements[index] = model;
      select(index);
      edited();
    }});
  }
  $('insert-collage').onclick = () => openCollage(null);
  $('edit-collage').onclick = () => openCollage(obj());
  for (const key of ['zoom', 'panX', 'panY']) {
    const field = $('object-' + key);
    field.oninput = () => {obj()[key] = +field.value; edited(field);};
  }
  $('image-cover').onchange = e => {obj().cover = e.target.checked; edited();};
  $('reset-crop').onclick = () => {
    Object.assign(obj(), normalizeCrop());
    if (obj().type === 'image') obj().cover = false;
    inspector(); edited();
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
  // Keep the insertion point when a formatting button is clicked during typing.
  for (const button of [...toggles, ...alignButtons]) {
    button.onmousedown = e => { if (inline !== null) e.preventDefault(); };
    button.onclick = () => {
      const el = obj();
      if (el?.type !== 'text') return;
      if (button.dataset.align) {
        el.align = $('layer-align').value = button.dataset.align;
      } else {
        const key = button.dataset.toggle;
        el[key] = !el[key];
      }
      syncFormat(el);
      drawHits();
      edited();
    };
  }
  for (const field of ribbonFields) {
    const event = field.type === 'color' ? 'input' : 'change';
    field.addEventListener(event, () => {
      const side = $('layer-' + field.dataset.field);
      side.value = field.value;
      side.dispatchEvent(new Event(event));
    });
  }
  moreFormat.onclick = () => showExtraFormat(extraFormat.hidden);
  $('slide-settings').onclick = () => {
    select(null);
    showInspector(true);
  };
  $('close-settings').onclick = () => {
    showInspector(false);
    (layer.querySelector('.active') || $('slide-settings')).focus({preventScroll: true});
  };
  for (const id of ['x', 'y', 'w', 'h', 'size', 'lineHeight', 'color', 'align', 'lang', 'family']) {
    const field = $('layer-' + id);
    field.addEventListener(id === 'color' ? 'input' : 'change', () => {
      const el = obj();
      if (!el) return;
      if (field.type === 'number') {
        if (!field.value || !Number.isFinite(+field.value) || (id === 'lineHeight' && !field.validity.valid)) {
          inspector();
          return;
        }
        const bounds = {
          x: [0, pageSize(current()).w - el.w],
          y: [0, pageSize(current()).h - el.h],
          w: [24, pageSize(current()).w - el.x],
          h: [24, pageSize(current()).h - el.y],
        };
        if (id === 'lineHeight') el[id] = +field.value;
        else if (id === 'size') el[id] = Math.max(.1, +field.value);
        else el[id] = clamp(+field.value, ...bounds[id]);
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
      if (el.type === 'text') syncFormat(el);
      edited();
    });
  }
  const styleKeys = [
    'family', 'autoTypography', 'lang', 'size', 'color', 'bold', 'italic', 'underline', 'align', 'lineHeight', 'paragraphGap', 'opacity', 'blur',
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
  function deleteSelectedObject() {
    if (!obj() || drag) return;
    endEdit();
    current().elements.splice(selected, 1);
    select(null);
    edited();
    layer.focus({preventScroll: true});
  }
  $('layer-delete').onclick = deleteSelectedObject;
  document.addEventListener('keydown', e => {
    if (e.key !== 'Delete' && e.key !== 'Backspace') return;
    if (!obj() || drag || e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey ||
        e.shiftKey || $('dialog').open || document.querySelector('main').inert) return;
    if (e.target.isContentEditable || e.target.closest?.('input, textarea, select')) return;
    if (e.target !== document.body && !e.target.closest?.('.stage, #inspector')) return;
    e.preventDefault();
    if (!e.repeat) deleteSelectedObject();
  });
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
  return {reset, drawHits, inspector, get editingText() { return inline; }};
}
