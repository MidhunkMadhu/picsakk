import {backgrounds, drawBackground} from './backgrounds.js';
import {readPhotoFile} from './collage-editor.js';
import {pageSize} from './dimensions.js';
import {loadImage, paintBackground} from './render.js';

export function editBackground({slide, dialog, readFile, isAndroid, apply}) {
  dialog('Slide background', `
    <fieldset id="bg-source"><legend>Background</legend>
      <label><input type="radio" name="bg-source" value="color">Custom color</label>
      <label><input type="radio" name="bg-source" value="picture">Picture</label>
      <label><input type="radio" name="bg-source" value="preset">Presets</label>
      <label><input type="radio" name="bg-source" value="transparent">Transparent</label>
    </fieldset>
    <input id="bg-custom" type="color" aria-label="Choose custom color">
    <div id="bg-photo"><button id="bg-choose">Choose picture…</button>
      <input hidden type="file" id="bg-file" accept="image/png,image/jpeg,image/webp,image/gif">
      <span id="bg-message" role="status"></span></div>
    <div id="bg-presets"><label>Collection<select id="bg-collection"></select></label>
      <div id="bg-grid" aria-label="Background presets"></div></div>
    <canvas id="bg-preview" aria-label="Background preview"></canvas>
    <div id="bg-adjust" class="fx-pair">
      <label class="fx-control">Opacity <output id="bg-alpha-value"></output><input type="range" id="bg-alpha" min="0" max="100"></label>
      <label class="fx-control">Blur <output id="bg-blur-value"></output><input type="range" id="bg-blur" min="0" max="40"></label>
    </div>
    <label class="check"><input type="checkbox" id="bg-everywhere">Apply to every slide</label>
    <button id="bg-apply" class="primary">Apply background</button>`);
  const $ = id => document.getElementById(id);
  const modal = $('dialog'), modes = $('bg-source'), custom = $('bg-custom'), files = $('bg-file');
  const message = $('bg-message'), choose = $('bg-choose'), done = $('bg-apply');
  const canvas = $('bg-preview'), ctx = canvas.getContext('2d'), page = pageSize(slide);
  const scale = Math.min(420 / page.w, 180 / page.h);
  canvas.width = Math.max(1, Math.round(page.w * scale));
  canvas.height = Math.max(1, Math.round(page.h * scale));
  const style = slide.style, alpha = $('bg-alpha'), blur = $('bg-blur');
  let picture = null, src = style.backgroundImage || '', loading = false;
  let preset = backgrounds.find(p => p.id === style.background_preset) || backgrounds[0];
  let mode = src ? 'picture' : style.background_preset ? 'preset' : style.backgroundOpacity === 0 ? 'transparent' : 'color';
  modes.querySelector('[value="' + mode + '"]').checked = true;
  custom.value = style.background;
  alpha.value = mode === 'transparent' ? 100 : style.backgroundOpacity ?? 100;
  blur.value = style.backgroundBlur ?? 0;
  if (isAndroid) files.accept = 'image/*';

  function settings() {
    return {
      background: mode === 'preset' ? preset.color : custom.value,
      background_preset: mode === 'preset' ? preset.id : '',
      backgroundImage: mode === 'picture' ? src : '',
      backgroundOpacity: mode === 'transparent' ? 0 : +alpha.value,
      backgroundBlur: +blur.value
    };
  }
  function preview() {
    const photo = mode === 'picture';
    custom.hidden = mode !== 'color';
    $('bg-photo').hidden = !photo;
    $('bg-presets').hidden = mode !== 'preset';
    $('bg-adjust').hidden = mode === 'transparent';
    blur.closest('label').hidden = mode === 'color' || (mode === 'preset' && preset.group === 'Plain');
    choose.textContent = src ? 'Replace picture…' : 'Choose picture…';
    done.disabled = photo && (loading || !picture);
    $('bg-alpha-value').value = alpha.value + '%';
    $('bg-blur-value').value = blur.value + ' px';
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (photo && !picture) return;
    ctx.save();
    ctx.scale(canvas.width / page.w, canvas.height / page.h);
    paintBackground(ctx, page, settings(), photo ? picture : null);
    ctx.restore();
  }

  const collection = $('bg-collection'), grid = $('bg-grid');
  collection.add(new Option('All presets', ''));
  for (const group of new Set(backgrounds.map(p => p.group))) collection.add(new Option(group, group));
  function showPresets() {
    grid.replaceChildren();
    for (const p of backgrounds.filter(p => !collection.value || p.group === collection.value)) {
      const button = document.createElement('button'), swatch = document.createElement('canvas');
      swatch.width = 180;
      swatch.height = 100;
      const brush = swatch.getContext('2d');
      brush.scale(swatch.width / 1080, swatch.height / 1080);
      drawBackground(brush, p.id, p.color);
      button.append(swatch, document.createTextNode(p.name));
      button.setAttribute('aria-pressed', String(p.id === preset.id));
      button.onclick = () => {
        grid.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
        button.setAttribute('aria-pressed', 'true');
        preset = p;
        preview();
      };
      grid.append(button);
    }
  }
  collection.onchange = showPresets;
  modes.onchange = e => {
    mode = e.target.value;
    if (mode === 'preset' && !grid.childElementCount) showPresets();
    preview();
  };
  if (mode === 'preset') showPresets();
  alpha.oninput = blur.oninput = custom.oninput = preview;

  let request = 0;
  async function loadPicture(file) {
    const id = ++request;
    const active = () => id === request && modal.open && canvas.isConnected;
    loading = true;
    message.textContent = 'Loading picture…';
    preview();
    try {
      const next = file ? await readPhotoFile(file, readFile) : src;
      const image = await loadImage(next);
      if (!active()) return;
      src = next;
      picture = image;
      message.textContent = '';
    } catch (error) {
      if (active()) message.textContent = error.message;
    } finally {
      if (active()) {
        loading = false;
        preview();
      }
    }
  }
  choose.onclick = () => files.click();
  files.onchange = () => {
    const file = files.files[0];
    files.value = '';
    if (file) loadPicture(file);
  };
  done.onclick = () => {
    apply(settings(), $('bg-everywhere').checked);
    modal.close();
  };
  if (src) loadPicture();
  else preview();
}
