import {characterFields, hasStyledText, editorContent, restoreOffsets, setCharacterStyle, textSegments, updateText} from './text-runs.js';
import {attachGroupGestures, selectionBounds, transformSelection} from './selection.js';
import {cropPhoto} from './crop-editor.js';
import {attachTextClipboard} from './text-clipboard.js';
import {createCollage, editCollage} from './collage-editor.js';
import {collageForEditing, normalizeCrop, updateCollageLayers} from './collage.js';
import {pageSize} from './dimensions.js';
import {backgrounds, drawBackground} from './backgrounds.js';
import {attachBrandLibrary} from './brand.js';
import {fontFiles, languages} from './font-catalog.js';
import {displaySize, families, textSpans, boxes, fitElement, loadImage, makeTextEditable, textHeight} from './render.js';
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
    {isAndroid, current, edited, previewGesture, render, dialog, readFile, status, sync, customNames, slides, changed}) {
  let selected = null, inline = null, drag = null, copiedStyle = null, frame = 0;
  let lastTextTap = null;
  let collageEditor = null;
  let offsets = null, beforeInput = null, formatting = false;
  function readOffsets() {
    const sel = window.getSelection();
    if (inline === null || !sel.rangeCount) return null;
    const range = sel.getRangeAt(0);
    if (!range.intersectsNode(editor)) return null;
    const {start,end} = editorContent(editor,range);
    return {start,end};
  }
  function rememberTextRange() {
    if (inline !== null && document.activeElement === editor) offsets = readOffsets() || offsets;
  }
  function activeRange() {
    rememberTextRange();
    return inline !== null && offsets && offsets.end > offsets.start ? offsets : null;
  }
  function characterValues(key) {
    const range = inline !== null && offsets?.end > offsets?.start ? offsets : null;
    return items().flatMap(el => {
      const parts = textSegments(el,range?.start ?? 0,range?.end ?? el.text.length);
      return parts.length ? parts.map(p=>p.style[key] ?? el[key]) : [el[key]];
    });
  }
  function reflectCharacters() {
    if (ribbon.disabled || obj()?.type !== 'text') return;
    const partial = inline !== null && offsets && offsets.end > offsets.start &&
      (offsets.start > 0 || offsets.end < obj().text.length);
    for (const field of [...alignButtons,ribbon.querySelector('[data-field="lineHeight"]')])
      field.disabled = !!partial;
    for (const button of toggles) {
      const values = characterValues(button.dataset.toggle);
      button.setAttribute('aria-pressed', values.every(Boolean) ? 'true' : values.some(Boolean) ? 'mixed' : 'false');
    }
    const positions = characterValues('baseline');
    for (const button of positionButtons) {
      const match = position => position === button.dataset.position;
      button.setAttribute('aria-pressed', positions.every(match) ? 'true' : positions.some(match) ? 'mixed' : 'false');
    }
    for (const field of ribbonFields) {
      const key = field.dataset.field;
      if (!characterFields.includes(key)) continue;
      const values = characterValues(key), mixed = values.some(v=>v!==values[0]);
      field.title = mixed ? 'Multiple values' : field.getAttribute('aria-label');
      field.value = mixed && field.type!=='color' ? '' : values[0];
      if (field.type==='number') field.placeholder = mixed ? 'Mixed' : '';
    }
  }
  function applyCharacters(key,value) {
    const range = activeRange();
    for (const el of editItems()) {
      setCharacterStyle(el,range?.start ?? 0,range?.end ?? el.text.length,key,value);
      el.h = Math.max(el.h, Math.min(pageSize(current()).h-el.y,textHeight(el)));
    }
    if (inline !== null) {
      const saved = offsets;
      syncEditSpans(saved);
      clipboard.remember();
    }
    inspector(); drawHits(); edited();
  }
  function endCollage() {
    if (!collageEditor) return;
    const editor = collageEditor;
    collageEditor = null;
    editor.close();
    $('layer-delete').disabled = false;
    setDeleteLabel('Delete object');
  }
  const layer = $('hit-layer'), editor = $('inline-text');
  const editorFrame = $('inline-frame');
  const textActions = $('text-actions');
  const closeInspector = $('close-settings'), inspectorHeader = closeInspector.parentElement;
  const clipboardButtons = textActions.querySelectorAll('[data-clip]');
  const clipboard = attachTextClipboard(editor, textActions, () => startText(editableKey(selected)));
  const ribbon = $('text-ribbon');
  const positionButtons = textActions.querySelectorAll('[data-position]');
  const formatGroups = [ribbon,textActions];
  const inFormatControls = node => formatGroups.some(group=>group.contains(node));
  const toggles = ribbon.querySelectorAll('[data-toggle]');
  const alignButtons = ribbon.querySelectorAll('[data-align]');
  const ribbonFields = ribbon.querySelectorAll('[data-field]');
  let multi = [], flowPreview = new Map();
  const keys = () => multi.length ? [...multi] : selected === null ? [] : [selected];
  const objectAt = key => typeof key === 'number' ? current().elements[key] : flowPreview.get(key);
  const obj = () => objectAt(selected);
  const items = () => keys().map(objectAt);
  function materializeSelection() {
    const chosen = keys();
    if (!chosen.some(k => typeof k === 'string')) return;
    const slide = current(), previous = [...slide.elements];
    const flow = boxes(slide).filter(b => typeof b.key === 'string').map(b => b.key);
    makeTextEditable(slide, flow[0]);
    const mapped = chosen.map(k => typeof k === 'string' ? flow.indexOf(k) : slide.elements.indexOf(previous[k]));
    selected = mapped[mapped.length-1];
    multi = mapped.length > 1 ? mapped : [];
    flowPreview.clear();
    sync();
  }
  function editItems() {materializeSelection(); return items();}
  const frameBox = $('group-frame');
  const groupGestures = attachGroupGestures({
    layer, keys, select: chooseObjects, elements:items, materialize:materializeSelection,
    available:() => !collageEditor && !drag && !$('dialog').open && !document.querySelector('main').inert,
    placing:()=>layer.classList.contains('placing-text'), pageSize:()=>pageSize(current()),
    allBoxes:()=>boxes(current()).filter(b=>!b.photoLayers),
    preview:()=>{drawHits(); previewGesture();},
    refresh:()=>{inspector(); drawHits(); previewGesture();}, commit:()=>edited(),
    onMode:()=>{endEdit(); setPlacement(false);}
  });
  const label = el => el.brandName ||
      (el.cellId ? 'Collage photo' : el.type === 'sticker'  ? findItem(el.icon).name :
           el.type === 'text' ? 'Text formatting' : el.type === 'collage' ? 'Collage' :
                                'Image');
  function endEdit() {
    if (inline === null) return;
    window.CSS?.highlights?.delete('picsakk-text-selection');
    inline = null; offsets = beforeInput = null; formatting = false;
    clipboard.reset();
    editorFrame.hidden = editor.hidden = true;
    layer.classList.remove('editing');
    reflectCharacters();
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
  for (const section of [$('text-effects'), $('layer-opacity').closest('.fx-pair'), $('layer-fit')]) {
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
      if (field.type === 'checkbox') {
        field.checked = source.checked;
        field.indeterminate = source.indeterminate;
      }
      if (field.type === 'number') field.placeholder = source.placeholder;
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
  function showInspector(open) {
    $('inspector').hidden = !open;
    $('slide-settings').setAttribute('aria-expanded', String(open));
  }
  function setDeleteLabel(label) {
    const button = $('layer-delete');
    button.lastChild.textContent = isAndroid ? 'Delete' : label;
    button.setAttribute('aria-label', label);
    button.title = label + ' (Delete or Backspace)';
  }
  function inspector() {
    const el = obj(), targets = items(), grouped = multi.length > 1;
    const isText = !!el && targets.every(item => item.type === 'text');
    const remove = $('layer-delete');
    remove.hidden = !isAndroid && !el;
    remove.dataset.selected = String(!!el);
    if (!collageEditor) remove.disabled = !el;
    if (!collageEditor) {
      setDeleteLabel(grouped ? 'Delete ' + multi.length + ' objects' : el?.cellId ? 'Delete photo' : 'Delete object');
    }
    textActions.hidden = !isText;
    for (const button of clipboardButtons) button.hidden = grouped;
    ribbon.disabled = !isText;
    if (ribbon.disabled) showExtraFormat(false);
    $('selection-pane').hidden = !el || !!collageEditor;
    $('style-pane').hidden = !!el;
    $('inspector-title').textContent = grouped ? multi.length + ' objects selected' : el ? label(el) : 'Slide settings';
    if (isAndroid) {
      const compact = isText && !grouped;
      $('inspector').classList.toggle('compact-text-panel', compact);
      const parent = compact ? textActions : inspectorHeader;
      if (closeInspector.parentElement !== parent) parent.append(closeInspector);
    }
    if (!el) return;
    for (const [key, [defaultValue, unit]] of Object.entries(adjustments)) {
      const range = $('layer-' + key);
      range.value = el[key] ?? defaultValue;
      $('layer-' + key + '-value').value = range.value + ' ' + unit;
    }
    $('edit-collage').hidden = grouped || el.type !== 'collage';
    $('replace-cell-photo').hidden = grouped || !el.cellId;
    $('crop-object').hidden = grouped || el.type !== 'image';
    $('object-zoom-tools').hidden = targets.some(item => item.type === 'image');
    $('image-cover-label').hidden = !targets.every(item => item.type === 'image');
    $('image-cover').checked = !!el.cover;
    for (const key of ['zoom','panX','panY']) $('object-' + key).value = el[key] ?? (key==='zoom' ? 1 : .5);
    $('layer-fit').hidden = !isText;
    $('layer-color-label').hidden = targets.some(item => item.type !== 'sticker');
    for (const id of ['x', 'y', 'w', 'h', 'color']) {
      if (el[id] !== undefined) $('layer-' + id).value = el[id];
    }
    $('group-angle-label').hidden = !grouped;
    $('layer-rotation').closest('label').hidden = grouped;
    $('group-angle').value = 0;
    if (grouped) {
      const b = selectionBounds(targets);
      for (const k of ['x','y','w','h']) $('layer-'+k).value = +b[k].toFixed(2);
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
      const fonts = [...new Set([...Object.keys(fontFiles), ...customNames, el.family])];
      ribbon.querySelector('[data-field="family"]').replaceChildren(...fonts.map(f => new Option(f, f)));
      for (const field of ribbonFields) {
        const key = field.dataset.field;
        field.value = key === 'lineHeight' ? (el.lineHeight ?? 1.16) : el[key];
      }
      syncExtraFormat();
    }
    for (const [id, delta] of [['layer-back',-1],['layer-front',1]]) {
      const chosen = keys();
      $(id).disabled = !chosen.some(k => {
        if (typeof k === 'string') return true;
        const next = current().elements[k+delta];
        return next && !next.photoLayers && !chosen.includes(k+delta);
      });
    }
    markMixed(targets);
    reflectCharacters();
  }
  function markMixed(targets) {
    const sideFields = $('selection-pane').querySelectorAll('input,select');
    for (const field of [...sideFields, ...(ribbon.disabled ? [] : ribbonFields)]) {
      const key = field.dataset.field || field.id.replace(/^(layer-|object-)/,'');
      if (['x','y','w','h','group-angle','rotation'].includes(key)) continue;
      const value = item => {
        if (key === 'lineHeight') return item.lineHeight ?? 1.16;
        if (key === 'filled') return !!item.fill;
        if (key === 'image-cover') return !!item.cover;
        return item[key] ?? effects[key] ?? adjustments[key]?.[0];
      };
      const mixed = targets.some(item => value(item) !== value(targets[0]));
      field.title = mixed ? 'Multiple values' : (field.getAttribute('aria-label') || '');
      if (field.type === 'checkbox') field.indeterminate = mixed;
      if (field.type === 'number') field.placeholder = mixed ? 'Mixed' : '';
      if (mixed && (field.type === 'number' || field.tagName === 'SELECT')) field.value = '';
      if (mixed && field.type === 'range' && $(field.id+'-value')) $(field.id+'-value').value = 'Mixed';
    }
    if (!ribbon.disabled) {
      for (const btn of alignButtons) btn.setAttribute('aria-pressed',String(targets.every(el=>el.align===btn.dataset.align)));
    }
  }
  function chooseObjects(chosen) {
    select(chosen.length ? chosen[chosen.length-1] : null, chosen);
    if (chosen.length) showInspector(true);
  }
  function select(key, chosen = key === null ? [] : [key]) {
    lastTextTap = null;
    endCollage();
    setPlacement(false);
    endEdit();
    selected = key; multi = chosen.length>1 ? [...chosen] : [];
    flowPreview.clear();
    if (chosen.some(k=>typeof k==='string')) {
      const slide = current(), copy = {...slide, style:{...slide.style}, elements:[]};
      const flow = boxes(slide).filter(b=>typeof b.key==='string');
      makeTextEditable(copy, flow[0].key);
      flow.forEach((b,i)=>flowPreview.set(b.key, copy.elements[i]));
    }
    inspector();
    drawHits();
  }
  function reset() {
    lastTextTap = null;
    groupGestures.reset(); multi=[]; flowPreview.clear(); frameBox.hidden=true;
    endCollage();
    setPlacement(false);
    endEdit();
    selected = null;
    drag = null;
    cancelAnimationFrame(frame);
    frame = 0;
    inspector();
  }
  function drawHits() {
    const s = current(), all = boxes(s).filter(b => !b.photoLayers);
    const grouped = multi.length > 1;
    frameBox.hidden = !grouped;
    if (grouped) position(frameBox, selectionBounds(items()), pageSize(s));
    const describe = b => typeof b.key === 'string' ?
        ({text: 'Slide text', title: 'Slide title', signature: 'Signature', photo:'Slide photo'})[b.key] :
        (b.type === 'text' ? ('Text · ' + (b.text.trim().slice(0, 32) || 'Empty box')) : label(b)) +
            (b.opacity === 0 ? ' · 0%' : '');
    const page = pageSize(s);
    // Keep focus and pointer targets stable while objects move or text changes.
    const existing = new Map([...layer.children].map(node => [node.dataset.key, node]));
    for (const [index, b] of all.entries()) {
      const key = String(b.key), isText = (typeof b.key === 'string' && b.key !== 'photo') || b.type === 'text';
      const el = existing.get(key) || document.createElement('button');
      existing.delete(key);
      el.dataset.key = key;
      el.className = 'hit movable' + (isText ? ' text-hit' : '') + (grouped && multi.includes(b.key) ? ' in-group' : selected === b.key ? ' active' : '');
      el.setAttribute('aria-pressed',String(grouped ? multi.includes(b.key) : selected===b.key));
      el.setAttribute('aria-label', 'Select ' + describe(b));
      position(el, b, page);
      if (el !== layer.children[index]) layer.insertBefore(el, layer.children[index] || null);
      const active = !grouped && selected === b.key;
      const edges = !grouped && isText;
      const handles = (edges ? 'edges' : '') + (active ? ' grips' : '');
      if (handles !== (el.dataset.handles || '')) {
        el.dataset.handles = handles;
        el.replaceChildren();
        if (edges) {
          for (const side of ['top', 'right', 'bottom', 'left']) {
            const edge = document.createElement('span');
            edge.className = 'move-edge ' + side;
            el.append(edge);
          }
        }
        if (active) {
          const grips = isText ? ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] : ['nw', 'ne', 'sw', 'se'];
          for (const corner of grips) {
            const grip = document.createElement('span');
            grip.className = 'resize-grip ' + corner;
            grip.dataset.corner = corner;
            el.append(grip);
          }
        }
      }
    }
    for (const node of existing.values()) node.remove();
    if (inline !== null) {
      const b = all.find(b => b.key === inline);
      if (!b) return;
      const el = s.elements[inline], scale = layer.clientWidth / page.w;
      position(editorFrame, b, page);
      const zoom = el.zoom ?? 1;
      editor.style.transformOrigin = (el.panX ?? .5) * 100 + '% ' + (el.panY ?? .5) * 100 + '%';
      editor.style.transform = zoom === 1 ? 'none' : 'scale(' + zoom + ')';
      const names = families({text: el.text, style: el});
      Object.assign(editor.style, {
        fontSize: displaySize(el.size, names) * scale + 'px',
        fontFamily: names.map(name => JSON.stringify(name)).join(',') + ', sans-serif',
        fontWeight: el.bold ? 'bold' : 'normal',
        fontStyle: el.italic ? 'italic' : 'normal',
        textDecoration: el.underline && !editor.querySelector('span') ? 'underline' : 'none',
        textAlign: el.align.toLowerCase(),
        lineHeight: String(el.lineHeight ?? 1.16),
        color: el.color,
        caretColor: el.color,
        padding: ((el.padding || 0) + (el.borderWidth || 0) / 2) * scale + 'px'
      });
    }
  }
  function caretAt(x,y) {
    if (document.caretRangeFromPoint) return document.caretRangeFromPoint(x,y);
    const pos = document.caretPositionFromPoint?.(x,y);
    if (!pos) return null;
    const range = document.createRange();
    range.setStart(pos.offsetNode,pos.offset); range.collapse(true);
    return range;
  }
  function startText(key, tap, previousBounds) {
    if (selected !== key || multi.length) select(key);
    inline = key;
    if (hasStyledText(obj())) editor.replaceChildren(...textSpans(obj()));
    else editor.textContent = obj().text;
    layer.classList.add('editing');
    previewGesture();
    editorFrame.hidden = editor.hidden = false;
    showInspector(true);
    clipboard.reset();
    editor.lang = obj()?.lang || current().lang;
    editor.dir = 'auto';
    drawHits();
    editor.focus({preventScroll: true});
    {
      let range;
      if (tap && previousBounds.width && previousBounds.height) {
        const bounds = layer.getBoundingClientRect();
        const x = bounds.left + (tap.clientX - previousBounds.left) * bounds.width / previousBounds.width;
        const y = bounds.top + (tap.clientY - previousBounds.top) * bounds.height / previousBounds.height;
        range = caretAt(x,y);
      }
      if (!range || !editor.contains(range.startContainer)) {
        range = document.createRange();
        range.selectNodeContents(editor);
        range.collapse(false);
      }
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    }
    rememberTextRange();
    clipboard.remember();
  }
  document.addEventListener('selectionchange', () => {
    if (inline !== null && document.activeElement===editor) {rememberTextRange(); reflectCharacters();}
  });
  editor.addEventListener('focus', () => {formatting=false;window.CSS?.highlights?.delete('picsakk-text-selection');});
  editor.onbeforeinput = event => {
    if (!obj()?.runs?.length) {beforeInput = null; return;}
    const target = event.getTargetRanges?.()[0];
    beforeInput = target ? editorContent(editor,target) : readOffsets();
  };
  function syncEditSpans(range) {
    if (inline === null) return;
    const el = obj();
    if (!hasStyledText(el) && !editor.querySelector('span')) return;
    const nodes = hasStyledText(el) ? textSpans(el) : [document.createTextNode(el.text)];
    if (nodes.length === editor.childNodes.length && nodes.every((n,i)=>n.isEqualNode(editor.childNodes[i]))) return;
    editor.replaceChildren(...nodes);
    if (range) restoreOffsets(editor,range.start,range.end);
  }
  if (!isAndroid) editor.addEventListener('compositionend',()=>syncEditSpans(readOffsets()));
  editor.oninput = e => {
    if (inline === null) return;
    const el = obj(), selection = window.getSelection();
    const range = selection.rangeCount ? selection.getRangeAt(0) : null;
    const content = editorContent(editor,range);
    updateText(el,content.text,beforeInput);
    beforeInput = null;
    offsets = {start:content.start,end:content.end};
    const page = pageSize(current());
    if (isAndroid) {
      // Android's keyboard can keep a composing range between input events.
      // Leave its text nodes and selection intact, including native line breaks.
      if (el.h < page.h-el.y && layer.clientWidth && editor.scrollHeight > editor.clientHeight) {
        el.h = Math.max(el.h,Math.min(page.h-el.y,Math.ceil(editor.scrollHeight * page.w/layer.clientWidth)));
        position(editorFrame,el,page);
      }
    } else {
      if (!e.isComposing) syncEditSpans(offsets);
      el.h = Math.max(el.h, Math.min(page.h-el.y,textHeight(el)));
    }
    $('layer-h').value = el.h;
    edited(editor);
  };
  editor.onblur = e => {
    if (formatting || inFormatControls(e.relatedTarget)) return;
    endEdit();
    drawHits();
  };
  function pinSelection() {
    rememberTextRange();
    formatting = inline !== null;
    const sel = window.getSelection();
    if (formatting && window.CSS?.highlights && sel.rangeCount && !sel.isCollapsed)
      CSS.highlights.set('picsakk-text-selection',new Highlight(sel.getRangeAt(0).cloneRange()));
  }
  for (const group of formatGroups) {
    group.addEventListener('pointerdown',pinSelection,true);
    group.addEventListener('focusin',pinSelection);
    group.addEventListener('focusout', e => {
      if (e.relatedTarget && !inFormatControls(e.relatedTarget) && e.relatedTarget!==editor) {
        endEdit(); drawHits();
      }
    });
  }
  document.addEventListener('pointerdown', e => {
    if (inFormatControls(e.target) || editor.contains(e.target)) return;
    if (formatting) {endEdit();drawHits();}
  },true);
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
    const textInterior = !corner && !edge && current().elements[key]?.type === 'text';
    if (textInterior && !isAndroid) {
      startText(key,e,layer.getBoundingClientRect());
      const selection = window.getSelection(), anchor = selection.anchorNode, offset = selection.anchorOffset;
      if (e.pointerType === 'mouse' && anchor) {
        layer.setPointerCapture(e.pointerId);
        const extend = event => {
          if (event.pointerId !== e.pointerId) return;
          const range = caretAt(event.clientX,event.clientY);
          if (range && editor.contains(range.startContainer))
            selection.setBaseAndExtent(anchor,offset,range.startContainer,range.startOffset);
        };
        layer.addEventListener('pointermove',extend);
        layer.addEventListener('lostpointercapture',()=>layer.removeEventListener('pointermove',extend),{once:true});
      }
      return;
    }
    const secondTap = textInterior && lastTextTap?.object === current().elements[key] &&
        performance.now() - lastTextTap.time <= 400 && Math.hypot(e.clientX-lastTextTap.x, e.clientY-lastTextTap.y) <= 24;
    select(key);
    layer.focus({preventScroll: true});
    drag = {key, corner, edge, secondTap, original: {...obj()}, slide: current(), rect: layer.getBoundingClientRect(), page, id: e.pointerId,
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
    const threshold = e.pointerType === 'touch' ? 8 : 3;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < threshold) return;
    drag.moved = true;
    const base = drag.original, el = obj(), {w, h} = drag.page, corner = drag.corner;
    if (corner) {
      const sx = corner.includes('e') ? 1 : corner.includes('w') ? -1 : 0;
      const sy = corner.includes('s') ? 1 : corner.includes('n') ? -1 : 0;
      const theta = (base.rotation || 0) * Math.PI / 180, cos = Math.cos(theta), sin = Math.sin(theta);
      const maxWidth = theta ? w : sx < 0 ? base.x + base.w : w - base.x;
      const maxHeight = theta ? h : sy < 0 ? base.y + base.h : h - base.y;
      el.w = sx ? clamp(base.w + sx * (dx * cos + dy * sin), 24, maxWidth) : base.w;
      el.h = sy ? clamp(base.h + sy * (dy * cos - dx * sin), 24, maxHeight) : base.h;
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
      if (!d.edge && obj()?.type === 'text') {
        if (d.secondTap) startText(d.key, e, d.rect);
        else lastTextTap = {object:obj(), time:performance.now(), x:e.clientX, y:e.clientY};
      }
      if (obj()?.type === 'collage') openCollage(obj());
    }
  }
  layer.onpointerup = e => finishGesture(e, false);
  layer.onpointercancel = e => finishGesture(e, true);
  layer.onclick = e => {
    const hit = e.target.closest('.hit');
    if (hit && e.detail === 0) {
      showInspector(true);
      const key = editableKey(decode(hit));
      if (current().elements[key]?.type === 'text' && !e.target.closest('.move-edge, .resize-grip')) startText(key);
      else {
        select(key);
        if (obj()?.type === 'collage') openCollage(obj());
      }
      if (inline === null && !collageEditor) layer.querySelector('.active')?.focus({preventScroll: true});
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
    if (!isAndroid) $('insert-text').setAttribute('aria-pressed', String(on));
    $('placement-hint').hidden = !on;
  }
  const addText = $('insert-text');
  addText.onpointerdown = e => {
    if (layer.classList.contains('placing-text')) e.preventDefault();
  };
  addText.onclick = () => {
    groupGestures.reset();
    if (layer.classList.contains('placing-text')) {
      setPlacement(false);
      addText.focus();
      return;
    }
    if (isAndroid) { insertTextAt(); return; }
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
    groupGestures.reset();
    const slide = current();
    select(slide.elements.indexOf(existing));
    showInspector(true);
    const model = collageForEditing(slide, existing);
    collageEditor = editCollage({dialog, readFile, page:pageSize(slide), existing:model, finish: () => {
      if (!existing.photoLayers) {
        updateCollageLayers(slide, existing, model);
        edited();
      }
      select(null);
      showInspector(false);
      $('insert-collage').focus({preventScroll: true});
    }, selectionChanged: canDelete => {
      const button = $('layer-delete');
      button.disabled = !canDelete;
      setDeleteLabel('Delete photo');
    }, save: (model, field, previewOnly = false) => {
      if (slide !== current() || !slide.elements.includes(existing)) return;
      updateCollageLayers(slide, existing, model);
      selected = slide.elements.indexOf(existing);
      if (previewOnly) previewGesture();
      else edited(field);
    }});
    inspector();
  }
  $('insert-collage').onclick = () => {
    if (collageEditor) { $('collage-layout').click(); return; }
    const slide = current(), selectedObject = obj();
    const existing = selectedObject?.type === 'collage' ? selectedObject :
        slide.elements.find(el => el.type === 'collage' && selectedObject?.cellId &&
            el.slots.some(slot => slot.cellId === selectedObject.cellId)) ||
        slide.elements.find(el => el.type === 'collage');
    if (existing) { openCollage(existing); return; }
    createCollage(dialog, pageSize(slide), model => {
      if (slide !== current()) return;
      if (slide.title || slide.text || slide.style.signature || (slide.image && slide.style.image_mode === 'Above text'))
        makeTextEditable(slide, 'text');
      slide.elements.unshift(model);
      updateCollageLayers(slide, model, model);
      sync(); edited();
      openCollage(model);
    });
  };
  $('edit-collage').onclick = () => openCollage(obj());
  $('replace-cell-photo').onclick = () => {
    const photo = obj(), slide = current();
    if (!photo?.cellId) return;
    const file = $('cell-photo-file');
    file.onchange = async () => {
      const picked = file.files[0];
      file.value = '';
      if (!picked) return;
      try {
        if (!/^image\/(png|jpeg|webp|gif)$/.test(picked.type)) throw Error('Choose a PNG, JPEG, WebP or GIF.');
        const src = await readFile(picked);
        await loadImage(src);
        if (slide !== current() || !slide.elements.includes(photo)) return;
        Object.assign(photo, normalizeCrop(), {src});
        inspector(); edited();
      } catch (error) {status(error.message, true);}
    };
    file.click();
  };
  for (const key of ['zoom', 'panX', 'panY']) {
    const field = $('object-' + key);
    field.oninput = () => {for (const el of editItems()) el[key] = +field.value; inspector(); edited(field);};
  }
  $('crop-object').onclick = () => {
    const photo=obj(), slide=current();
    if (photo?.type!=='image' || multi.length) return;
    const src=photo.src, fixed=!!photo.cellId, page=pageSize(slide);
    cropPhoto({dialog,src,frame:photo,crop:photo,cover:!!photo.cover,fixed:fixed && !!photo.cover,minSide:fixed ? 0 : 24,
      apply:(rect,local)=>{
        if (slide!==current() || !slide.elements.includes(photo) || photo.src!==src) return;
        if (!fixed) {
          const rad=(photo.rotation || 0)*Math.PI/180;
          const dx=local.x+(local.w-photo.w)/2, dy=local.y+(local.h-photo.h)/2;
          const cx=photo.x+photo.w/2+dx*Math.cos(rad)-dy*Math.sin(rad);
          const cy=photo.y+photo.h/2+dx*Math.sin(rad)+dy*Math.cos(rad);
          const scale=Math.min(1,page.w/local.w,page.h/local.h);
          photo.w=local.w*scale; photo.h=local.h*scale;
          photo.x=Math.max(0,Math.min(page.w-photo.w,cx-photo.w/2));
          photo.y=Math.max(0,Math.min(page.h-photo.h,cy-photo.h/2));
        }
        Object.assign(photo,normalizeCrop({cropRect:rect})); inspector(); drawHits(); edited();
      }});
  };
  $('image-cover').onchange = e => {for (const el of editItems()) el.cover = e.target.checked; inspector(); edited();};
  $('reset-crop').onclick = () => {
    for (const el of editItems()) {
      Object.assign(el, normalizeCrop());
      if (el.type === 'image') el.cover = false;
    }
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
    for (const el of editItems()) el.fill = e.target.checked ? $('layer-fill').value : '';
    inspector(); edited();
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
      for (const target of editItems()) target[key] = control.type === 'checkbox' ? control.checked :
          control.type === 'number'         ? +control.value :
                                              control.value;
      inspector(); edited();
    });
  }
  for (const [key, [, unit]] of Object.entries(adjustments)) {
    const range = $('layer-' + key);
    range.oninput = () => {
      const el = obj();
      if (!el) return;
      for (const target of editItems()) target[key] = +range.value;
      $('layer-' + key + '-value').value = range.value + ' ' + unit;
      inspector(); edited(range);
    };
  }
  // Keep the insertion point when a formatting button is clicked during typing.
  for (const button of [...toggles, ...alignButtons, ...positionButtons]) {
    button.onmousedown = e => { if (inline !== null) e.preventDefault(); };
    button.onclick = () => {
      const el = obj();
      if (el?.type !== 'text') return;
      if (button.dataset.position) {
        rememberTextRange();
        const value = button.dataset.position;
        applyCharacters('baseline',characterValues('baseline').every(v=>v===value) ? 'baseline' : value);
        return;
      }
      if (button.dataset.toggle) {
        rememberTextRange();
        const key = button.dataset.toggle;
        applyCharacters(key,!characterValues(key).every(Boolean));
        return;
      }
      const targets = editItems();
      if (button.dataset.align) {
        for (const target of targets) target.align = button.dataset.align;
      }
      inspector();
      drawHits();
      edited();
    };
  }
  moreFormat.onclick = () => showExtraFormat(extraFormat.hidden);
  $('slide-settings').onclick = () => {
    const close = isAndroid && !$('inspector').hidden && !$('style-pane').hidden;
    select(null);
    showInspector(!close);
    if (isAndroid && !close) $('inspector').scrollIntoView({block: 'nearest'});
  };
  $('close-settings').onclick = () => {
    endCollage();
    inspector();
    showInspector(false);
    (layer.querySelector('.active') || $('slide-settings')).focus({preventScroll: true});
  };
  const objectFields = ['x', 'y', 'w', 'h', 'color'].map(id => $('layer-' + id));
  for (const field of [...objectFields, ...ribbonFields]) {
    const id = field.dataset.field || field.id.slice('layer-'.length);
    field.addEventListener(id === 'color' ? 'input' : 'change', () => {
      if (!obj()) return;
      const numeric = field.type === 'number';
      if (numeric && (!field.value || !Number.isFinite(+field.value) || (id==='lineHeight' && !field.validity.valid))) {
        inspector(); return;
      }
      if (field.dataset.field && characterFields.includes(id)) {
        applyCharacters(id,numeric ? Math.max(.1,+field.value) : field.value);
        return;
      }
      const targets = editItems(), page = pageSize(current()), geometry = ['x','y','w','h'].includes(id);
      if (multi.length && geometry) {
        const b=selectionBounds(targets), value=+field.value;
        const changes = id==='x' ? {dx:value-b.x} : id==='y' ? {dy:value-b.y} : {scale:value/b[id]};
        if (!transformSelection(targets,targets.map(el=>({...el})),page,b,changes)) {inspector(); return;}
      } else {
        for (const el of targets) {
          if (geometry) {
            const bounds={x:[0,page.w-el.w],y:[0,page.h-el.h],w:[24,page.w-el.x],h:[24,page.h-el.y]};
            el[id]=clamp(+field.value,...bounds[id]);
          } else el[id]=numeric ? Math.max(.1,+field.value) : field.value;
        }
      }
      inspector(); drawHits();
      edited();
    });
  }
  $('group-angle').onchange = e => {
    const degrees=e.target.valueAsNumber;
    if (!multi.length || !Number.isFinite(degrees) || !degrees) return;
    const targets=editItems(), b=selectionBounds(targets);
    const ok=transformSelection(targets,targets.map(el=>({...el})),pageSize(current()),
        {x:b.x+b.w/2,y:b.y+b.h/2},{degrees});
    inspector(); drawHits();
    if (ok) edited();
  };
  const styleKeys = [
    'family', 'autoTypography', 'lang', 'size', 'color', 'bold', 'italic', 'underline', 'baseline', 'align', 'lineHeight', 'paragraphGap', 'opacity', 'blur',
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
    for (const target of editItems()) Object.assign(target, copiedStyle);
    inspector();
    edited();
    status('Text style applied.');
  };
  $('layer-fit').onclick = () => {
    for (const target of editItems()) fitElement(target);
    inspector();
    edited();
  };
  $('layer-copy').onclick = () => {
    const elements = current().elements;
    const copies=editItems().slice().sort((a,b)=>elements.indexOf(a)-elements.indexOf(b)).map(el=>structuredClone(el));
    const page=pageSize(current()), dx=Math.min(20,...copies.map(el=>page.w-el.x-el.w));
    const dy=Math.min(20,...copies.map(el=>page.h-el.y-el.h));
    for (const copy of copies) {delete copy.cellId; copy.x+=dx; copy.y+=dy;}
    const start=elements.length;
    elements.push(...copies);
    chooseObjects(copies.map((_,i)=>start+i));
    edited();
  };
  function deleteSelectedObject() {
    if (collageEditor) {collageEditor.deletePhoto(); return;}
    if (!obj() || drag) return;
    endEdit();
    materializeSelection();
    for (const index of keys().sort((a,b)=>b-a)) current().elements.splice(index, 1);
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
      const targets=new Set(editItems()), elements=current().elements;
      const order=[...targets].sort((a,b)=>d*(elements.indexOf(b)-elements.indexOf(a)));
      let moved=false;
      for (const el of order) {
        const at=elements.indexOf(el), to=at+d, neighbor=elements[to];
        if (!neighbor || neighbor.photoLayers || targets.has(neighbor)) continue;
        [elements[at],elements[to]]=[neighbor,el]; moved=true;
      }
      if (!moved) return;
      chooseObjects([...targets].map(el=>elements.indexOf(el)));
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
