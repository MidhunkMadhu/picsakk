import {pageSize} from './dimensions.js';
import {canPickFolder, destination, exportKind, exportSlides, nativeApp, safeName} from './save.js';
const $ = id => document.getElementById(id);
export function showExport(project, index, dialog, status) {
  const count = project.slides.length, name = safeName(project.name);
  const android = nativeApp === 'Android';
  const destinationControl = android ?
      '<label class="check"><input type="checkbox" id="export-dest">Choose another folder…</label>' :
      '<label>Save to<select id="export-dest"><option value="default">Default downloads</option></select></label>';
  dialog(
      'Export pictures',
      '<div class="pair"><label>Slides<select id="export-scope"><option value="all">All slides</option><option value="current">Current slide</option><option value="selected">Selected slides</option></select></label><label>PNG resolution<select id="export-size"></select></label></div><div id="export-picks" hidden></div>' + destinationControl + '<p id="export-summary"></p><button id="export-go" class="primary">Export pictures</button><p id="export-error" role="status"></p><div id="individual-files"></div>');
  const page = pageSize(project.slides[index]);
  const dimensions = size => [page.width, page.height].map(n => Math.max(1, Math.round(n * size / 2160)));
  for (const size of [2160, 1080, 3240]) {
    const wh = dimensions(size);
    if (Math.max(...wh) <= 4096)
      $('export-size').add(new Option(wh.join(' × ') + (size === 2160 ? ' · Project size' : ''), size));
  }
  const picks = $('export-picks'), go = $('export-go'), scope = $('export-scope'), dest = $('export-dest'),
        message = $('export-error');
  if (!nativeApp) dest.add(new Option('Download individually', 'individual'));
  if (!android && canPickFolder) dest.add(new Option('Choose a folder…', 'choose'));
  const checkboxes = project.slides.map((s, i) => {
    const l = document.createElement('label'), c = document.createElement('input');
    c.type = 'checkbox';
    c.checked = i === index;
    l.append(c, 'Slide ' + (i + 1));
    picks.append(l);
    c.onchange = update;
    return c;
  });
  const selected = () => project.slides.map((_, i) => i)
                             .filter(
                                 i => scope.value === 'all' ||
                                     (scope.value === 'current' ? i === index : checkboxes[i].checked));
  function update() {
    const n = selected().length;
    picks.hidden = scope.value !== 'selected';
    go.disabled = !n;
    if (!nativeApp) {
      const opt = dest.querySelector('[value=individual]');
      opt.disabled = n < 2 || n > 30;
      if (opt.disabled && dest.value === 'individual') dest.value = 'default';
    }
    let summary = 'Select at least one slide.';
    if (n) {
      const k = exportKind(n);
      summary = k === 'png'           ? 'One PNG image.' :
          k === 'zip'                 ? n + ' PNGs in one ZIP archive.' :
          dest.value === 'individual' ? n + ' separate PNG download links.' :
          !canPickFolder ? n + ' individual PNG downloads. This browser does not support writing a folder.' :
                           n + ' PNGs in a new project folder.' +
              (!nativeApp ? ' Your browser will ask you to select the parent folder.' : '');
    }
    $('export-summary').textContent = summary;
  }
  scope.onchange = dest.onchange = update;
  update();
  go.onclick = async () => {
    const indices = selected(), side = +$('export-size').value;
    if (!indices.length) return;
    const modal = $('dialog');
    const oldCancel = modal.oncancel;
    modal.oncancel = e => e.preventDefault();
    const outside = modal.onclick;
    modal.onclick = null;
    const controls = [...modal.querySelectorAll('button,select,input')];
    controls.forEach(c => c.disabled = true);
    message.textContent = '';
    $('individual-files').replaceChildren();
    let writer;
    try {
      // The chooser must start while the export button's user gesture is active.
      writer = dest.value === 'individual' ?
          {individual: true} :
          await destination(name, exportKind(indices.length), android ? dest.checked : dest.value === 'choose');
      const files =
          await exportSlides(project.slides, indices, side, name, writer, t => message.textContent = t);
      if (files) {
        const urls = [];
        for (const [file, blob] of files) {
          const a = document.createElement('a');
          a.textContent = file;
          a.download = file;
          a.href = URL.createObjectURL(blob);
          urls.push(a.href);
          $('individual-files').append(a);
        }
        modal.addEventListener('close', () => urls.forEach(url => URL.revokeObjectURL(url)), {once: true});
        message.textContent = 'Choose each file to download it.';
      } else {
        status(
            'Exported ' + indices.length + ' slide' + (indices.length === 1 ? '' : 's') + ' at ' + dimensions(side).join(' × ') + ' to ' + writer.location + '.');
        modal.close();
      }
    } catch (error) {
      message.textContent = error.name === 'AbortError' ? 'Export canceled.' : error.message;
    } finally {
      try {
        await writer?.end?.();
      } catch (e) {
        status(e.message, true);
      }
      controls.forEach(c => c.disabled = false);
      modal.onclick = outside;
      modal.oncancel = oldCancel;
      update();
    }
  };
}
