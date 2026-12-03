import {loadImage} from './render.js';
import {nativeApp, nativeCall} from './save.js';

const $ = id => document.getElementById(id);
const desktopHandle = !nativeApp && new URLSearchParams(location.search).has('desktop') &&
    typeof window.showOpenFilePicker === 'function';
function imageType(file) {
  const suffix = file.name.split('.').pop().toLowerCase();
  return file.type || ({
           png: 'image/png',
           jpg: 'image/jpeg',
           jpeg: 'image/jpeg',
           gif: 'image/gif',
           webp: 'image/webp',
           svg: 'image/svg+xml'
         })[suffix];
}
let shelf;
function database() {
  if (!shelf)
    shelf = new Promise((resolve, reject) => {
      const req = indexedDB.open('picsakk-brand-library', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('assets', {keyPath: 'id'});
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        shelf = null;
        reject(req.error);
      };
    });
  return shelf;
}
async function storeAsset(method, value) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('assets', method === 'getAll' ? 'readonly' : 'readwrite');
    const store = tx.objectStore('assets');
    const req = method === 'getAll' ? store.getAll() : store[method](value);
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error || Error('Could not save your brand library.'));
  });
}
function readUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(Error('Could not read the file.'));
    r.readAsDataURL(file);
  });
}
async function nativeImage(ref) {
  const parts = [];
  for (let offset = 0;; offset += 196608) {
    const chunk = await nativeCall('brandRead', {ref, offset});
    parts.push(chunk);
    if (chunk.length < 262144) break;
  }
  return parts.join('');
}
async function imageData(asset) {
  let src = asset.src;
  if (asset.ref) src = 'data:' + asset.mime + ';base64,' + await nativeImage(asset.ref);
  if (asset.handle) {
    if (await asset.handle.requestPermission({mode: 'read'}) !== 'granted')
      throw Error('File access is required. Use Relink to choose the image again.');
    const file = await asset.handle.getFile();
    src = await readUrl(file.slice(0, file.size, asset.mime));
  }
  const image = await loadImage(src);
  if (!image.naturalWidth || !image.naturalHeight) throw Error('This image has no usable dimensions.');
  if (asset.mime === 'image/svg+xml') {
    const c = document.createElement('canvas'), scale = 3240 / Math.max(image.width, image.height);
    c.width = Math.max(1, Math.round(image.width * scale));
    c.height = Math.max(1, Math.round(image.height * scale));
    c.getContext('2d').drawImage(image, 0, 0, c.width, c.height);
    src = c.toDataURL('image/png');
    c.width = c.height = 1;
  }
  return {src, w: image.width, h: image.height, image};
}
function thumbnail(img) {
  const c = document.createElement('canvas'), scale = Math.min(1, 120 / Math.max(img.width, img.height));
  c.width = Math.max(1, Math.round(img.width * scale));
  c.height = Math.max(1, Math.round(img.height * scale));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}
function id() {
  return crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
}
export function attachBrandLibrary({dialog, status, insert}) {
  const input = $('brand-file');
  let session = 0, replace = null;
  function showError(e) {
    const field = $('brand-note');
    if (field)
      field.textContent = e.message || String(e);
    else
      status(e.message, true);
  }
  async function render(ticket) {
    const assets = await storeAsset('getAll');
    if (ticket !== session || !$('brand-items')) return;
    const container = $('brand-items');
    container.replaceChildren();
    $('brand-empty').hidden = !!assets.length;
    for (const asset of assets.sort((a, b) => a.name.localeCompare(b.name))) {
      const row = document.createElement('div');
      row.className = 'brand-asset';
      const preview = document.createElement('div');
      preview.className = 'brand-preview';
      if (asset.thumbnail) {
        const img = document.createElement('img');
        img.src = asset.thumbnail;
        img.alt = '';
        preview.append(img);
      } else
        preview.textContent = 'Aa';
      const text = document.createElement('div'), name = document.createElement('strong'),
            meta = document.createElement('small');
      name.textContent = asset.name;
      meta.textContent = asset.kind + (asset.ref || asset.handle ? ' · Linked file' : '');
      text.append(name, meta);
      const add = document.createElement('button');
      add.textContent = 'Insert';
      add.setAttribute('aria-label', 'Insert ' + asset.name);
      add.onclick = async () => {
        add.disabled = true;
        try {
          const all = $('brand-all').checked;
          const picture = asset.text ? null : await imageData(asset);
          if (ticket !== session || !$('dialog').open || !$('brand-items')) return;
          $('dialog').close();
          insert(asset, picture, all);
        } catch (e) {
          showError(e);
        } finally {
          add.disabled = false;
        }
      };
      row.append(preview, text, add);
      if (asset.ref || asset.handle) {
        const relink = document.createElement('button');
        relink.textContent = 'Relink';
        relink.onclick = () => pick(asset);
        row.append(relink);
        const check = asset.ref ?
            nativeCall('brandInfo', {ref: asset.ref}) :
            asset.handle.queryPermission({mode: 'read'})
                .then(
                    grant =>
                        grant === 'granted' ? asset.handle.getFile().then(() => true, () => false) : true);
        check
            .then(available => {
              if (!available) {
                meta.textContent = asset.kind + ' · File unavailable';
                add.disabled = true;
              }
            })
            .catch(() => {
              meta.textContent = asset.kind + ' · Check file access';
            });
      }
      const remove = document.createElement('button');
      remove.textContent = 'Remove';
      remove.onclick = async () => {
        if (!confirm(
                'Remove “' + asset.name + '” from this library? Placed objects and original files are kept.'))
          return;
        try {
          await storeAsset('delete', asset.id);
          if (asset.ref) await nativeCall('brandForget', {ref: asset.ref});
          await render(ticket);
        } catch (e) {
          showError(e);
        }
      };
      row.append(remove);
      container.append(row);
    }
  }
  async function saveImage(data, old, ticket) {
    const asset = {...data, id: old?.id || id(), kind: old?.kind || $('brand-kind').value};
    try {
      const loaded = await imageData(asset);
      asset.thumbnail = thumbnail(loaded.image);
      await storeAsset('put', asset);
    } catch (error) {
      if (asset.ref) await nativeCall('brandForget', {ref: asset.ref});
      throw error;
    }
    if (old?.ref) await nativeCall('brandForget', {ref: old.ref});
    await render(ticket);
    if (ticket === session && $('brand-note'))
      $('brand-note').textContent = 'Saved ' + asset.name + ' to the library.';
  }
  async function pick(old = null) {
    const ticket = session;
    if (desktopHandle) {
      try {
        const [handle] = await window.showOpenFilePicker({
          multiple: false,
          types: [{
            description: 'Brand image',
            accept: {'image/*': ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg']}
          }]
        });
        const file = await handle.getFile();
        await saveImage({handle, name: file.name, mime: imageType(file)}, old, ticket);
      } catch (e) {
        if (e.name !== 'AbortError') showError(e);
      }
      return;
    }
    if (!nativeApp) {
      replace = old;
      input.click();
      return;
    }
    try {
      const response = await nativeCall('brandPick');
      if (!response) return;
      const data = JSON.parse(response);
      if (ticket !== session || !$('brand-items')) {
        await nativeCall('brandForget', {ref: data.ref});
        return;
      }
      await saveImage(data, old, ticket);
    } catch (e) {
      showError(e);
    }
  }
  input.onchange = async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const mime = imageType(f);
      if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'].includes(mime))
        throw Error('Choose a PNG, JPEG, GIF, WebP or SVG image.');
      await saveImage({name: f.name, mime, src: await readUrl(f.slice(0, f.size, mime))}, replace, session);
    } catch (error) {
      showError(error);
    } finally {
      replace = null;
    }
  };
  $('brand-tool').onclick = async () => {
    const ticket = ++session;
    dialog(
        'Signatures, logos & watermarks',
        '<div class="pair"><label>Image type<select id="brand-kind"><option>Logo</option><option>Watermark</option><option>Signature</option></select></label><button id="brand-upload"></button></div><div class="pair"><label>Typed signature<input id="brand-sign" placeholder="Name or @handle" dir="auto" maxlength="160"></label><button id="brand-add-sign">Save signature</button></div><label class="check"><input type="checkbox" id="brand-all">Insert on every slide</label><p id="brand-empty">Your saved signatures and images appear here.</p><div id="brand-items"></div><p id="brand-note" role="status"></p>');
    $('brand-upload').textContent = nativeApp || desktopHandle ? 'Link image file…' : 'Upload image…';
    $('brand-upload').onclick = () => pick();
    $('brand-add-sign').onclick = async () => {
      const text = $('brand-sign').value.trim();
      if (!text) {
        $('brand-sign').focus();
        return;
      }
      try {
        await storeAsset('put', {id: id(), kind: 'Signature', name: text, text});
        $('brand-sign').value = '';
        await render(ticket);
      } catch (e) {
        showError(e);
      }
    };
    try {
      await render(ticket);
    } catch (e) {
      showError(e);
    }
  };
}
