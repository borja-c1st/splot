// Plays recordings, records the learner, and speaks with the phone's own voice unless that is switched off.
const player = new Audio();
player.preload = 'auto';
let address = null, watching = 0, hushed = -1000;

// The sound that was asked for last, until it's over. Every sound resolves to true at its end, and to false if it was cut short.
let turn = null, series = null;   // and the words that are being played one after the other, see playWords
const LATE = 2500;   // a recording that hasn't begun by then is tried once more, and then given up
export const waits = [];   // how long each sound kept the learner waiting: ms, 'cut' if it was stopped before it began, or 'failed'

// An iPhone can take a second to begin. Tapping again meanwhile must not start that second all over again, or nothing is ever heard.
// Nor in the first second that it can be heard: taps made while the phone was busy only arrive then.
function ask(what, { slow }, begin) {
  if (turn?.what === what && turn.slow === slow && (!turn.begun || performance.now() - turn.begun < 1000)) return turn.over;
  stop();
  const mine = turn = { what, slow, asked: performance.now(), begun: 0 };
  return mine.over = new Promise((resolve, reject) => {
    mine.resolve = resolve;
    // `longest`: if it isn't over by then, it has got stuck halfway
    mine.start = (longest) => {
      if (turn !== mine || mine.begun) return;
      mine.begun = performance.now(); waits.push(Math.round(mine.begun - mine.asked));
      clearTimeout(mine.late); mine.late = setTimeout(() => { if (turn === mine) stop(); }, longest);
    };
    mine.end = (err, whole = false) => {
      if (turn !== mine) return;
      turn = null; cancelAnimationFrame(watching); clearTimeout(mine.late);
      if (err) { waits.push('failed'); reject(err); } else resolve(whole);
    };
    try { begin(mine); } catch (err) { mine.end(err); }
  });
}
export function stop() {
  const mine = turn;
  turn = series = null;
  cancelAnimationFrame(watching);
  player.pause();   // even if it's paused already: after a call, the phone goes on with whatever nobody has stopped
  hush();
  if (!mine) return;
  clearTimeout(mine.late);
  if (!mine.begun) waits.push('cut');
  mine.resolve(false);
}
function hush() {
  const synth = globalThis.speechSynthesis;
  if (synth?.speaking || synth?.pending) { synth.cancel(); hushed = performance.now(); }
}

// While an iPhone switches its sound on, nothing moves on the page and no tap is noticed. So whatever has just changed
// has to be on the screen before anything is asked to play.
const painted = () => new Promise((r) => { requestAnimationFrame(() => setTimeout(r, 20)); setTimeout(r, 300); });
// When the page could move again after that. Taps made meanwhile only arrive then
let held = -1000;
export const heldUp = () => held;
function play(element) {
  const t = performance.now(), playing = element.play();
  if (performance.now() - t > 100) held = performance.now();
  return playing;
}

// onProgress gets the played part from 0 to 1, for the ribbon. `word`: a short one, see stayOn.
export const playBytes = ({ data, type, blob }, { slow = false, word = false, onProgress = () => {} } = {}) => ask(data ?? blob, { slow }, (mine) => {
  if (address) URL.revokeObjectURL(address);
  address = URL.createObjectURL(blob ?? new Blob([data], { type }));
  player.src = address;   // in the tap itself: that is what lets an iPhone's player begin a moment later
  player.playbackRate = player.defaultPlaybackRate = slow ? 0.72 : 1;
  player.preservesPitch = player.webkitPreservesPitch = true;
  const left = () => (Number.isFinite(player.duration) ? (player.duration - player.currentTime) / player.playbackRate : 60) * 1000 + 3000;
  let going = false, spent = 0;
  const follow = () => {
    if (turn !== mine) return;
    if (player.currentTime > 0) mine.start(left());
    if (player.duration > 0) onProgress(Math.min(1, player.currentTime / player.duration));
    watching = requestAnimationFrame(follow);
  };
  const begin = () => {
    if (turn !== mine) return;
    going = true;
    play(player).catch((err) => { if (err?.name !== 'AbortError') mine.end(err); });
    // Still paused: the phone couldn't switch its sound on. It doesn't say so, and a moment later it often can
    const wait = player.paused ? 300 : LATE;
    mine.late = setTimeout(() => {
      if (player.currentTime > 0) return mine.start(left());   // it has just begun
      spent += wait;
      if (spent >= 2 * LATE) { mine.end(new Error('never began')); return player.pause(); }   // or it might begin after all, out of the blue
      if (wait === LATE) player.load();
      begin();
    }, wait);
  };
  player.onended = () => { if (turn === mine) onProgress(1); mine.start(0); mine.end(null, true); };
  player.onerror = () => mine.end(new Error('cannot be played'));
  // The phone stops it too, for a call or when the headphones come out. At the end of a sound `ended` comes right after this
  player.onpause = () => setTimeout(() => { if (turn === mine && going && player.paused) stop(); }, 100);
  onProgress(0); follow();
  (word ? stayOn() : painted()).then(begin);
});

// Words for the drill, one after the other with a moment between them. Whatever stops a sound ends the series too, also in that moment.
export function playWords(clips, { slow = false } = {}) {
  if (clips.length > 1 && series?.slow === slow && series.clips.length === clips.length && series.clips.every((c, i) => c === clips[i])) return series.over;
  const mine = { clips, slow };
  return mine.over = (async () => {
    for (const [i, clip] of clips.entries()) {
      if (i) { await new Promise((r) => { setTimeout(r, 350); }); if (series !== mine) return false; }
      const playing = playBytes(clip, { slow, word: true });
      series = mine;   // playBytes has just ended whatever went on before
      if (!(await playing)) return false;
    }
    return true;
  })().finally(() => { if (series === mine) series = null; });
}

// ─── Keeping the phone's sound on ───
// From iOS 27.0 to 27.2 an iPhone switches its sound off as soon as nothing plays any more, and needs up to a second to switch it on again
// (WebKit 336181 and 336020). That's longer than a word, and every new tap began that second again. So while words are being practised,
// a silent recording goes round and round.
// Never while the phone's own voice speaks or the microphone is on: it would take the sound away from them.
// Under 0.95 s it stays off the lock screen.
function silence(seconds, rate = 8000) {
  const size = Math.round(seconds * rate), wav = new DataView(new ArrayBuffer(44 + size)), text = (at, s) => [...s].forEach((c, i) => wav.setUint8(at + i, c.charCodeAt(0))), long = (at, n) => wav.setUint32(at, n, true), short = (at, n) => wav.setUint16(at, n, true);
  text(0, 'RIFF'); long(4, 36 + size); text(8, 'WAVEfmt '); long(16, 16); short(20, 1); short(22, 1); long(24, rate); long(28, rate); short(32, 1); short(34, 8); text(36, 'data'); long(40, size);
  new Uint8Array(wav.buffer, 44).fill(128);
  return new Blob([wav], { type: 'audio/wav' });
}
const keeper = new Audio(URL.createObjectURL(silence(0.9))), IDLE = 60000;
keeper.loop = true; keeper.disableRemotePlayback = true;
let keeping = null, idle, allowed = false;
export const staysOn = () => Boolean(keeping?.asked) && !keeper.paused && keeping.stuck !== keeper.currentTime;
// For a call the phone stops it, and would start it again by itself. The next tap does that better: it waits until the sound is really on.
// In the moment between two words this is the only sign of a call, and the second one must not come
keeper.onpause = () => { if (!keeping?.asked || !keeper.paused) return; mayGoOff(); if (!turn) series = null; };
keeper.onplay = () => { if (!keeping) keeper.pause(); };
// Loading something in a tap is what lets an iPhone's player begin by itself later on
export const allow = () => { if (!allowed) { allowed = true; if (keeper.paused) keeper.load(); } };
// Resolves once the silence has really run for a quarter of a second, so that not even the beginning of a word gets lost.
// If that takes too long, the word goes ahead without.
export function stayOn() {
  if (document.hidden || using) return Promise.resolve();   // `using`: the microphone
  clearTimeout(idle); idle = setTimeout(mayGoOff, IDLE);
  if (!keeping || (keeping.asked && !staysOn())) {
    const mine = keeping = {}, without = () => { if (keeping === mine) keeping = null; };
    mine.ready = painted().then(async () => {
      if (keeping !== mine) return;
      mine.asked = true;
      if (!keeper.paused) keeper.load();   // it was stuck
      play(keeper).catch(without);
      let ran = 0, last = keeper.currentTime;
      for (let i = 1; i <= 60 && keeping === mine && ran < 0.25; i++) {
        await new Promise((r) => { setTimeout(r, 20); });
        // Still paused: the phone couldn't switch its sound on. One more try, and then without
        if (keeper.paused && i % 15 === 0 && keeping === mine) { if (i > 15) without(); else play(keeper).catch(without); }
        const now = keeper.currentTime;
        ran += now < last ? now : now - last; last = now;   // after each round it starts from 0 again
      }
      if (ran < 0.25) mine.stuck = last;   // if it's still there the next time, it's started afresh
    });
  }
  return keeping.ready;
}
export function mayGoOff() {
  keeping = null; clearTimeout(idle);
  keeper.pause();
}

// ─── The phone's own voice ───
// The iPhone fills its list of voices a moment after the page opens
export const polishVoice = () => globalThis.speechSynthesis?.getVoices().find((v) => /^pl\b/i.test(v.lang) && v.localService) ?? null;   // only one that works offline
export const onVoices = (tell) => globalThis.speechSynthesis?.addEventListener?.('voiceschanged', tell);

const PAUSE = 150, START = 5000;   // some iPhones drop whatever comes right after a cancel. And how long a voice may take to begin

// In silent mode an iPhone mutes its own voice, though not recordings, and an app can't tell. So Ajustes says to turn silent mode off.
// No recording may play together with the voice, not even a silent one: whichever begins last takes the sound away from the other.
export function speak(text, { slow = false, onProgress = () => {} } = {}) {
  const voice = polishVoice();
  if (!voice) { stop(); return Promise.reject(new Error('no Polish voice')); }
  return ask(text, { slow }, (mine) => {
    mayGoOff();
    const said = mine.said = new SpeechSynthesisUtterance(text);
    said.lang = 'pl-PL'; said.voice = voice; said.rate = slow ? 0.65 : 0.95;
    const length = (text.length * 75 + 350) / said.rate;
    let begun = 0;
    const follow = () => {
      if (turn !== mine) return;
      onProgress(Math.min(0.98, (performance.now() - begun) / length));
      watching = requestAnimationFrame(follow);
    };
    onProgress(0);
    said.onstart = () => { mine.start(2 * length + 5000); begun = performance.now(); follow(); };
    said.onend = () => { if (turn === mine) onProgress(1); mine.end(null, true); };
    said.onerror = (e) => mine.end(new Error(e.error));
    const begin = () => {
      if (turn !== mine) return;   // something else has begun meanwhile
      mine.late = setTimeout(() => { hush(); mine.end(new Error('never began')); }, START);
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
  stop(); mayGoOff();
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
