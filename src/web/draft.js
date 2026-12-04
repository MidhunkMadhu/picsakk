// Local draft storage key.
const key = 'picsakk-draft-v2';
let database;
function openDatabase() {
  if (!database)
    database = new Promise((resolve, reject) => {
      const req = indexedDB.open('picsakk-editor', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('projects');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  return database;
}
async function access(mode, callback) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', mode), req = callback(tx.objectStore('projects'));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error || Error('Draft storage unavailable.'));
  });
}
export async function readDraft() {
  let local = null, record = null;
  try {
    local = JSON.parse(localStorage.getItem(key));
  } catch {
  }
  try {
    record = await access('readonly', s => s.get('current'));
  } catch {
  }
  if (local?.savedAt && (!record || local.savedAt > record.savedAt)) return local.project;
  return record?.project || local?.project || local;
}
let lastStamp = 0;
export async function writeDraft(project) {
  const record = {project, savedAt: lastStamp = Math.max(Date.now(), lastStamp + 1)};
  // A small synchronous copy also survives a platform terminating a window immediately.
  let localOK = false;
  const imageChars = project.slides.reduce(
      (n, s) => n + s.image.length + (s.style.backgroundImage?.length || 0) + s.elements.reduce((a, e) => a + (e.src?.length || 0) +
          (e.slots?.reduce((sum, slot) => sum + slot.src.length, 0) || 0), 0), 0);
  if (imageChars < 2000000) {
    try {
      localStorage.setItem(key, JSON.stringify(record));
      localOK = true;
    } catch {
    }
  }
  try {
    await access('readwrite', s => s.put(record, 'current'));
  } catch (e) {
    if (!localOK) throw e;
  }
}
