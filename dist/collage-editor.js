import {arrangeSlots, bounded, collageLayouts, drawCollage, normalizeCrop, photoRect, slotRect} from './collage.js';
import {loadImage} from './render.js';

const $ = id => document.getElementById(id);
const emptySlot = () => ({src: '', ...normalizeCrop()});

function dividerMove(slots, index, axis) {
  const size = axis === 'x' ? 'w' : 'h', other = axis === 'x' ? 'y' : 'x', span = axis === 'x' ? 'h' : 'w';
  const base = slots[index], edge = base[axis] + base[size];
  const nearly = v => Math.abs(v - edge) < .000001;
  const near = slots.filter(s => nearly(s[axis] + s[size]) || nearly(s[axis]));
  // Include all touching cells at a T junction, but keep independent rows separate.
  let start = base[other], end = start + base[span], count = 0, joined;
  do {
    joined = near.filter(s => s[other] < end - 1e-8 && s[other] + s[span] > start + 1e-8);
    if (joined.length === count) break;
    count = joined.length;
    for (const s of joined) {
      start = Math.min(start, s[other]);
      end = Math.max(end, s[other] + s[span]);
    }
  } while (true);
  const links = joined.map(s => ({s, pos: s[axis], length: s[size], before: nearly(s[axis] + s[size])}));
  let low = 0 - edge, high = 1 - edge;
  for (const l of links) {
    const min = Math.min(.035, l.length / 2);
    if (l.before) low = Math.max(low, min - l.length);
    else high = Math.min(high, l.length - min);
  }
  return delta => {
    const d = bounded(delta, low, high, 0);
    for (const l of links) {
      l.s[axis] = l.before ? l.pos : l.pos + d;
      l.s[size] = l.length + (l.before ? d : -d);
    }
  };
}

export function editCollage({dialog, readFile, page, existing, apply}) {
  const model = existing ? structuredClone(existing) : {
    type: 'collage', x: 0, y: 0, w: page.w, h: page.h, layout: 'Grid',
    gap: 12, corner: 0, frameColor: '#ffffff', slots: [emptySlot(), emptySlot()]
  };
  if (!existing) arrangeSlots(model.slots, model.layout);
  dialog(existing ? 'Edit collage' : 'Create collage', `
    <div id="collage-editor">
      <div class="collage-preview"><div id="collage-board"><canvas aria-hidden="true"></canvas><div id="collage-hits"></div></div></div>
      <div class="collage-tools">
        <label>Layout<select id="collage-layout"></select></label>
        <div class="pair"><button id="collage-add">＋ Photo slot</button><button id="collage-import">Add photos…</button></div>
        <input hidden type="file" id="collage-files" multiple accept="image/png,image/jpeg,image/webp,image/gif">
        <label>Dividers<input id="collage-gap" type="range" min="0" max="100"></label>
        <label>Rounded corners<input id="collage-corner" type="range" min="0" max="300"></label>
        <label>Frame color<input id="collage-frameColor" type="color"></label>
        <h3 id="slot-heading"></h3>
        <label>Zoom<input id="slot-zoom" type="range" min="1" max="8" step=".01"></label>
        <div class="pair"><label>Horizontal crop<input id="slot-panX" type="range" min="0" max="1" step=".01"></label><label>Vertical crop<input id="slot-panY" type="range" min="0" max="1" step=".01"></label></div>
        <div class="pair"><button id="slot-replace">Choose photo…</button><button id="slot-remove">Remove slot</button></div>
        <p id="collage-message" role="status"></p><button id="collage-apply" class="primary">Apply collage</button>
      </div>
    </div>`);
  const root = $('collage-editor'), board = $('collage-board'), hits = $('collage-hits');
  const message = $('collage-message'), files = $('collage-files'), go = $('collage-apply');
  const canvas = board.querySelector('canvas'), images = new Map();
  let selected = 0, busy = false, importTarget = null;
  const active = () => model.slots[selected];
  const live = () => root.isConnected && $('dialog').open;
  board.style.setProperty('--collage-ratio', String(model.w / model.h));
  $('collage-layout').replaceChildren(...collageLayouts.map(v => new Option(v, v)));
  $('collage-layout').value = model.layout;

  function paint() {
    const width = Math.max(1, board.clientWidth), height = Math.max(1, board.clientHeight);
    const density = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(width * density), h = Math.round(height * density);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(w / model.w, 0, 0, h / model.h, 0, 0);
    drawCollage(ctx, model, model.slots.map(s => images.get(s.src)));
    for (const el of hits.children) {
      const index = +el.dataset.index, s = model.slots[index], r = slotRect(model, s);
      const x = r.x / model.w, y = r.y / model.h, sw = r.w / model.w, sh = r.h / model.h;
      if (!el.dataset.handle) {
        Object.assign(el.style, {left:x*100+'%', top:y*100+'%', width:sw*100+'%', height:sh*100+'%'});
        el.style.borderRadius = Math.min(model.corner, r.w / 2, r.h / 2) * width / model.w + 'px';
        el.setAttribute('aria-pressed', String(index === selected));
      } else {
        const handle = el.dataset.handle;
        let px = s.x + s.w / 2, py = s.y + s.h / 2;
        if (handle === 'x' || handle === 'resize') px = s.x + s.w;
        if (handle === 'y' || handle === 'resize') py = s.y + s.h;
        if (handle === 'move') { px = s.x; py = s.y; }
        el.style.left = 100 * px + '%'; el.style.top = 100 * py + '%';
      }
    }
  }
  function controls() {
    const s = active();
    $('slot-heading').textContent = 'Photo ' + (selected + 1) + ' of ' + model.slots.length;
    for (const key of ['zoom', 'panX', 'panY']) {
      const field = $('slot-' + key);
      field.value = s[key] ?? normalizeCrop()[key];
      field.disabled = !s.src;
    }
    $('slot-replace').textContent = s.src ? 'Replace photo…' : 'Choose photo…';
    $('slot-remove').disabled = model.slots.length === 1;
    go.disabled = busy || !model.slots.some(s => s.src);
  }
  function rebuild() {
    const cells = [], handles = [];
    function button(list, index, label, handle = '') {
      const b = document.createElement('button');
      b.dataset.index = index;
      b.setAttribute('aria-label', label); b.title = label;
      if (handle) b.dataset.handle = handle;
      list.push(b);
      return b;
    }
    model.slots.forEach((s, i) => {
      const b = button(cells, i, (s.src ? 'Select' : 'Add') + ' photo ' + (i + 1));
      if (!s.src) { b.textContent = '+'; b.className = 'empty-slot'; }
      if (model.layout === 'Freestyle') {
        if (i === selected) {
          button(handles, i, 'Move photo frame', 'move').textContent = '✥';
          button(handles, i, 'Resize photo frame', 'resize').textContent = '↘';
        }
      } else {
        if (s.x + s.w < .999999) button(handles, i, 'Resize vertical divider', 'x').textContent = '↔';
        if (s.y + s.h < .999999) button(handles, i, 'Resize horizontal divider', 'y').textContent = '↕';
      }
    });
    hits.replaceChildren(...cells, ...handles);
    controls(); paint();
  }
  function choose(index) {
    if (busy) return;
    importTarget = index;
    files.multiple = index === null;
    files.click();
  }
  hits.onclick = e => {
    const b = e.target.closest('button');
    if (!b || b.dataset.handle) return;
    selected = +b.dataset.index;
    if (!active().src) choose(selected);
    rebuild();
  };
  function motion(b) {
    const index = +b.dataset.index, s = model.slots[index], handle = b.dataset.handle;
    if (handle === 'x' || handle === 'y') {
      const move = dividerMove(model.slots, index, handle);
      return (x, y) => move(handle === 'x' ? x : y);
    }
    const before = {...s};
    if (handle === 'move') return (x, y) => {
      s.x = bounded(before.x + x, 0, 1 - s.w, before.x);
      s.y = bounded(before.y + y, 0, 1 - s.h, before.y);
    };
    if (handle === 'resize') return (x, y) => {
      s.w = bounded(before.w + x, Math.min(.04, before.w), 1 - s.x, before.w);
      s.h = bounded(before.h + y, Math.min(.04, before.h), 1 - s.y, before.h);
    };
    const image = images.get(s.src);
    if (!image) return null;
    const frame = slotRect(model, s), r = photoRect(frame, image, s, true);
    return (x, y) => {
      if (r.w > frame.w + .01) s.panX = bounded(before.panX - x * model.w / (r.w - frame.w), 0, 1, .5);
      if (r.h > frame.h + .01) s.panY = bounded(before.panY - y * model.h / (r.h - frame.h), 0, 1, .5);
    };
  }
  let drag = null;
  hits.onpointerdown = e => {
    const b = e.target.closest('button');
    if (!b || !e.isPrimary || e.button !== 0 || busy) return;
    const move = motion(b);
    if (!move) return;
    selected = +b.dataset.index; controls(); paint();
    b.setPointerCapture(e.pointerId);
    drag = {id:e.pointerId, x:e.clientX, y:e.clientY, move};
  };
  hits.onpointermove = e => {
    if (drag?.id !== e.pointerId) return;
    drag.move((e.clientX-drag.x)/board.clientWidth, (e.clientY-drag.y)/board.clientHeight);
    controls(); paint();
  };
  hits.onpointerup = hits.onpointercancel = () => {drag = null;};
  hits.onkeydown = e => {
    const b = e.target.closest('[data-handle]');
    if (!b || !['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    motion(b)((e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0) * .01,
              (e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0) * .01);
    paint();
  };
  $('collage-layout').onchange = e => {
    model.layout = e.target.value;
    arrangeSlots(model.slots, model.layout); rebuild();
  };
  $('collage-add').onclick = () => {
    selected = model.slots.push(emptySlot()) - 1;
    arrangeSlots(model.slots, model.layout); rebuild();
  };
  $('slot-remove').onclick = () => {
    model.slots.splice(selected, 1); selected = Math.min(selected, model.slots.length - 1);
    arrangeSlots(model.slots, model.layout); rebuild();
  };
  for (const key of ['gap','corner','frameColor']) {
    const field = $('collage-' + key);
    field.value = model[key];
    field.oninput = () => {model[key] = field.type === 'color' ? field.value : +field.value; paint();};
  }
  for (const key of ['zoom','panX','panY']) {
    $('slot-' + key).oninput = e => {active()[key] = +e.target.value; paint();};
  }
  $('collage-import').onclick = () => choose(null);
  $('slot-replace').onclick = () => choose(selected);
  files.onchange = async () => {
    const picked = [...files.files], target = importTarget;
    files.value = '';
    if (!picked.length) return;
    busy = true; root.inert = true; controls(); message.textContent = 'Loading photos…';
    try {
      const batch = [];
      for (const file of picked) {
        if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw Error('Choose PNG, JPEG, WebP or GIF photos.');
        const src = await readFile(file), img = await loadImage(src);
        if (!live()) return;
        batch.push({src, img});
      }
      const oldLength = model.slots.length;
      const vacant = model.slots.map((s, i) => s.src ? -1 : i).filter(i => i >= 0);
      for (const {src, img} of batch) {
        const i = target ?? vacant.shift() ?? model.slots.length;
        if (i === model.slots.length) model.slots.push(emptySlot());
        Object.assign(model.slots[i], {src}, normalizeCrop());
        images.set(src, img); selected = i;
      }
      if (model.slots.length !== oldLength) arrangeSlots(model.slots, model.layout);
      message.textContent = '';
    } catch (e) { message.textContent = e.message; }
    finally {busy = false; root.inert = false; if (live()) rebuild();}
  };
  go.onclick = () => {if (!busy) {apply(model); $('dialog').close();}};
  const observer = new ResizeObserver(paint);
  observer.observe(board);
  $('dialog').addEventListener('close', () => observer.disconnect(), {once:true});
  rebuild();
  for (const src of new Set(model.slots.map(s => s.src).filter(Boolean))) {
    loadImage(src).then(img => {if (live()) {images.set(src, img); paint();}}).catch(e => {message.textContent = e.message;});
  }
}
