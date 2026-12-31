// Everything is kept on this phone, in one database. Nothing is sent anywhere.
import { makeLibrary } from './library.js';
import { fromBase64, toBase64 } from './pack.js';

const PATIENCE = 10000;
let opening;
const database = () => (opening ??= new Promise((resolve, reject) => {
  const request = indexedDB.open('splot', 1);
  let late = false;
  const limit = setTimeout(() => { late = true; opening = undefined; reject(new Error('no answer')); }, PATIENCE);
  request.onupgradeneeded = () => {
    const db = request.result;
    db.createObjectStore('kv');
    db.createObjectStore('log', { autoIncrement: true });
    db.createObjectStore('lessons', { keyPath: 'id' });
    db.createObjectStore('voices', { keyPath: 'id' });
  };
  request.onsuccess = () => {
    clearTimeout(limit);
    if (late) return request.result.close();   // nobody is waiting for it any more
    // The phone may close the database while the app sleeps: open it again when that happens
    request.result.onclose = () => { opening = undefined; };
    request.result.onversionchange = () => { request.result.close(); opening = undefined; };
    resolve(request.result);
  };
  request.onerror = () => { clearTimeout(limit); if (!late) opening = undefined; reject(request.error); };
}));

async function work(stores, mode, run, again = true) {
  try {
    const db = await database();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      let result;
      // A phone that has just woken up sometimes never answers. Better to say so than to hang.
      let limit = setTimeout(() => {
        opening = undefined; db.close();   // it closes once this is over
        // What can't be undone any more has probably been saved, and its own answer is on the way. Saying "not saved" would have it saved twice.
        // If even that never comes, only reading everything again can tell.
        try { tx.abort(); } catch { if (mode !== 'readonly') { limit = setTimeout(() => location.reload(), PATIENCE); return; } }
        reject(new Error('no answer'));
      }, PATIENCE);
      tx.oncomplete = () => { clearTimeout(limit); resolve(result?.result); };
      tx.onabort = () => { clearTimeout(limit); reject(tx.error ?? new Error('not saved')); };
      // If something goes wrong halfway, the first half must not be saved either
      try { result = run(tx); } catch (err) { reject(err); tx.abort(); }
    });
  } catch (err) {
    const closed = err?.name === 'InvalidStateError', lost = err?.name === 'UnknownError';
    if (closed || lost) opening = undefined;
    // After a lost connection nobody knows whether something was written, so only reading is tried again
    if (!again || !(closed || (lost && mode === 'readonly'))) throw err;
    return work(stores, mode, run, false);
  }
}

export const get = (key) => work(['kv'], 'readonly', (tx) => tx.objectStore('kv').get(key));
export const set = (key, value) => work(['kv'], 'readwrite', (tx) => tx.objectStore('kv').put(value, key));
export const remove = (key) => work(['kv'], 'readwrite', (tx) => tx.objectStore('kv').delete(key));
export const all = (store) => work([store], 'readonly', (tx) => tx.objectStore(store).getAll());
export const put = (store, value) => work([store], 'readwrite', (tx) => tx.objectStore(store).put(value));

// An answer, the place in the session and the end of the session are saved together, so closing the app never loses or repeats one.
// run: the session as it goes on, null when it is over, undefined for practice that isn't kept
export const addToLog = (entries, run) => work(['log', 'kv'], 'readwrite', (tx) => {
  for (const e of entries) tx.objectStore('log').add(e);
  if (run !== undefined) run ? tx.objectStore('kv').put(run, 'run') : tx.objectStore('kv').delete('run');
});

// Lessons come in together with their key, and only if they fit with the ones that are there. Resolves to all the lessons on the phone.
export const saveLessons = (rows, key) => work(['lessons', 'kv'], 'readwrite', (tx) => {
  const lessons = tx.objectStore('lessons');
  for (const row of rows) lessons.put(row);
  if (key) tx.objectStore('kv').put(key, 'key');
  const now = lessons.getAll();
  now.onsuccess = () => { try { makeLibrary(now.result); } catch { tx.abort(); } };
  return now;
});

// If the recordings can't be read, the answers are still worth saving. `voices` is null then, not empty: restoring such a copy leaves the recordings alone.
export async function makeBackup({ log, settings }) {
  const list = await all('voices').catch(() => null), voices = list && list.map((v) => ({ ...v, data: toBase64(v.data) }));
  return { whole: Boolean(voices), text: JSON.stringify({ splot: 'backup', version: 1, saved: new Date().toISOString(), settings, log, voices }) };
}

export class NotABackup extends Error {}
const isText = (v) => typeof v === 'string' && v !== '';
const isEntry = (e) => e && Number.isFinite(e.t) && isText(e.step) && (e.item === undefined || isText(e.item)) && (e.ms === undefined || (Number.isFinite(e.ms) && e.ms >= 0))
  && (e.grade === undefined || ([1, 2, 3].includes(e.grade) && isText(e.item) && isText(e.skill)))
  && (e.step !== 'sound' || (isText(e.contrast) && isText(e.played) && isText(e.voice) && typeof e.right === 'boolean' && Array.isArray(e.pair) && e.pair.length === 2 && e.pair.every(isText)));
const readVoice = (v) => { try { return isText(v?.id) && isText(v.data) ? [[v.id, { ...v, data: fromBase64(v.data).buffer }]] : []; } catch { return []; } };
// Another file is refused. In a real copy, one damaged answer or recording must not cost all the others.
export function readBackup(text) {
  let b;
  try { b = JSON.parse(text); } catch { throw new NotABackup(); }
  if (b?.splot !== 'backup' || b.version !== 1 || Number.isNaN(Date.parse(b.saved)) || !Array.isArray(b.log) || !(b.voices === null || Array.isArray(b.voices))) throw new NotABackup();
  const log = b.log.filter(isEntry);
  if (b.log.length && !log.length) throw new NotABackup();
  return { saved: b.saved, log, voices: b.voices && [...new Map(b.voices.flatMap(readVoice)).values()], settings: { explain: b.settings?.explain === 'en' ? 'en' : 'es', voice: b.settings?.voice !== false } };
}

// All or nothing: if anything goes wrong, what was on the phone stays
export const restoreBackup = (b) => work(['log', 'kv', 'voices'], 'readwrite', (tx) => {
  const log = tx.objectStore('log'), kv = tx.objectStore('kv'), kept = tx.objectStore('voices');
  log.clear(); for (const e of b.log) log.add(e);
  if (b.voices) { kept.clear(); for (const v of b.voices) kept.put(v); }
  kv.put(b.settings, 'settings'); kv.put(Date.parse(b.saved), 'backup'); kv.delete('run');
});
