// Plays recordings, records the learner, and speaks with the phone's own voice unless that is switched off.
const player = new Audio();
player.preload = 'auto';
let address = null, watching = 0, talking = null, hushed = -1000;

export function stop() {
  cancelAnimationFrame(watching);
  player.pause();
  talking = null;
  hush();
}
function hush() {
  const synth = globalThis.speechSynthesis;
  if (synth?.speaking || synth?.pending) { synth.cancel(); hushed = performance.now(); }
}

// The iPhone fills its list of voices a moment after the page opens
export const polishVoice = () => globalThis.speechSynthesis?.getVoices().find((v) => /^pl\b/i.test(v.lang) && v.localService) ?? null;   // only one that works offline
export const onVoices = (tell) => globalThis.speechSynthesis?.addEventListener?.('voiceschanged', tell);

// onProgress gets the played part from 0 to 1, for the ribbon
export function playBytes({ data, type, blob }, { slow = false, onProgress = () => {}, onEnd = () => {} } = {}) {
  stop();
  if (address) URL.revokeObjectURL(address);
  address = URL.createObjectURL(blob ?? new Blob([data], { type }));
  player.src = address;
  player.playbackRate = player.defaultPlaybackRate = slow ? 0.72 : 1;
  player.preservesPitch = player.webkitPreservesPitch = true;
  const follow = () => {
    if (player.duration > 0) onProgress(Math.min(1, player.currentTime / player.duration));
    if (!player.paused && !player.ended) watching = requestAnimationFrame(follow);
  };
  player.onplaying = () => { cancelAnimationFrame(watching); follow(); };
  player.onended = () => { cancelAnimationFrame(watching); onProgress(1); onEnd(); };
  onProgress(0);
  return player.play();
}

// In silent mode an iPhone mutes its own voice, though not recordings, and an app can't tell. Playing a moment of silence as a
// recording, in the same tap, made the voice audible on another developer's iPhone, but not on the learner's. So Ajustes says
// to turn silent mode off.
const wav = () => atob('UklGRrQBAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YZABAACA' + 'gICA'.repeat(133));   // 0.05 s
const silence = 'standalone' in navigator ? new Audio(URL.createObjectURL(new Blob([Uint8Array.from(wav(), (c) => c.charCodeAt(0))], { type: 'audio/wav' }))) : null;
const PAUSE = 150, START = 5000;   // some iPhones drop whatever comes right after a cancel. And how long a voice may take to begin

export function speak(text, { slow = false, onProgress = () => {} } = {}) {
  stop();
  const voice = polishVoice();
  if (!voice) return Promise.reject(new Error('no Polish voice'));
  silence?.play().catch(() => {});
  const said = talking = new SpeechSynthesisUtterance(text);
  said.lang = 'pl-PL'; said.voice = voice; said.rate = slow ? 0.65 : 0.95;
  const length = (text.length * 75 + 350) / said.rate;
  let begun = 0, late;
  const follow = () => {
    if (talking !== said) return;
    onProgress(Math.min(0.98, (performance.now() - begun) / length));
    watching = requestAnimationFrame(follow);
  };
  onProgress(0);
  return new Promise((resolve, reject) => {
    const over = () => { clearTimeout(late); const mine = talking === said; if (mine) { cancelAnimationFrame(watching); talking = null; } return mine; };
    said.onstart = () => { clearTimeout(late); begun = performance.now(); follow(); };
    said.onend = () => { if (over()) onProgress(1); resolve(); };
    said.onerror = (e) => (over() ? reject(new Error(e.error)) : resolve());   // stopped on purpose is not a fault
    const begin = () => {
      if (talking !== said) return resolve();   // something else has begun meanwhile
      late = setTimeout(() => { if (over()) { hush(); reject(new Error('never began')); } }, START);
      speechSynthesis.speak(said);
    };
    const wait = hushed + PAUSE - performance.now();
    if (wait > 0) setTimeout(begin, wait); else begin();
  });
}

// An iPhone set to "playback" plays aloud in silent mode, but refuses the microphone. So it's switched for each recording.
const audioFor = (type) => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch {} };
audioFor('playback');

const PROMPT = 60000, LAST_WORDS = 4000;   // how long to wait for an answer about the microphone, and for a recording to finish
let recorder = null, asked = 0, using = 0, callOff = null;

// Resolves once the microphone is on. `result` then gives the recording when it stops.
// Resolves to null if the learner has moved on before the phone switched the microphone on: nothing may record unseen.
export async function record({ longest = 20000 } = {}) {
  stop();
  const mine = ++asked;
  let stream, limit, gone = false;
  using++;
  const quiet = (s) => { for (const t of s?.getTracks() ?? []) t.stop(); };
  const letGo = () => {
    if (gone) return;
    gone = true; clearTimeout(limit); quiet(stream);
    if (recorder?.mine === mine) recorder = null;
    if (!--using) audioFor('playback');   // gives the iPhone its loudspeaker back
  };
  audioFor('play-and-record');
  try {
    stream = await new Promise((resolve, reject) => {
      let over = false;   // whoever comes too late is let go at once
      callOff = () => { over = true; resolve(null); };
      limit = setTimeout(() => { over = true; reject(new Error('no answer')); }, PROMPT);
      navigator.mediaDevices.getUserMedia({ audio: true }).then((s) => (over ? quiet(s) : resolve(s)), reject);
    });
    clearTimeout(limit);
    if (!stream || mine !== asked || document.hidden) { letGo(); return null; }
    const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported(t));
    const machine = new MediaRecorder(stream, type ? { mimeType: type } : undefined), parts = [];
    let giveUp;
    const result = new Promise((resolve, reject) => {
      giveUp = reject;
      machine.ondataavailable = (e) => e.data.size && parts.push(e.data);
      machine.onerror = (e) => reject(e.error ?? new Error('recording failed'));
      machine.onstop = () => resolve(new Blob(parts, { type: machine.mimeType }));
    }).finally(letGo);
    machine.start();
    recorder = { machine, result, mine, giveUp };
    limit = setTimeout(stopRecording, longest);
    return { result };
  } catch (err) { letGo(); throw err; }
}
export function stopRecording() {
  asked++;
  callOff?.(); callOff = null;
  if (!recorder) return;
  const { machine, giveUp } = recorder;
  if (machine.state !== 'inactive') machine.stop();
  setTimeout(() => giveUp(new Error('never finished')), LAST_WORDS);   // changes nothing if it did finish
}
