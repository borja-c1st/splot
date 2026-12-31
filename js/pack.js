// A lesson file: a short readable header, then the lesson and its recordings, encrypted.
// The same code makes the files on the PC and opens them on the phone.
const MARK = new TextEncoder().encode('SPLOT1\n');
const text = (bytes) => new TextDecoder().decode(bytes);
const bytes = (string) => new TextEncoder().encode(string);
export const toBase64 = (data) => { let s = ''; for (const b of new Uint8Array(data)) s += String.fromCharCode(b); return btoa(s); };
export const fromBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export class NotALesson extends Error {}
export class WrongKey extends Error {}

// Capitals, spaces and dashes don't matter when typing the key
export const cleanKey = (typed) => typed.toLowerCase().replace(/[^a-z0-9]/g, '');

// Slow on purpose, so that guessing keys isn't practical
export async function makeKey(typed, { salt, rounds }) {
  const key = cleanKey(typed);
  if (!key) throw new WrongKey();
  const base = await crypto.subtle.importKey('raw', bytes(key), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64(salt), iterations: rounds }, base, 256);
}
const lock = (raw, use) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, [use]);

function join(parts) {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
  let at = 0;
  for (const p of parts) { all.set(new Uint8Array(p.buffer ?? p, p.byteOffset ?? 0, p.byteLength), at); at += p.byteLength; }
  return all;
}
const size = (n) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n); return b; };
const sizeAt = (b, at) => new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(at);

// clips: [{ id, type, data }]
export async function seal(lesson, clips, raw, { salt, rounds }) {
  const list = []; let at = 0;
  for (const c of clips) { list.push({ id: c.id, type: c.type, at, size: c.data.byteLength }); at += c.data.byteLength; }
  const inside = bytes(JSON.stringify({ lesson, clips: list }));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const head = bytes(JSON.stringify({ id: lesson.pack, salt, rounds, iv: toBase64(iv) }));
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: head }, await lock(raw, 'encrypt'), join([size(inside.length), inside, ...clips.map((c) => c.data)]));
  return join([MARK, size(head.length), head, new Uint8Array(sealed)]);
}

function split(file) {
  const b = new Uint8Array(file);
  if (b.length < MARK.length + 4 || MARK.some((m, i) => b[i] !== m)) throw new NotALesson();
  const start = MARK.length + 4, end = start + sizeAt(b, MARK.length);
  try {
    const head = b.subarray(start, end), info = JSON.parse(text(head));
    if (!info.salt || !info.rounds || !info.iv) throw new Error();
    return { info, head, sealed: b.subarray(end) };
  } catch { throw new NotALesson(); }
}
export const readHeader = (file) => split(file).info;

export async function open(file, raw) {
  const { info, head, sealed } = split(file);
  let plain;
  try {
    plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(info.iv), additionalData: head }, await lock(raw, 'decrypt'), sealed));
  } catch { throw new WrongKey(); }
  const start = 4 + sizeAt(plain, 0), inside = JSON.parse(text(plain.subarray(4, start)));
  return { lesson: inside.lesson, clips: inside.clips.map((c) => ({ id: c.id, type: c.type, data: plain.slice(start + c.at, start + c.at + c.size).buffer })) };
}
