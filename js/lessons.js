// Fetches the encrypted lessons from the app's own address and keeps the opened ones on the phone.
import { makeKey, open, readHeader, WrongKey } from './pack.js';
import * as store from './store.js';

export class NoInternet extends Error {}

async function ask(path) {
  let response;
  try { response = await fetch(path, { cache: 'no-cache', signal: AbortSignal.timeout(20000) }); } catch { throw new NoInternet(); }
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response;
}
const list = async () => (await ask('packs/index.json')).json();
const file = async (entry) => (await ask(`packs/${entry.file}?${entry.version}`)).arrayBuffer();

const row = (entry, opened) => ({ id: entry.id, version: entry.version, lesson: opened.lesson, clips: opened.clips });

// These three resolve to all the lessons that are on the phone afterwards.

// First time: the typed key has to open what is there. Only then is anything saved.
export async function openWith(typed) {
  const index = await list();
  const raw = await makeKey(typed, index.lock);
  const rows = [];
  for (const entry of index.packs) rows.push(row(entry, await open(await file(entry), raw)));
  if (!rows.length) throw new Error('no lessons there yet');
  return store.saveLessons(rows, { raw, salt: index.lock.salt });
}

// Later: look for new or changed lessons, quietly. They come in all at once or not at all. Resolves to null if there was nothing new.
export async function lookForNew() {
  const key = await store.get('key');
  if (!key) return null;
  const index = await list(), have = new Map((await store.all('lessons')).map((l) => [l.id, l.version]));
  const rows = [];
  for (const entry of index.packs) {
    if (have.get(entry.id) === entry.version) continue;
    const bytes = await file(entry);
    if (readHeader(bytes).salt !== key.salt) throw new WrongKey();
    rows.push(row(entry, await open(bytes, key.raw)));
  }
  return rows.length ? store.saveLessons(rows) : null;
}

// A lesson file chosen by hand
export async function importFile(bytes) {
  const { salt } = readHeader(bytes), key = await store.get('key');
  if (!key || key.salt !== salt) throw new WrongKey();
  const opened = await open(bytes, key.raw);
  return store.saveLessons([row({ id: opened.lesson.pack, version: 'imported ' + Date.now() }, opened)]);
}
