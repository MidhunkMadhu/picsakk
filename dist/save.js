import {pageSize} from './dimensions.js';
import {defaultProjectName, makeZip} from './project.js';
import {fits, paint, prepare} from './render.js';

const pending = new Map();
let serial = 0;
const mac = window.webkit?.messageHandlers?.studio;
const android = window.CarouselAndroid;
const linux = window.webkit?.messageHandlers?.linuxStudio;
export const nativeApp = mac ? 'macOS' : android ? 'Android' : linux ? 'Linux' : '';
export const canPickFolder = !!nativeApp || typeof window.showDirectoryPicker === 'function';
window.carouselReply = (id, value, error) => {
  const receiver = pending.get(id);
  if (!receiver) return;
  pending.delete(id);
  if (error)
    receiver.reject(new Error(error));
  else
    receiver.resolve(value);
};
export async function nativeCall(action, args = {}) {
  const message = {action, ...args};
  if (mac) return mac.postMessage(message);
  const id = ++serial;
  return new Promise((resolve, reject) => {
    pending.set(id, {resolve, reject});
    try {
      const data = JSON.stringify({...message, id});
      if (android)
        android.request(data);
      else
        linux.postMessage(data);
    } catch (error) {
      pending.delete(id);
      reject(error);
    }
  });
}
export function safeName(name) {
  const clean =
      name.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/^[. ]+|[. ]+$/g, '').slice(0, 100);
  return clean || 'Carousel';
}
export function exportKind(count) {
  if (!Number.isInteger(count) || count <= 0) throw Error('Select at least one slide.');
  return count === 1 ? 'png' : count > 30 ? 'zip' : 'folder';
}
export function downloadFile(blob, name) {
  const a = document.createElement('a'), url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function browserEntry(parent, name, isFolder) {
  const dot = isFolder ? -1 : name.lastIndexOf('.');
  const stem = dot < 0 ? name : name.slice(0, dot), ext = dot < 0 ? '' : name.slice(dot);
  for (let n = 0;; n++) {
    const candidate = stem + (n ? ' (' + n + ')' : '') + ext;
    // Both files and directories occupy this name.
    try {
      await parent.getFileHandle(candidate);
      continue;
    } catch (e) {
      if (e.name === 'TypeMismatchError') continue;
      if (e.name !== 'NotFoundError') throw e;
    }
    return isFolder ? parent.getDirectoryHandle(candidate, {create: true}) :
                      parent.getFileHandle(candidate, {create: true});
  }
}
function chunk64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 16384)
    binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(binary);
}
function destinationLabel(location) {
  return location.includes(defaultProjectName) ? 'the selected folder' : location;
}
export async function destination(name, kind, choose) {
  if (nativeApp) {
    const location = await nativeCall('begin', {folder: kind === 'folder' ? name : '', choose});
    if (!location) throw new DOMException('Canceled', 'AbortError');
    return {
      location: destinationLabel(location),
      async write(filename, blob) {
        await nativeCall('file', {name: filename, mime: blob.type});
        for (let offset = 0; offset < blob.size; offset += 393216) {
          const bytes = new Uint8Array(await blob.slice(offset, offset + 393216).arrayBuffer());
          await nativeCall('chunk', {data: chunk64(bytes)});
        }
        await nativeCall('commit');
      },
      end: () => nativeCall('end')
    };
  }
  if (canPickFolder && (kind === 'folder' || choose)) {
    const parent =
        await window.showDirectoryPicker({id: 'carousel-output', startIn: 'downloads', mode: 'readwrite'});
    const dir = kind === 'folder' ? await browserEntry(parent, name, true) : parent;
    return {
      location: destinationLabel(dir.name),
      async write(filename, blob) {
        const file = await browserEntry(dir, filename, false), writer = await file.createWritable();
        try {
          await writer.write(blob);
          await writer.close();
        } catch (e) {
          try {
            await writer.abort();
          } catch {
          }
          throw e;
        }
      }
    };
  }
  return {
    location: 'browser downloads',
    individual: kind === 'folder',
    write: async (filename, blob) => downloadFile(blob, filename)
  };
}
export async function exportSlides(slides, indices, side, name, writer, progress) {
  const kind = exportKind(indices.length), files = [], canvas = document.createElement('canvas');
  const page = pageSize(slides[indices[0]]);
  canvas.width = Math.max(1, Math.round(page.width * side / 2160));
  canvas.height = Math.max(1, Math.round(page.height * side / 2160));
  for (const i of indices) {
    await prepare(slides[i]);
    if (!fits(slides[i]))
      throw Error(
          'Slide ' + (i + 1) +
          ' has text outside its box. Fit the text, enlarge its box, or reduce its font size.');
  }
  let completed = 0;
  try {
    for (const i of indices) {
      progress('Rendering ' + (completed + 1) + ' of ' + indices.length + '…');
      const slide = slides[i], assets = await prepare(slide);
      paint(canvas, slide, i, slides.length, assets);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw Error('Could not render the PNG at this size.');
      const number = String(i + 1).padStart(Math.max(2, String(slides.length).length), '0');
      const filename = (kind === 'png' ? name + '-' : '') + 'slide_' + number + '.png';
      if (kind === 'zip' || writer.individual)
        files.push([filename, blob]);
      else
        await writer.write(filename, blob);
      completed++;
    }
    if (kind === 'zip') {
      progress('Creating ZIP…');
      await writer.write(name + '.zip', await makeZip(files));
    }
    return writer.individual ? files : null;
  } catch (e) {
    if (completed && kind === 'folder' && !writer.individual)
      throw Error(e.message + ' Saved ' + completed + ' image(s) in ' + writer.location + '.');
    throw e;
  } finally {
    canvas.width = canvas.height = 1;
  }
}
