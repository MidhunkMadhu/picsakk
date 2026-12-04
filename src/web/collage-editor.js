import {arrangeSlots, bounded, collageLayouts, maxGridSide, normalizeCrop, photoRect, collagePhotoFrame, validGrid} from './collage.js';
import {cropPhoto} from './crop-editor.js';
import {loadImage} from './render.js';

const $ = id => document.getElementById(id);
const emptySlot = () => ({src: '', ...normalizeCrop()});

export async function readPhotoFile(file, readFile) {
  // Gallery providers can return a JPEG or PNG with an empty or generic MIME type.
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const tag = String.fromCharCode(...header);
  let type;
  if (header[0] === 255 && header[1] === 216 && header[2] === 255) type = 'image/jpeg';
  else if (tag.startsWith('\x89PNG\r\n\x1a\n')) type = 'image/png';
  else if (tag.startsWith('GIF87a') || tag.startsWith('GIF89a')) type = 'image/gif';
  else if (tag.startsWith('RIFF') && tag.slice(8) === 'WEBP') type = 'image/webp';
  if (type) return readFile(file.slice(0, file.size, type));

  // Preserve other gallery raster formats as PNG when the device can decode them.
  if (tag.slice(4, 8) === 'ftyp' || tag.startsWith('BM')) {
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 4096 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (png) return readFile(png);
    } catch {
      // Some gallery formats are only readable by the gallery itself.
    } finally { bitmap?.close(); }
  }
  throw Error('Could not open ' + (file.name || 'this photo') + '. Choose a JPEG, PNG, WebP or GIF.');
}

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

export function createCollage(dialog, page, make) {
  const slots = Array.from({length: 4}, emptySlot);
  arrangeSlots(slots, 'Grid', 2);
  const model = {type: 'collage', x: 0, y: 0, w: page.w, h: page.h, layout: 'Grid',
    gridRows: 2, gridColumns: 2, slots, gap: 12, corner: 0, frameColor: '#ffffff'};
  chooseLayout(dialog, model, () => make(model), 'Make collage');
}

const templateSizes = {Grid: 4, Featured: 3, Rows: 3, Columns: 3, Filmstrip: 4,
  Mosaic: 6, Pinwheel: 5, Postcards: 4, Freestyle: 4};

function chooseLayout(dialog, model, apply, action = 'Use layout') {
  const photoCount = model.slots.filter(s => s.src).length;
  let layout = model.layout;
  dialog('Choose collage layout', `
    <div id="collage-picker">
      <div id="collage-templates" role="group" aria-label="Layouts"></div>
      <div class="pair" id="grid-size">
        <label>Rows<input id="grid-rows" type="number" inputmode="numeric" min="1" max="${maxGridSide}" step="1"></label>
        <label>Columns<input id="grid-columns" type="number" inputmode="numeric" min="1" max="${maxGridSide}" step="1"></label>
      </div>
      <p id="layout-summary" role="status"></p><button id="use-layout" class="primary">${action}</button>
    </div>`);
  const gallery = $('collage-templates'), rows = $('grid-rows'), cols = $('grid-columns');
  gallery.style.setProperty('--layout-ratio', String(model.w / model.h));
  const initialCols = model.gridColumns || Math.min(maxGridSide, Math.ceil(Math.sqrt(model.slots.length)));
  cols.value = initialCols;
  rows.value = model.gridRows || Math.min(maxGridSide, Math.ceil(model.slots.length / initialCols));
  function countFor(name) {
    if (name === 'Grid') return rows.valueAsNumber * cols.valueAsNumber;
    if (name === 'Pinwheel') return 5;
    return name === model.layout ? model.slots.length : Math.max(templateSizes[name], photoCount);
  }
  function refresh() {
    const gridOK = validGrid(rows.valueAsNumber, cols.valueAsNumber);
    for (const card of gallery.children) {
      const name = card.dataset.layout, preview = card.firstElementChild;
      card.setAttribute('aria-pressed', String(name === layout));
      const count = countFor(name);
      const unchanged = name === model.layout && (name !== 'Grid' ||
          (rows.valueAsNumber === model.gridRows && cols.valueAsNumber === model.gridColumns));
      const cells = unchanged ? model.slots :
          Array.from({length: name === 'Grid' && !gridOK ? 0 : count}, emptySlot);
      if (!unchanged) arrangeSlots(cells, name, cols.valueAsNumber);
      preview.replaceChildren(...cells.map(s => {
        const cell = document.createElement('span');
        Object.assign(cell.style, {left: s.x*100+'%', top: s.y*100+'%', width: s.w*100+'%', height: s.h*100+'%'});
        return cell;
      }));
    }
    $('grid-size').hidden = layout !== 'Grid';
    const count = countFor(layout), invalid = layout === 'Grid' && !gridOK;
    $('use-layout').disabled = invalid || count < photoCount;
    $('layout-summary').textContent = invalid ? 'Enter whole numbers from 1 to ' + maxGridSide + '.' :
      count < photoCount ? 'This layout has ' + count + ' slots for your ' + photoCount + ' photos. Choose a larger layout.' :
      count + (count === 1 ? ' photo slot' : ' photo slots');
  }
  for (const name of collageLayouts) {
    const card = document.createElement('button'), preview = document.createElement('span');
    card.type = 'button'; card.dataset.layout = name; preview.className = 'layout-preview';
    preview.setAttribute('aria-hidden', 'true');
    card.append(preview, document.createTextNode(name));
    card.onclick = () => {layout = name; refresh();};
    gallery.append(card);
  }
  rows.oninput = cols.oninput = refresh;
  $('use-layout').onclick = () => {
    const count = countFor(layout);
    if ($('use-layout').disabled) return;
    $('dialog').close();
    if (layout === model.layout && (layout !== 'Grid' ||
        (rows.valueAsNumber === model.gridRows && cols.valueAsNumber === model.gridColumns))) {
      if (action === 'Make collage') apply();
      return;
    }
    // Keep occupied slots and their crop settings when a smaller template is chosen.
    let remove = model.slots.length - count;
    model.slots = model.slots.filter(s => {
      if (!s.src && remove > 0) { remove--; return false; }
      return true;
    });
    while (model.slots.length < count) model.slots.push(emptySlot());
    model.layout = layout;
    model.gridRows = layout === 'Grid' ? rows.valueAsNumber : undefined;
    model.gridColumns = layout === 'Grid' ? cols.valueAsNumber : undefined;
    for (const slot of model.slots) delete slot.customFrame;
    arrangeSlots(model.slots, layout, model.gridColumns);
    apply();
  };
  refresh();
  gallery.querySelector('[aria-pressed="true"]').focus();
}

export function editCollage({dialog, readFile, page, existing, save, finish, selectionChanged}) {
  const model = existing;
  const root = document.createElement('div'), board = document.createElement('div');
  const bar = document.createElement('div');
  bar.id = 'collage-toolbar';
  bar.innerHTML = '<button id="collage-layout" aria-haspopup="dialog"></button><button id="collage-import">Add photos…</button><button id="collage-done">Finish collage</button>';
  document.querySelector('.stage .mat').before(bar);
  root.id = 'collage-editor'; root.className = 'controls collage-tools';
  root.innerHTML = `
      <label>Dividers<input id="collage-gap" type="range" min="0" max="100"></label>
      <label>Rounded corners<input id="collage-corner" type="range" min="0" max="300"></label>
      <label>Frame color<input id="collage-frameColor" type="color"></label>
      <h3 id="slot-heading"></h3>
      <button id="slot-crop">Crop photo</button>
      <button id="slot-replace">Choose photo…</button>
      <button id="collage-add">Add photo slot</button>
      <input hidden type="file" id="collage-files" multiple accept="image/png,image/jpeg,image/webp,image/gif">`;
  const message = document.createElement('p');
  message.id = 'collage-message'; message.setAttribute('role', 'status'); bar.after(message);
  $('selection-pane').before(root);
  board.id = 'collage-overlay'; board.innerHTML = '<div id="collage-hits"></div>';
  $('board').append(board);
  $('hit-layer').inert = true;
  $('insert-collage').setAttribute('aria-pressed', 'true');
  Object.assign(board.style, {left:model.x/page.w*100+'%', top:model.y/page.h*100+'%',
    width:model.w/page.w*100+'%', height:model.h/page.h*100+'%'});
  const hits = $('collage-hits'), files = $('collage-files'), images = new Map();
  if (window.CarouselAndroid) files.accept = 'image/*';
  const zoom = model.zoom || 1;
  hits.style.transformOrigin = (model.panX ?? .5)*100+'% '+(model.panY ?? .5)*100+'%';
  hits.style.transform = 'scale('+zoom+')';
  let selected = 0, busy = false, importTarget = null;
  const active = () => model.slots[selected], live = () => board.isConnected;
  const fixed = () => !!model.gridRows || model.layout === 'Pinwheel';
  function paint() {
    const width = board.clientWidth;
    for (const el of hits.children) {
      const index = +el.dataset.index, s = model.slots[index], r = collagePhotoFrame(model, s);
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
    $('slot-crop').disabled = !s.src || busy;
    $('slot-replace').textContent = s.src ? 'Replace photo…' : 'Choose photo…';
    $('collage-layout').textContent = 'Choose layout · ' + (model.gridRows ? model.gridRows + ' × ' + model.gridColumns + ' Grid' : model.layout);
    $('collage-add').hidden = fixed();
    selectionChanged(!!s.src && !busy);
    $('collage-import').disabled = busy || (fixed() && model.slots.every(s => s.src));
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
      if (model.layout === 'Freestyle' || model.layout === 'Postcards') {
        if (i === selected) {
          button(handles, i, 'Move photo frame', 'move').textContent = '✥';
          button(handles, i, 'Resize photo frame', 'resize').textContent = '↘';
        }
      } else if (i === selected) {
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
    files.value = '';
    files.click();
  }
  hits.onclick = e => {
    const b = e.target.closest('button');
    if (!b || b.dataset.handle) return;
    selected = +b.dataset.index;
    rebuild();
    if (!active().src) choose(selected);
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
    const frame = collagePhotoFrame(model, s), r = photoRect(frame, image, s, true);
    return (x, y) => {
      if (before.cropRect) {
        const c=before.cropRect;
        s.cropRect={...c,x:bounded(c.x-x*model.w/r.w,0,1-c.w,c.x),y:bounded(c.y-y*model.h/r.h,0,1-c.h,c.y)};
        return;
      }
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
    drag = {before: model.slots.map(s => ({...s})), moved:false, id:e.pointerId, x:e.clientX, y:e.clientY, move};
  };
  hits.onpointermove = e => {
    if (drag?.id !== e.pointerId) return;
    drag.moved = true;
    drag.move((e.clientX-drag.x)/(board.clientWidth*zoom), (e.clientY-drag.y)/(board.clientHeight*zoom));
    save(model, null, true);
    controls(); paint();
  };
  hits.onpointerup = hits.onpointercancel = e => {
    if (drag?.id !== e.pointerId) return;
    if (drag.moved) {
      if (e.type === 'pointercancel') model.slots = drag.before;
      save(model, null, e.type === 'pointercancel');
    }
    drag = null; controls(); paint();
  };
  hits.onkeydown = e => {
    const b = e.target.closest('[data-handle]');
    if (!b || !['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    motion(b)((e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0) * .01,
              (e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0) * .01);
    paint(); save(model);
  };
  $('collage-done').onclick = finish;
  $('collage-layout').onclick = () => chooseLayout(dialog, model, () => {
    if (!live()) return;
    selected = Math.min(selected, model.slots.length - 1);
    rebuild(); save(model);
  });
  $('collage-add').onclick = () => {
    selected = model.slots.push(emptySlot()) - 1;
    arrangeSlots(model.slots, model.layout); rebuild(); save(model);
  };
  function deletePhoto() {
    if (!active().src || busy || drag) return;
    delete active().customFrame;
    Object.assign(active(), emptySlot());
    rebuild(); save(model);
    hits.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
  }
  for (const key of ['gap','corner','frameColor']) {
    const field = $('collage-' + key);
    field.value = model[key];
    field.oninput = () => {model[key] = field.type === 'color' ? field.value : +field.value; paint(); save(model, field);};
  }
  $('slot-crop').onclick=()=>{
    const slot=active(), src=slot.src;
    cropPhoto({dialog,src,frame:collagePhotoFrame(model,slot),crop:slot,cover:true,fixed:true,apply:rect=>{
      if (!live() || slot.src!==src) return;
      Object.assign(slot,normalizeCrop({cropRect:rect})); save(model); paint();
    }});
  };
  $('collage-import').onclick = () => choose(null);
  $('slot-replace').onclick = () => choose(selected);
  files.onchange = async () => {
    const picked = [...files.files], target = importTarget;
    if (!picked.length) return;
    if (target === null && fixed() && picked.length > model.slots.filter(s => !s.src).length) {
      message.textContent = 'Choose a larger layout to fit these photos.'; return;
    }
    busy = true; root.inert = true; bar.inert = true; hits.inert = true; controls(); message.textContent = 'Loading photos…';
    try {
      const batch = [];
      for (const file of picked) {
        const src = await readPhotoFile(file, readFile), img = await loadImage(src);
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
      save(model); message.textContent = '';
    } catch (e) { message.textContent = e.message; }
    finally {files.value = ''; busy = false; root.inert = false; bar.inert = false; hits.inert = false; if (live()) rebuild();}
  };
  const observer = new ResizeObserver(paint);
  observer.observe(board);

  rebuild();
  for (const src of new Set(model.slots.map(s => s.src).filter(Boolean))) {
    loadImage(src).then(img => {if (live()) {images.set(src, img); paint();}}).catch(e => {message.textContent = e.message;});
  }
  function close() {
    if (drag?.moved) save(model);
    observer.disconnect(); board.remove(); bar.remove(); root.remove(); message.remove();
    $('hit-layer').inert = false;
    $('insert-collage').setAttribute('aria-pressed', 'false');
  }
  return {close, deletePhoto};
}
