import {makePdf} from './pdf.js';
import {makePowerPoint} from './powerpoint.js';
import {attachWindowControls} from './window-controls.js';
import {pageSize, resizePage, setPreviewSize} from './dimensions.js';
import {readDraft, writeDraft} from './draft.js';
import {showExport} from './export-panel.js';
import {languages} from './font-catalog.js';
import {blankProject, displayProjectName, openProject} from './project.js';
import {fits, paginate, paint, prepare, registerCustom} from './render.js';
import {canPickFolder, destination, nativeApp, nativeCall, safeName} from './save.js';
import {cropPhoto} from './crop-editor.js';
import {attachSurface} from './surface.js';

const $ = id => document.getElementById(id);
const paths = {
  collage: 'M3 3h18v18H3z M12 3v18 M12 12h9',
  image: 'M3 4h18v16H3z M3 16l5-5 5 5 3-3 5 5 M15 8h1',
  spark: 'M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z',
  pen: 'M3 18c4-5 8-11 13-14 3-2 5 0 2 4-4 5-11 10-13 9s3-5 5-3l1 3c3 2 4-4 6-2l1 2h3',
  install: 'M12 3v11m-4-4 4 4 4-4 M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4',
  download: 'M12 3v12m-5-5 5 5 5-5 M4 16v4h16v-4',
  folder: 'M3 7V5h7l2 3h9v12H3z',
  square: 'M4 4h16v16H4z',
  plus: 'M12 5v14 M5 12h14',
  sidebar: 'M3 4h18v16H3z M9 4v16 M5 8h2 M5 12h2 M5 16h2',
  layers: 'm3 8 9-5 9 5-9 5z M3 12l9 5 9-5 M3 16l9 5 9-5',
  'align-left': 'M3 5h18 M3 10h11 M3 15h18 M3 20h11',
  'align-center': 'M3 5h18 M7 10h10 M3 15h18 M7 20h10',
  'align-right': 'M3 5h18 M10 10h11 M3 15h18 M10 20h11',
  'align-justify': 'M3 5h18 M3 10h18 M3 15h18 M3 20h18',
  spacing: 'M6 3v18 M3 6l3-3 3 3 M3 18l3 3 3-3 M12 5h9 M12 12h9 M12 19h9',
  left: 'm14 6-6 6 6 6',
  right: 'm10 6 6 6-6 6',
  undo: 'M9 4 3 10l6 6 M4 10h10a7 7 0 0 1 7 7v3',
  redo: 'm15 4 6 6-6 6 M20 10H10a7 7 0 0 0-7 7v3',
  copy: 'M8 8h12v13H8z M16 5V3H4v13h1',
  trash: 'M3 6h18 M9 6V3h6v3 M6 6l1 14h10l1-14 M10 10v6m4-6v6',
  settings: 'M10 3h4l.5 2.5 2 .9 2.2-1.1 2 3.4-1.8 1.7v3.2l1.8 1.7-2 3.4-2.2-1.1-2 .9L14 21h-4l-.5-2.5-2-.9-2.2 1.1-2-3.4 1.8-1.7v-3.2L3.3 8.7l2-3.4 2.2 1.1 2-.9z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  sliders: 'M4 7h8m4 0h4 M4 17h3m5 0h8 M12 4v6 M9 14v6',
  type: 'M4 6V4h16v2 M12 4v16 M8 20h8',
  palette:
      'M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-4c-2-2 0-3 2-3h2c5-1 2-11-6-11z M7 10h.1 M10 7h.1 M15 7h.1 M17 10h.1',
  fit: 'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
  close: 'm6 6 12 12M18 6 6 18'
};
function iconMarkup(name) {
  return '<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="' +
      paths[name] + '"/></svg>';
}
for (const el of document.querySelectorAll('[data-icon]')) el.outerHTML = iconMarkup(el.dataset.icon);
let surface, dirty = false, ready = false, storedSnapshot, group = null, lastEdit = 0;
const history = [], future = [];
let project = blankProject(), index = 0, renderId = 0, timer, installPrompt = null;
const previewEdges = new Map([['fast', 540], ['balanced', 720], ['high', 1080]]);
const qualityKey = 'picsakk-preview-quality';
let previewQuality = nativeApp === 'Android' ? 'balanced' : 'high';
const projectMenuLabel = nativeApp === 'Android' ? 'File options' : 'Project options';
try {
  const saved = localStorage.getItem(qualityKey);
  if (previewEdges.has(saved)) previewQuality = saved;
} catch {
  // The preference still works for this session when storage is unavailable.
}
function sizePreview() {
  setPreviewSize($('canvas'), current(), previewEdges.get(previewQuality));
}
const customNames = [], styleFields = [
  'foreground', 'accent', 'art', 'align', 'vertical', 'margin', 'line_height', 'paragraph_gap',
  'bold', 'signature', 'numbers', 'image_mode', 'image_opacity', 'backgroundOpacity', 'backgroundBlur',
  'photoOpacity', 'photoBlur'
];
const current = () => project.slides[index];
const langOf = () => languages.find(l => l.id === current().lang);
const pad = n => String(n).padStart(2, '0');
function status(msg = '', error = false) {
  $('status').textContent = msg;
  $('status').classList.toggle('error', error);
}
function report(err) {
  status(err.message || String(err), true);
}
let writing = null;
async function saveDraft() {
  clearTimeout(timer);
  if (writing) {
    if (!await writing) return false;
    return dirty ? saveDraft() : true;
  }
  if (!ready || !dirty) return true;
  dirty = false;
  writing =
      writeDraft(projectSnapshot())
          .then(() => true)
          .catch(() => {
            dirty = true;
            status('Draft storage is unavailable. Use ' + projectMenuLabel + ' → Save project before closing.', true);
            return false;
          })
          .finally(() => {
            writing = null;
          });
  if (!await writing) return false;
  return dirty ? saveDraft() : true;
}
function projectSnapshot() {
  return {
    ...project,
    slides: project.slides.map(s => ({...s, style: {...s.style}, elements: s.elements.map(e => ({...e}))}))
  };
}
function record() {
  return {project: projectSnapshot(), index};
}
function updateHistory() {
  $('undo').disabled = !history.length;
  $('redo').disabled = !future.length;
}
let lastEditedBox;
function changed(field = null) {
  const key = surface?.editingText;
  const box = field === $('inline-text') && Number.isInteger(key) ? current().elements[key] : null;
  const now = performance.now();
  const sameGroup = field && field === group && box === lastEditedBox && now - lastEdit <= 900;
  if (!sameGroup) {
    history.push(storedSnapshot);
    if (history.length > 35) history.shift();
  }
  lastEditedBox = box;
  if (sameGroup && box) {
    // The rest of the slide and project were already copied at the start of this edit.
    storedSnapshot.project.slides[index].elements[key] = {...current().elements[key]};
  } else storedSnapshot = record();
  group = field;
  lastEdit = now;
  future.length = 0;
  updateHistory();
  dirty = true;
  clearTimeout(timer);
  timer = setTimeout(saveDraft, 250);
}
function travel(from, to) {
  if (!from.length) return;
  to.push(record());
  const state = from.pop();
  project = state.project;
  selectSlide(Math.min(state.index, project.slides.length - 1));
  storedSnapshot = record();
  group = null;
  dirty = true;
  saveDraft();
  updateHistory();
}
function resetHistory() {
  history.length = future.length = 0;
  storedSnapshot = record();
  group = null;
  updateHistory();
}
function replaceProject(next) {
  clearTimeout(timer);
  project = next;
  selectSlide(0);
  resetHistory();
  dirty = true;
  saveDraft();
}
$('undo').onclick = () => travel(history, future);
$('redo').onclick = () => travel(future, history);
document.addEventListener('keydown', e => {
  if (e.isComposing || $('dialog').open || e.altKey || !(e.ctrlKey || e.metaKey)) return;
  if (e.key.toLowerCase() === 'z' && !e.target.isContentEditable && !e.target.matches('textarea,input')) {
    e.preventDefault();
    e.shiftKey ? travel(future, history) : travel(history, future);
  }
});
window.addEventListener('pagehide', saveDraft);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveDraft();
});
window.carouselFlush = saveDraft;
function sync() {
  const slide = current(), s = slide.style;
  const {width, height} = pageSize(slide);
  $('format-size').textContent = width + ' × ' + height + ' px';
  $('board').style.setProperty('--ratio', width / height);
  sizePreview();
  for (const field of styleFields) {
    const el = $(field);
    if (el.type === 'checkbox')
      el.checked = s[field];
    else
      el.value = s[field];
    if (el.dataset.unit) $(field + '-value').value = el.value + ' ' + el.dataset.unit;
  }
  $('remove-image').disabled = !slide.image;
  $('slide-photo-crop').hidden = !slide.image;
  $('page').textContent = pad(index + 1) + ' / ' + pad(project.slides.length);
  $('count').textContent = project.slides.length;
  $('preview-count').textContent = 'Slide ' + (index + 1) + ' of ' + project.slides.length;
  $('prev').disabled = !index;
  $('next').disabled = index === project.slides.length - 1;
  $('delete').disabled = project.slides.length === 1;
}
let dragIndex = -1;
function selectSlide(n) {
  surface?.reset();
  group = null;
  index = n;
  if (storedSnapshot) storedSnapshot.index = n;
  sync();
  render(true);
}
function moveSlide(from, to) {
  if (to < 0 || to >= project.slides.length || from === to) return;
  project.slides.splice(to, 0, project.slides.splice(from, 1)[0]);
  changed();
  selectSlide(to);
}
const compactViewport = matchMedia('(max-width:680px)');
const slideRail = $('slide-rail'), toggleSlides = $('toggle-slides');
function showThumbnails(open) {
  const visibilityChanged = open === slideRail.hidden;
  slideRail.hidden = !open;
  slideRail.parentElement.classList.toggle('slides-hidden', !open);
  toggleSlides.setAttribute('aria-expanded', String(open));
  toggleSlides.title = open ? 'Hide slide thumbnails' : 'Show slide thumbnails';
  if (ready && visibilityChanged) render(true);
}
toggleSlides.onclick = () => showThumbnails(slideRail.hidden);
compactViewport.addEventListener('change', () => showThumbnails(!compactViewport.matches));
showThumbnails(!compactViewport.matches);

function deleteSlide(slide) {
  const target = project.slides.indexOf(slide);
  if (target < 0 || project.slides.length < 2) return;
  project.slides.splice(target, 1);
  changed();
  selectSlide(target < index ? index - 1 : Math.min(index, project.slides.length - 1));
}
function slideActions(slide) {
  const at = project.slides.indexOf(slide);
  if (at < 0 || $('dialog').open) return;
  dialog('Slide ' + (at + 1), '');
  const actions = [
    ['Insert slide after', () => insertAfter(at)],
    ['Duplicate slide', () => insertAfter(at, true)],
    ['Move slide up', () => moveSlide(at, at - 1), at === 0],
    ['Move slide down', () => moveSlide(at, at + 1), at === project.slides.length - 1],
    ['Delete slide', () => deleteSlide(slide), project.slides.length === 1]
  ];
  for (const [label, action, disabled] of actions) {
    const button = document.createElement('button');
    button.textContent = label;
    button.disabled = !!disabled;
    button.onclick = () => {
      $('dialog').close();
      action();
      thumbnails.children[index]?.focus();
    };
    $('dialog-body').append(button);
  }
  $('dialog-body').firstElementChild.focus();
}
const thumbnails = $('slides');
let thumbnailHold = null;
function cancelThumbnailHold() {
  clearTimeout(thumbnailHold?.timer);
  thumbnailHold = null;
}
thumbnails.addEventListener('pointerdown', e => {
  cancelThumbnailHold();
  const thumb = e.target.closest('.thumb');
  if (!thumb || e.pointerType === 'mouse' || !e.isPrimary || e.button !== 0) return;
  const slide = project.slides[[...thumbnails.children].indexOf(thumb)];
  thumbnailHold = {x:e.clientX, y:e.clientY, id:e.pointerId, timer:setTimeout(() => {
    cancelThumbnailHold();
    if (thumb.isConnected) slideActions(slide);
  }, 550)};
});
thumbnails.addEventListener('pointermove', e => {
  if (thumbnailHold?.id === e.pointerId &&
      Math.hypot(e.clientX-thumbnailHold.x, e.clientY-thumbnailHold.y) > 10) cancelThumbnailHold();
});
for (const event of ['pointerup','pointercancel','lostpointercapture','scroll'])
  thumbnails.addEventListener(event, cancelThumbnailHold);

function rail() {
  $('slides').replaceChildren(...project.slides.map((slide, i) => {
    const b = document.createElement('button');
    b.className = 'thumb' + (i === index ? ' active' : '');
    b.draggable = true;
    const caption = slide.title || slide.text || slide.elements.find(el => el.type === 'text')?.text || '';
    b.setAttribute('aria-label', 'Slide ' + (i + 1) + (caption ? ' ' + caption.slice(0, 70) : ''));
    b.setAttribute('aria-current', String(i === index));
    b.title = 'Right-click or long-press for slide actions. Up and Down select a slide. Alt + arrow keys reorder.';
    b.setAttribute('aria-haspopup', 'dialog');
    const n = document.createElement('span');
    n.textContent = pad(i + 1);
    const c = document.createElement('canvas');
    setPreviewSize(c, slide, 216);

    b.append(n, c);
    b.onclick = () => {
      if ($('dialog').open) return;
      selectSlide(i);
      thumbnails.children[i].focus({preventScroll:true});
    };
    b.oncontextmenu = e => {
      e.preventDefault();
      cancelThumbnailHold();
      slideActions(slide);
    };
    b.ondragstart = e => {
      if (thumbnailHold || $('dialog').open) {e.preventDefault(); return;}
      dragIndex = i;
      e.dataTransfer.setData('text/plain', String(i));
    };
    b.ondragover = e => e.preventDefault();
    b.ondrop = e => {
      e.preventDefault();
      if (dragIndex >= 0) moveSlide(dragIndex, i);
      dragIndex = -1;
    };
    b.ondragend = () => {
      dragIndex = -1;
    };
    b.onkeydown = e => {
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
        e.preventDefault();
        slideActions(slide);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      const vertical = e.key === 'ArrowUp' || e.key === 'ArrowDown';
      if (!vertical && !(e.altKey && ['ArrowLeft', 'ArrowRight'].includes(e.key))) return;
      e.preventDefault();
      const next = i + (['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 1);
      if (next < 0 || next >= project.slides.length) return;
      if (e.altKey) moveSlide(i, next);
      else selectSlide(next);
      thumbnails.children[next].focus();
    };
    return b;
  }));
}
let previewAssets, previewSlide;
function previewGesture() {
  const slide = current();
  if (previewSlide === slide && previewAssets) paint($('canvas'), slide, index, project.slides.length, previewAssets, surface?.editingText);
}
async function render(all = false) {
  const revision = ++renderId, slides = project.slides;
  if (all && !slideRail.hidden) rail();
  const draw = async (slide, i) => {
    const img = await prepare(slide);
    if (revision !== renderId || slides[i] !== slide) return;
    const c = !slideRail.hidden && $('slides').children[i]?.querySelector('canvas');
    if (c) paint(c, slide, i, slides.length, img);
    if (i === index) {
      previewSlide = slide;
      previewAssets = img;
      previewGesture();
      surface?.drawHits();
      $('canvas').setAttribute(
          'aria-label',
          [slide.title, slide.text, ...slide.elements.filter(el => el.type === 'text').map(el => el.text)]
                  .filter(Boolean)
                  .join('. ') ||
              (slide.elements.some(el => el.type === 'collage') ? 'Photo collage' : 'Blank slide'));
      const overflow = nativeApp !== 'Android' && !fits(slide);
      $('preview-count').textContent =
          overflow ? 'Text overflows · use Fit text' : 'Slide ' + (i + 1) + ' of ' + slides.length;
      $('preview-count').style.color = overflow ? '#993e24' : '';
    }
  };
  try {
    if (slideRail.hidden) {
      await draw(slides[index], index);
    } else {
      await Promise.all(slides.map(async (slide, i) => {
        const thumb = $('slides').children[i];
        if (!all && i !== index && thumb.dataset.ready) return;
        await draw(slide, i);
        if (revision === renderId) thumb.dataset.ready = '1';
      }));
    }
  } catch (e) {
    if (revision === renderId) report(e);
  }
}
let typingPreview;
function edited(field = null) {
  changed(field);
  clearTimeout(typingPreview);
  if (nativeApp === 'Android' && field === $('inline-text')) {
    // The editable surface already shows each keystroke. Repaint thumbnails after a pause.
    typingPreview = setTimeout(() => render(), 160);
  } else render();
}
for (const id of styleFields) {
  const el = $(id);
  el.addEventListener(el.type === 'number' ? 'change' : 'input', () => {
    if (el.type === 'number' && (!el.value || !el.validity.valid)) {
      el.value = current().style[id];
      return;
    }
    if (el.dataset.unit) $(id + '-value').value = el.value + ' ' + el.dataset.unit;
    current().style[id] = el.type === 'checkbox' ? el.checked :
        ['number', 'range'].includes(el.type)    ? +el.value :
                                                   el.value;
    edited(el.type === 'range' ? el : null);
  });
}
$('prev').onclick = () => selectSlide(index - 1);
$('next').onclick = () => selectSlide(index + 1);
function insertAfter(at, duplicate = false) {
  const source = project.slides[at];
  const slide = duplicate ? structuredClone(source) : {
    width:source.width, height:source.height, lang:source.lang, style:{...source.style},
    title:'', text:'', image:'', elements:[]
  };
  project.slides.splice(at + 1, 0, slide);
  changed();
  selectSlide(at + 1);
}
$('add').onclick = () => insertAfter(index);
$('duplicate').onclick = () => insertAfter(index, true);
$('delete').onclick = () => {
  if (project.slides.length > 1 && confirm('Delete this slide?')) deleteSlide(current());
};
$('apply').onclick = () => {
  if (!confirm('Apply this slide’s appearance to every slide?')) return;
  const style = current().style;
  for (const slide of project.slides) slide.style = {...style};
  changed();
  render(true);
};
function dialog(title, html) {
  $('dialog-heading').textContent = title;
  $('dialog-body').innerHTML = html;
  if (!$('dialog').open) $('dialog').showModal();
}
$('close').onclick = () => $('dialog').close();
$('dialog').addEventListener('cancel', event => {
  if ($('source')) event.preventDefault();
});
$('dialog').onclick = e => {
  if (e.target === $('dialog') && !$('source')) {
    const r = e.target.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      e.target.close();
  }
};
async function saveProject(choose = false) {
  const name = safeName(project.name),
        blob = new Blob([JSON.stringify(project, null, 2)], {type: 'application/json'});
  let writer;
  try {
    writer = await destination(name, 'json', choose);
    await writer.write(name + '.json', blob);
    status('Saved editable project to ' + writer.location + '.');
    return true;
  } catch (e) {
    if (e.name !== 'AbortError') report(e);
    return false;
  } finally {
    await writer?.end?.();
  }
}
function documentExport(format) {
  const powerpoint = format === 'pptx';
  const label = powerpoint ? 'PowerPoint' : 'PDF';
  const options = powerpoint ? '<label>Slide contents<select id="document-layout"><option value="editable">Editable text</option><option value="image">Exact appearance</option></select></label>' : '';
  dialog('Save as ' + label, options +
      '<p id="document-help"></p><label class="check" id="document-folder"><input type="checkbox" id="document-choose">Choose another folder…</label>' +
      '<button class="primary" id="document-save">Save ' + label + '</button><p id="document-status" role="status"></p>');
  const layout = $('document-layout');
  function help() {
    $('document-help').textContent = layout?.value === 'editable' ?
        'Text boxes can be edited in PowerPoint. Fonts and text effects may look different there.' :
        'Each slide is saved as a full-resolution image on its own page.';
  }
  help();
  if (layout) layout.onchange = help;
  $('document-folder').hidden = !canPickFolder;
  $('document-save').onclick = async () => {
    const modal = $('dialog'), info = $('document-status'), choose = $('document-choose').checked;
    const controls = [...modal.querySelectorAll('button,input,select')];
    const outside = modal.onclick, cancel = modal.oncancel;
    const name = safeName(project.name), snapshot = projectSnapshot();
    controls.forEach(control => control.disabled = true);
    modal.onclick = null;
    modal.oncancel = event => event.preventDefault();
    let writer;
    try {
      writer = await destination(name, format, choose);
      const progress = (at, total) => info.textContent = 'Preparing slide ' + at + ' of ' + total + '…';
      const blob = powerpoint ? await makePowerPoint(snapshot, progress, layout.value === 'editable') :
          await makePdf(snapshot, progress);
      await writer.write(name + '.' + format, blob);
      status('Saved ' + label + ' to ' + writer.location + '.');
      modal.close();
    } catch (error) {
      info.textContent = error.name === 'AbortError' ? 'Save canceled.' : error.message;
    } finally {
      try { await writer?.end?.(); } catch (error) { report(error); }
      controls.forEach(control => control.disabled = false);
      modal.onclick = outside;
      modal.oncancel = cancel;
    }
  };
}
const sizeFields = `
  <label>Slide format<select id="size-preset">
    <option value="2160x2160">Square · 1:1</option>
    <option value="2160x2700">Portrait · 4:5</option>
    <option value="1080x1920">Reels, Stories, Status &amp; Shorts · 9:16</option>
    <option value="1920x1080">Landscape · 16:9</option>
    <option value="">Custom</option>
  </select></label>
  <p id="vertical-format-help" hidden>1080 × 1920 px for Instagram and Facebook Reels or Stories, WhatsApp Status, and YouTube Shorts.</p>
  <div class="pair"><label>Width (px)<input type="number" id="page-width" required min="64" max="4096"></label><label>Height (px)<input type="number" id="page-height" required min="64" max="4096"></label></div>`;
function sizeControls(width, height) {
  const w = $('page-width'), h = $('page-height'), preset = $('size-preset');
  w.value = width;
  h.value = height;
  const showFormatHelp = () => { $('vertical-format-help').hidden = preset.value !== '1080x1920'; };
  const match = () => {
    const value = w.value + 'x' + h.value;
    preset.value = [...preset.options].some(o => o.value === value) ? value : '';
    showFormatHelp();
  };
  w.oninput = h.oninput = match;
  match();
  preset.onchange = () => {
    if (preset.value) [w.value, h.value] = preset.value.split('x');
    else w.focus();
    showFormatHelp();
  };
  return () => w.reportValidity() && h.reportValidity() ? [+w.value, +h.value] : null;
}
$('resize-page').onclick = () => {
  dialog('Resize slides', sizeFields + '<p>Applies to every slide in this project.</p><button id="apply-size" class="primary">Resize slides</button>');
  const read = sizeControls(current().width ?? 2160, current().height ?? 2160);
  $('apply-size').onclick = () => {
    const size = read();
    if (!size) return;
    for (const slide of project.slides) resizePage(slide, ...size);
    selectSlide(index);
    changed();
    $('dialog').close();
  };
};
function newProject() {
  dialog(
      'Start a new project?',
      '<p id="replace-warning"></p>' + sizeFields + '<div class="dialog-actions"><button id="cancel-new">Cancel</button><button id="backup-draft">Save a copy</button><button class="primary" id="confirm-new">Replace draft and start</button></div>');
  const read = sizeControls(2160, 2160);
  const title = displayProjectName(project.name);
  $('replace-warning').textContent = 'Starting a new project will delete the current local draft' +
      (title ? ' of “' + title + '”' : '') + '. Any JSON copies you saved will still be available.';
  $('cancel-new').onclick = () => $('dialog').close();
  $('backup-draft').onclick = async () => {
    if (await saveProject() && $('replace-warning'))
      $('replace-warning').textContent = 'A copy was saved. Choose Replace draft and start to continue.';
  };
  $('confirm-new').onclick = () => {
    const size = read();
    if (!size) return;
    replaceProject(blankProject(undefined, ...size));
    $('dialog').close();
    status('New project created with one blank slide.');
  };
  $('cancel-new').focus();
}
window.carouselNewProject = () => {
  if (ready && !$('dialog').open) newProject();
};
$('project').onclick = () => {
  dialog(
      projectMenuLabel,
      '<button id="new-project">New project…</button><button id="open-json">Open project…</button><button id="save-json">Save project</button><button id="save-as">Save project to another folder…</button><button id="save-pptx">Save as PowerPoint…</button><button id="save-pdf">Save as PDF…</button><label>Preview quality<select id="preview-quality" aria-describedby="quality-help"><option value="fast">Fast</option><option value="balanced">Balanced</option><option value="high">High</option></select></label><p id="quality-help">Fast draws fewer pixels while editing. Choose PNG resolution when you export.</p><button id="credits">Font credits</button><div class="dialog-actions"><button id="earlier">Move slide earlier</button><button id="later">Move slide later</button></div><p id="project-info"></p>');
  const quality = $('preview-quality');
  quality.value = previewQuality;
  quality.onchange = () => {
    previewQuality = quality.value;
    sizePreview();
    render();
    try {
      localStorage.setItem(qualityKey, previewQuality);
    } catch {
      status('Preview quality set for this session.');
    }
  };
  $('project-info').textContent =
      'Picsakk ' + document.querySelector('meta[name=application-version]').content +
      ' · Drafts save on this device. Save a JSON copy to continue on another device.';
  $('save-pptx').onclick = () => documentExport('pptx');
  $('save-pdf').onclick = () => documentExport('pdf');
  $('open-json').onclick = () => $('project-file').click();
  $('new-project').onclick = newProject;
  $('save-as').hidden = !canPickFolder;
  $('save-json').onclick = async () => {
    if (await saveProject()) $('dialog').close();
  };
  $('save-as').onclick = async () => {
    if (await saveProject(true)) $('dialog').close();
  };
  $('credits').onclick = async () => {
    dialog('Font credits', '<pre id="credits-text"></pre>');
    const field = $('credits-text');
    try {
      field.textContent = typeof embeddedCredits === 'string' ?
          embeddedCredits :
          await (await fetch('./fonts/licenses/Credits.txt')).text();
    } catch {
      field.textContent = 'See the bundled fonts/licenses folder.';
    }
  };
  $('earlier').disabled = !index;
  $('later').disabled = index === project.slides.length - 1;
  $('earlier').onclick = () => {
    $('dialog').close();
    moveSlide(index, index - 1);
  };
  $('later').onclick = () => {
    $('dialog').close();
    moveSlide(index, index + 1);
  };
};
function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(Error('The file could not be read.'));
    reader.readAsDataURL(file);
  });
}
$('project-file').onchange = async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const opened = openProject(JSON.parse(await f.text()), customNames);
    await Promise.all(opened.project.slides.map(prepare));
    if (!confirm('Replace the current carousel with this project?')) return;
    replaceProject(opened.project);
    $('dialog').close();
    const title = displayProjectName(opened.project.name);
    status(opened.warning || (title ? 'Opened “' + title + '”.' : 'Project opened.'));
  } catch (err) {
    $('dialog').close();
    report(err);
  }
};
$('slide-photo-crop').onclick = () => {
  const slide=current(), src=slide.image, s=slide.style, cover=s.image_mode==='Watermark';
  const page=pageSize(slide);
  cropPhoto({dialog, src, cover, fixed:cover, frame:cover ? page : {w:page.w-2*s.margin,h:360},
    crop:{cropRect:slide.photoCrop,zoom:s.photoZoom,panX:s.photoPanX,panY:s.photoPanY}, apply:rect=>{
      if (current()!==slide || slide.image!==src) return;
      slide.photoCrop=rect; Object.assign(s,{photoZoom:1,photoPanX:.5,photoPanY:.5}); edited();
    }});
};
$('pick-image').onclick = () => $('image-file').click();
$('remove-image').onclick = () => {
  current().image = '';
  delete current().photoCrop;
  sync();
  edited();
};
$('image-file').onchange = async e => {
  const f = e.target.files[0], s = current();
  e.target.value = '';
  if (!f) return;
  try {
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(f.type))
      throw Error('Choose a PNG, JPEG, WebP or GIF image.');
    const image = await readFile(f);
    await prepare({...s, image});
    s.image = image;
    delete s.photoCrop;
    Object.assign(s.style,{photoZoom:1,photoPanX:.5,photoPanY:.5});
    sync();
    changed();
    render(true);
  } catch (err) {
    report(err);
  }
};
$('font-upload').onclick = () => $('font-file').click();
$('font-file').onchange = async e => {
  const f = e.target.files[0], slide = current();
  e.target.value = '';
  if (!f) return;
  try {
    const family = 'Custom ' + f.name.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\.[^.]+$/, '');
    const face = new FontFace(family, await f.arrayBuffer());
    await face.load();
    document.fonts.add(face);
    if (!customNames.includes(family)) customNames.push(family);
    registerCustom(family);
    slide.style.autoTypography = false;
    slide.style.family = family;
    sync();
    surface.inspector();
    edited();
    status('Custom font loaded for this session. Reload the font before opening this project elsewhere.');
  } catch (err) {
    report(err);
  }
};
$('compose').onclick = () => {
  dialog(
      'Auto carousel maker',
      '<label>Full text<textarea id="source" rows="9" dir="auto"></textarea></label><p>Start each paragraph on a new line. Slides fill to the bottom margin, including lines from the next paragraph when there is room. Use --- on its own line for a slide break.</p><label class="check"><input type="checkbox" id="separate">One paragraph per slide</label><div class="pair"><label>Text size<input id="auto-size" type="number" min="16" max="140" value="42" required></label><label>Word target (optional)<input id="auto-words" type="number" min="1" max="120" placeholder="Fit to slide"></label></div><label>Start text at (% from top of first slide)<input id="first-start" type="number" min="0" max="100" step="any" placeholder="Default"></label><p>Generation replaces the current slides. You can undo it.</p><button id="generate" class="primary">Replace slides / Make carousel</button><p id="gen-error" role="status"></p>');
  $('source').value = project.source;
  $('first-start').value = project.slides[0].startPercent ?? '';
  const generate = $('generate');
  generate.onclick = async () => {
    if (!$('first-start').reportValidity() || !$('auto-size').reportValidity() || !$('auto-words').reportValidity()) return;
    const maxWords = $('auto-words').value ? $('auto-words').valueAsNumber : Infinity;
    const source = $('source').value, separate = $('separate').checked,
          template = {...current(), style: {...current().style, size: +$('auto-size').value, autoTypography: true, family: langOf().fonts[0]}};
    if (!source.trim()) {
      $('gen-error').textContent = 'Enter some text first.';
      return;
    }
    $('generate').disabled = true;
    try {
      await prepare({...template, text: source, title: '', image: '', elements: []});
      if (!$('dialog').open || $('generate') !== generate) return;
      const slides = paginate(source, template, separate, maxWords, $('first-start').valueAsNumber);
      if (!slides.length) throw Error('Add text between the slide breaks.');
      project.source = source;
      project.slides = slides;
      selectSlide(0);
      changed();
      $('dialog').close();
      status('Generated ' + slides.length + ' slides.');
    } catch (err) {
      if ($('dialog').open && $('generate') === generate) $('gen-error').textContent = err.message;
    } finally {
      generate.disabled = false;
    }
  };
};
$('export').onclick = () => showExport(project, index, dialog, status);
function attachAndroidSlideTools() {
  const stage = document.querySelector('.stage');
  const row = document.createElement('div');
  row.className = 'android-slide-actions';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', 'Slide actions');
  const more = document.createElement('button');
  more.type = 'button';
  more.textContent = 'Options';
  more.setAttribute('aria-haspopup', 'dialog');
  more.setAttribute('aria-controls', 'dialog');
  const settings = $('slide-settings'), photo = $('insert-image');
  const stickers = document.createElement('button');
  stickers.id = 'insert-sticker';
  stickers.type = 'button';
  stickers.innerHTML = iconMarkup('spark');
  stickers.setAttribute('aria-haspopup', 'dialog');
  $('insert-symbol').textContent = 'Symbols';
  settings.innerHTML = iconMarkup('settings');
  for (const [button, label] of [[settings, 'Settings'], [photo, 'Add photo'], [stickers, 'Stickers'], [$('insert-text'), 'Add text'],
                                 [$('layer-delete'), 'Delete object'], [$('undo'), 'Undo'], [$('redo'), 'Redo']]) {
    button.replaceChildren(button.querySelector('svg'));
    button.setAttribute('aria-label', label);
    button.title = label;
  }
  $('compose').after($('layer-delete'));
  row.append($('insert-text'), photo, settings, stickers, more);
  const commands = [...stage.querySelectorAll('.stage-head button, .insert-bar button, .stage-foot .tools button'), $('add')];

  const formatRow = stage.querySelector('.format-row'), ribbon = $('text-ribbon');
  const alignment = document.createElement('fieldset');
  alignment.id = 'android-alignment';
  alignment.setAttribute('aria-label', 'Text alignment and appearance');
  alignment.disabled = ribbon.disabled;
  alignment.append(ribbon.querySelector('[aria-label="Alignment"]'), ribbon.querySelector('.ribbon-color'), $('more-format'));
  ribbon.before(alignment);
  for (const input of ribbon.querySelectorAll('input[type=number]')) input.inputMode = 'decimal';
  document.querySelector('.document-head').after(ribbon);
  stage.querySelector('.mat').after(formatRow, row, $('extra-format'));

  more.onclick = () => {
    dialog('Options', '<div class="android-option-list"></div>');
    const list = $('dialog-body').firstElementChild;
    for (const command of commands) {
      if (command.hidden || getComputedStyle(command).display === 'none') continue;
      const button = document.createElement('button');
      button.textContent = command.getAttribute('aria-label') || command.textContent.trim();
      button.disabled = command.disabled;
      if (command.hasAttribute('aria-pressed'))
        button.setAttribute('aria-pressed', command.getAttribute('aria-pressed'));
      button.onclick = () => {
        $('dialog').close();
        command.click();
      };
      list.append(button);
    }
  };
}

if (!nativeApp || nativeApp === 'macOS') {
  const toolbar = document.querySelector('.document-head .format');
  const footer = document.querySelector('.stage-foot');
  const dimensions = $('format-size');
  const sizeInfo = document.createElement('span');
  sizeInfo.className = 'slide-dimensions';
  sizeInfo.append(dimensions.previousElementSibling, dimensions);
  toolbar.classList.add('slide-commands');
  toolbar.append($('slide-settings'), $('multi-select'));
  footer.querySelector('.tools').before($('preview-count'), $('select-objects'), $('layer-delete'));
  function placeDimensions() {
    if (compactViewport.matches) $('preview-count').before(sizeInfo);
    else toolbar.prepend(sizeInfo);
  }
  compactViewport.addEventListener('change',placeDimensions);
  placeDimensions();
  document.querySelector('.stage-head').remove();
}
if (nativeApp === 'Android') {
  document.body.classList.add('android-editor');
  document.querySelector('.brand').lastChild.textContent = 'Picsakk Editor';
  $('project').querySelector('span').textContent = projectMenuLabel;
  $('project').setAttribute('aria-label', projectMenuLabel);
  $('export').lastChild.textContent = 'Save';
  $('export').title = 'Save slides as PNGs';
  attachAndroidSlideTools();
  const modal = $('dialog'), editor = $('inline-text'), deleteObject = $('layer-delete');
  const multiSelect = $('multi-select'), inspector = $('inspector');
  const updateBack = () => window.CarouselAndroid.setEditorBackEnabled(
      modal.open || !inspector.hidden || !editor.hidden || deleteObject.dataset.selected === 'true' || multiSelect.getAttribute('aria-pressed') === 'true');
  const observer = new MutationObserver(updateBack);
  observer.observe(multiSelect, {attributes:true, attributeFilter:['aria-pressed']});
  observer.observe(modal, {attributes: true, attributeFilter: ['open']});
  observer.observe(deleteObject, {attributes:true, attributeFilter:['data-selected']});
  for (const control of [editor, inspector])
    observer.observe(control, {attributes: true, attributeFilter: ['hidden']});
  updateBack();
  window.carouselBack = () => {
    if (modal.open) {
      if (modal.dispatchEvent(new Event('cancel', {cancelable: true}))) modal.close();
    } else if (!editor.hidden) {
      editor.blur();
    } else if (deleteObject.dataset.selected === 'true' || multiSelect.getAttribute('aria-pressed') === 'true') {
      surface.reset();
      surface.drawHits();
      $('close-settings').click();
    } else if (!inspector.hidden) {
      $('close-settings').click();
    }
  };
}
attachWindowControls(saveDraft, report);
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  installPrompt = e;
});
window.addEventListener('appinstalled', () => {
  $('install').hidden = true;
});
if (matchMedia('(display-mode: standalone)').matches || location.protocol === 'file:')
  $('install').hidden = true;
$('install').onclick = async () => {
  if (installPrompt) {
    const p = installPrompt;
    installPrompt = null;
    await p.prompt();
    await p.userChoice;
    return;
  }
  dialog(
      'Install Picsakk',
      '<p><b>Android</b><br>Open this site in Chrome. In the browser menu, choose Add to home screen, then Install.</p><p><b>macOS and Linux</b><br>In Chrome, use the install icon in the address bar or choose Install page as app in the browser menu. On macOS Sonoma or newer, Safari also offers File → Add to Dock.</p><p id="offline-state"></p>');
  $('offline-state').textContent = offlineMessage;
};
let offlineMessage = 'Offline resources are being prepared.';
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js')
      .then(() => navigator.serviceWorker.ready)
      .then(() => {
        offlineMessage = 'The editor and bundled typefaces are ready for offline use.';
        if ($('offline-state')) $('offline-state').textContent = offlineMessage;
      })
      .catch(() => {
        offlineMessage = 'Offline setup was unavailable. Reopen the site while connected.';
      });
} else
  offlineMessage = 'Use the HTTPS web version to install from a browser.';
surface = attachSurface({
  isAndroid: nativeApp === 'Android',
  current,
  previewGesture,
  edited,
  render,
  dialog,
  readFile,
  status,
  sync,
  customNames,
  slides: () => project.slides,
  changed
});
async function start() {
  document.querySelector('main').inert = document.querySelector('header').inert = true;
  try {
    const saved = await readDraft();
    if (saved) {
      const opened = openProject(saved);
      project = opened.project;
      if (opened.warning) status(opened.warning, true);
    }
  } catch {
    status('The previous draft could not be opened.', true);
  }
  ready = true;
  resetHistory();
  sync();
  surface.inspector();
  await render(true);
  document.querySelector('main').inert = document.querySelector('header').inert = false;
}
start();
