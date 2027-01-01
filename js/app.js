import * as store from './store.js';
import * as view from './screens.js';
import * as sound from './sound.js';
import { changes, checkEnding } from './answer.js';
import { briefing } from './briefing.js';
import { importFile, lookForNew, NoInternet, openWith } from './lessons.js';
import { fit } from './fit.js';
import { makeLibrary } from './library.js';
import { dayOf } from './memory.js';
import { cleanKey, NotALesson, WrongKey } from './pack.js';
import { makeSounds } from './sounds.js';
import { answersTo, daysThisWeek, easeOff, met, overview, plan, practiceDays, statusOf } from './plan.js';

const root = document.getElementById('app'), picker = document.getElementById('picker'), said = document.getElementById('status'), warned = document.getElementById('alert');
const WEEK = 7;
const state = {
  settings: { explain: 'es', voice: true },   // the phone's own voice reads the lines that have no recording
  log: [],
  library: null,
  arrived: null,    // lessons that came in during a session, for when it's over
  sounds: null,     // recordings of word pairs, if the app has any. `soundsLoaded` waits for them.
  day: null,        // today's session, kept if it is left halfway
  run: null,        // the session on the screen: today's, or some extra practice
  step: null,       // what has happened so far in the exercise on the screen
  planned: null,    // today's plan, so that the button starts what the list shows
  here: 'loading',
  situation: null,
  finished: null,   // the day of the "Listo por hoy" on the screen
  backup: null,
  restoring: null,
  needsKey: false,
  updated: false,   // a newer version is ready on the phone
};

// ─── Small helpers ───
const lang = () => state.settings.explain;
const item = (id) => state.library.items.get(id);
const situationOf = (id) => state.library.situations.find((s) => s.id === id);
const recordings = (it) => (it.clips ?? []).filter((id) => state.library.clips.has(id));
const canHear = (it) => recordings(it).length > 0 || (state.settings.voice && Boolean(sound.polishVoice()));
const spoken = (it) => (it.role === 'end' ? it.frame.replace('___', it.to) : it.pl);
const planFor = (more) => plan({ library: state.library, log: state.log, now: Date.now(), canHear, sounds: state.sounds, ...more });
const canRecord = () => Boolean(navigator.mediaDevices?.getUserMedia && globalThis.MediaRecorder);

let shownAt = 0, noticeAt = 0, fitted = 0;
const refit = () => { fitted = innerHeight; fit(root); };
function draw(html) {
  sound.stop();
  shownAt = performance.now();
  if (state.here !== 'step') state.step = null;   // whatever still waits for that exercise is too late
  // From one word of the drill to the next. After an answer only if it's on already: switching it on can hold up the page, and "Seguir" with it
  if (state.step?.do === 'sound' && (state.step.phase === 'ask' || sound.staysOn())) sound.stayOn(); else sound.mayGoOff();
  root.innerHTML = html;
  // A message belongs to the screen it came up on, unless it has only just appeared
  if (shownAt - noticeAt > 500) clearNotices();
  refit();
  scrollTo(0, 0);
  root.querySelector('[data-title]')?.focus({ preventScroll: true });
}
let noticeTimer;
function clearNotices() { clearTimeout(noticeTimer); said.replaceChildren(); warned.replaceChildren(); }
function notify(text, problem = false) {
  clearNotices();
  (problem ? warned : said).innerHTML = view.notice(text, problem);
  noticeAt = performance.now();
  noticeTimer = setTimeout(clearNotices, problem ? 7500 : 4500);
}
// VoiceOver only reads out what changes in these two boxes. They are there from the start.
const sayAloud = (text, problem) => { (problem ? warned : said).innerHTML = `<span class="sr-only">${view.esc(text)}</span>`; noticeAt = performance.now(); };
// Says it on the button that did it
function confirmOn(button, text) {
  const label = button?.querySelector('span'), drawing = button?.querySelector('use');
  if (!label) return notify(text);
  clearNotices(); sayAloud(text);
  const was = [button.dataset.was ??= label.textContent, button.dataset.drawing ??= drawing?.getAttribute('href') ?? ''];
  label.textContent = text; drawing?.setAttribute('href', '#i-check-circle');
  clearTimeout(button.timer);
  button.timer = setTimeout(() => { label.textContent = was[0]; drawing?.setAttribute('href', was[1]); }, 3500);
}
// Says it under the settings it belongs to
function tellUnder(name, text, problem = false) {
  const group = root.querySelector(`[data-do="${name}"]`)?.closest('.settings-row-group');
  if (!group) return notify(text, problem);
  clearNotices(); sayAloud(text, problem);
  root.querySelectorAll('.notice--inline').forEach((n) => n.remove());
  group.insertAdjacentHTML('afterend', view.notice(text, problem, true));
}

// Counts only once it's really on the phone. Returns whether it is.
let unsaved = 0;
async function add(entries, run) {
  try { await store.addToLog(entries, run); } catch {
    notify(++unsaved > 1 ? 'Sigue sin guardarse. Haz una copia en Ajustes antes de cerrar Splot.' : 'No se ha podido guardar. Inténtalo otra vez.', true);
    return false;
  }
  unsaved = 0;
  state.log.push(...entries);
  state.planned = null;
  return true;
}

function useLessons(library) { state.library = library; state.arrived = null; state.planned = null; }
// Between two sessions is a safe moment for lessons that arrived during one
const useArrived = () => { if (state.arrived) { useLessons(state.arrived); setTimeout(() => notify('Han llegado lecciones nuevas.')); } };

// ─── Today ───
function tally(counts) {
  const seen = new Set(), fresh = new Set(), reviewed = new Set();
  for (const e of state.log) {
    if (!e.item || e.step === 'first') continue;
    if (counts(e)) {
      if (!seen.has(e.item) && item(e.item)?.role !== 'end') fresh.add(e.item);
      else if (e.grade && !fresh.has(e.item)) reviewed.add(e.item);
    }
    seen.add(e.item);
  }
  return { reviewed: reviewed.size, fresh: fresh.size };
}

function stillThere(s) {
  if (s.do === 'sound') return Boolean(state.sounds?.look(s).every(Boolean));
  const it = item(s.item);
  return Boolean(it && (s.do === 'first' || (it.ok && (s.do === 'new' || it.role === s.do))));
}
// A session left halfway goes on today, without the lines or recordings that have gone. Null if nothing of it is left, or if it makes no sense any more.
function goesOn(run, today) {
  try {
    const steps = run.steps.filter((s, i) => i < run.at || stillThere(s));
    if (run.day !== today || steps.length <= run.at || !run.parts.length) return null;
    if (steps.length === run.steps.length) return run;
    return { ...run, steps, parts: run.parts.map((p) => ({ ...p, steps: steps.filter((s) => s.part === p.name).length })).filter((p) => p.steps) };
  } catch { return null; }
}

function showToday() {
  state.here = 'today'; state.run = null;
  if (state.updated) return location.reload();
  useArrived();
  const now = Date.now(), today = dayOf(now), days = daysThisWeek(state.log, now);
  if (state.day && !(state.day = goesOn(state.day, today))) store.remove('run').catch(() => {});
  if (state.day) {
    let end = 0;
    const parts = state.day.parts.map((p) => { const start = end; end += p.steps; const left = Math.max(0, Math.min(1, (end - state.day.at) / (end - start))); return { ...p, done: left === 0, left: Math.max(1, Math.round(p.minutes * left)) }; });
    const minutes = parts.filter((p) => !p.done).reduce((n, p) => n + p.left, 0);
    return draw(view.today({ days, parts, minutes, resume: true, situation: situationOf(state.day.situation) ?? state.library.situations[0], lang: lang() }));
  }
  const finished = state.log.findLast((e) => e.step === 'done' && e.kind !== 'one' && dayOf(e.t) === today);
  const known = new Set(state.log.filter((e) => e.item && e.step !== 'first').map((e) => e.item)).size;
  if (finished) return draw(view.todayDone({ days, situation: situationOf(finished.situation) ?? state.library.situations[0], done: tally((e) => dayOf(e.t) === today), more: known >= 3 }));
  if (state.planned?.day !== today) state.planned = { day: today, ...planFor() };
  const p = state.planned;
  if (!p.steps.length) return draw(view.nothing({ days }));
  draw(view.today({ days, parts: p.parts, minutes: p.minutes, situation: situationOf(p.situation), short: known >= 3 && p.minutes > 3, lang: lang() }));
}

function start(kind, situation) {
  const p = kind === 'day' && state.planned ? state.planned : planFor({ kind, situation });
  if (!p.steps.length) return notify('Todavía no hay frases para practicar.', true);
  const run = { id: Date.now().toString(36), kind, day: dayOf(Date.now()), at: 0, steps: p.steps, parts: p.parts, situation: p.situation };
  if (kind === 'day' || kind === 'short') { state.day = run; store.set('run', run).catch(() => {}); }
  state.run = run;
  beginStep();
}

// ─── A session, one exercise at a time ───
function beginStep() {
  state.here = 'step';
  const s = state.run.steps[state.run.at], it = s.item && item(s.item);
  const clips = it ? recordings(it) : [];
  const answers = s.do === 'hear' ? answersTo(it, state.library, met(state.log)) : [], any = (list) => list[Math.floor(Math.random() * list.length)];
  // `sound` is settled now: a voice that turns up later must not count something read as something heard
  state.step = { ...s, ...(s.do === 'sound' && { pair: state.sounds.look(s) }), it, phase: 'ask', begun: Date.now(), sound: Boolean(it && canHear(it)), clip: any(clips), answer: any(answers), mic: canRecord() ? 'ready' : null, mine: null, tried: null, typed: '', left: document.hidden ? Date.now() : null };
  drawStep();
  sound.waits.length = 0;   // those were from the exercise before
}

function drawStep() {
  const { run, step } = state, it = step.it;
  const d = { at: run.at + 1, of: run.steps.length, lang: lang(), item: it, situation: it && situationOf(it.situation), sound: step.sound, mic: step.mic, mine: Boolean(step.mine) };
  const shown = step.phase !== 'ask';
  if (step.do === 'first') return draw(view.firstDay(d));
  if (step.do === 'new') return draw(view.newLine(d));
  if (step.do === 'say') return draw(shown ? view.sayShown(d) : view.sayAsk(d));
  if (step.do === 'read') return draw(shown ? view.readShown(d) : view.readAsk(d));
  if (step.do === 'hear') {
    const answer = step.answer && item(step.answer);
    return draw(shown ? view.hearShown({ ...d, answer, answerSound: answer && canHear(answer) }) : view.hearAsk({ ...d, answer }));
  }
  if (step.do === 'sound') return draw(shown ? view.soundShown({ ...d, ...step }) : view.soundAsk({ ...d, ...step }));
  if (step.phase === 'right') return draw(view.endingRight({ ...d, changed: changes(it.from, it.to) }));
  if (step.phase === 'answer') return draw(view.endingAnswer(d));
  draw(view.endingAsk({ ...d, tried: step.tried, typed: step.typed }));
}

async function finishStep(entry) {
  sound.stop();
  const { run, step } = state, t = Date.now(), kept = run === state.day, waits = [...sound.waits];
  const full = { t, step: step.do, ...(step.item && { item: step.item }), ms: Math.max(0, (step.left ?? t) - step.begun), run: run.id, ...(waits.length && { waits }), ...entry };
  const next = easeOff({ ...run, at: run.at + 1 }, [...state.log, full]), over = next.at >= next.steps.length;
  const entries = over ? [full, { t, step: 'done', kind: run.kind, run: run.id, situation: run.situation }] : [full];
  if (!(await add(entries, kept ? (over ? null : next) : undefined))) return;   // still here, to try again
  sound.waits.splice(0, waits.length);
  Object.assign(run, next);
  if (over && state.day === run) state.day = null;
  if (state.run !== run || state.step !== step) { if (state.here === 'today') showToday(); return; }   // the phone slept while saving, and a new day has begun
  if (!over) return beginStep();
  showDone(run);
}

const daysWithoutBackup = () => {
  const from = state.backup ?? state.log[0]?.t;
  const days = from ? dayOf(Date.now()) - dayOf(from) : 0;
  return days >= WEEK ? (state.backup ? days : 'never') : 0;
};
function showDone(run) {
  state.here = 'done'; state.run = null; state.situation = run.situation; state.finished = run.day;
  const one = run.kind === 'one';
  draw(view.done({ one, done: tally((e) => (one ? e.run === run.id : dayOf(e.t) === run.day)), backupDays: daysWithoutBackup() }));
}

// ─── Sound ───
const complain = () => notify('No se ha podido reproducir.', true);
const onProgress = (part) => root.querySelector('.ribbon')?.style.setProperty('--played', part.toFixed(4));
function playItem(it, { slow = false, clip = recordings(it)[0], failed = complain } = {}) {
  const playing = clip ? sound.playBytes(state.library.clips.get(clip), { slow, onProgress }) : sound.speak(spoken(it), { slow, onProgress });
  return playing.catch(failed);
}
const playStep = (slow) => {
  const { step } = state;
  if (step.do === 'sound') return playWords([step.pair[step.played]], { slow });
  return playItem(step.it, { slow, clip: step.clip, failed: (err) => {
    // Without the sound there is nothing to answer, so the reply turns into text
    if (step.do === 'hear' && state.step === step && step.phase === 'ask' && state.here === 'step') { step.sound = false; drawStep(); }
    complain(err);
  } });
};

const playWords = (words, options) => sound.playWords(words.map((w) => w.clip), options).catch(complain);
// From the tap until the sound is over, so that nobody wonders whether the tap counted
function light(button, playing) {
  if (!playing) return;
  for (const other of root.querySelectorAll('[data-sounding]')) delete other.dataset.sounding;   // only one sounds at a time
  button.dataset.sounding = ''; button.playing = playing;
  playing.finally(() => { if (button.playing === playing) delete button.dataset.sounding; });
}

let clock;
function swapRecorder() {
  const { step } = state, d = { mic: step.mic, mine: Boolean(step.mine) }, box = root.querySelector('[data-recorder]');
  if (!box) return;
  clearNotices();   // whatever was said about the recording before is over
  box.innerHTML = step.do === 'first' ? view.firstActions(d) : view.recorderInside(d, step.do === 'new' ? 'button--quiet' : 'button--outline');
  box.querySelector('button')?.focus({ preventScroll: true });
  root.querySelector('.phrase-practice .actions__prompt')?.toggleAttribute('hidden', d.mine || step.mic === 'on');
}
async function startRecording() {
  const { step } = state;
  if (step.starting || step.mic === 'on') return;
  step.starting = true;
  try {
    const session = await sound.record();
    if (!session) return;
    const { result } = session;
    step.mic = 'on'; swapRecorder();
    const from = performance.now();
    clock = setInterval(() => { const s = Math.floor((performance.now() - from) / 1000), el = root.querySelector('[data-clock]'); if (el) el.textContent = `0:${String(s).padStart(2, '0')}`; }, 200);
    step.recorded = result.then((blob) => { if (blob.size) step.mine = blob; }).finally(() => {
      clearInterval(clock); step.mic = 'ready';
      if (state.step === step) swapRecorder();
    });
    step.recorded.catch(() => notify('La grabación no ha salido. Prueba otra vez.', true));
  } catch (err) {
    // Said where the button was, so that it doesn't cover the way forward. The next exercise tries again.
    if (state.step === step) { step.mic = err.name === 'NotAllowedError' ? 'blocked' : 'silent'; swapRecorder(); }
  } finally { step.starting = false; }
}
async function endRecording() {
  sound.stopRecording();
  await state.step?.recorded?.catch(() => {});
}

// ─── First launch, backup and lessons ───
async function openLessons(typed, options) {
  if (!cleanKey(typed)) return root.querySelector('#key')?.focus();
  const redraw = (more) => { draw(view.key({ ...options, ...more })); root.querySelector('#key').value = typed; };
  redraw({ busy: true });
  try {
    state.arrived = makeLibrary(await openWith(typed)); state.needsKey = false;
    navigator.storage?.persist?.().catch(() => {});
    await soundsLoaded;
    if (state.here !== 'key') { if (!state.run) useArrived(); return; }   // the learner didn't wait
    useLessons(state.arrived);
    showToday();
  } catch (err) {
    if (state.here !== 'key') return;
    redraw({ error: err instanceof WrongKey ? 'Esa clave no abre las lecciones. Revísala y prueba otra vez.'
      : err instanceof NoInternet ? 'No hay conexión. Para abrirlas por primera vez hace falta internet.'
        : 'Las lecciones no se han podido abrir. Prueba otra vez dentro de un rato.' });
    root.querySelector('#key').focus();
  }
}
function showKey(options = {}) { state.here = 'key'; state.keyOptions = options; draw(view.key(options)); }

const longDate = (t) => new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', ...(new Date(t).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }).format(t);
async function backupFile() {
  const { text, whole } = await store.makeBackup({ log: state.log, settings: state.settings }), d = new Date();
  const name = `splot-copia-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
  return { file: new File([text], name, { type: 'application/json' }), whole, log: state.log, entries: state.log.length };
}
function download(file) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  tellUnder('backup', 'Mira si la copia está en tus descargas.');   // no way to know, so it doesn't count as saved
}
let prepared = null;   // a copy that is ready and only waits for the next tap
async function saveBackup() {
  const again = prepared?.log === state.log && prepared.entries === state.log.length;
  try {
    const copy = again ? prepared : await backupFile(), { file } = copy;
    prepared = null;
    if (!navigator.canShare?.({ files: [file] })) return download(file);
    try { await navigator.share({ files: [file] }); } catch (err) {
      if (err.name !== 'NotAllowedError') throw err;
      if (again) return download(file);   // then it wasn't about the time
      // An iPhone opens the share window only right after a tap. If getting the file ready took too long, the next tap has it at hand.
      prepared = copy;
      return tellUnder('backup', 'La copia está lista. Toca «Guardar copia» otra vez.');
    }
    if (!copy.whole) return tellUnder('backup', 'La copia lleva tus respuestas, pero no tus grabaciones. Haz otra más tarde.', true);
    state.backup = Date.now();
    store.set('backup', state.backup).catch(() => {});
    if (state.here === 'settings') { showSettings(); return confirmOn(root.querySelector('[data-do=backup]'), 'Copia guardada.'); }
    const reminder = root.querySelector('.backup-reminder');
    if (reminder) { reminder.innerHTML = '<p>Copia guardada.</p>'; sayAloud('Copia guardada.'); }
  } catch (err) { if (!['AbortError', 'InvalidStateError'].includes(err?.name)) tellUnder('backup', 'No se ha podido guardar la copia.', true); }   // closed by the learner, or already open
}
async function backupChosen(file) {
  let b;
  try { b = store.readBackup(await inTime(file.text())); } catch (err) { return tellUnder('pick-backup', err instanceof store.NotABackup ? 'Ese archivo no es una copia de Splot.' : 'No se ha podido leer ese archivo.', true); }
  state.restoring = b;
  if (!state.log.length) return applyBackup();
  state.here = 'restore';
  draw(view.restore({ date: longDate(Date.parse(b.saved)), days: practiceDays(b.log).size, now: practiceDays(state.log).size }));
}
async function applyBackup() {
  const b = state.restoring;
  try { await store.restoreBackup(b); } catch { return notify('No se ha podido restaurar. Tu progreso sigue como estaba.', true); }
  Object.assign(state, { restoring: null, log: b.log, settings: { ...state.settings, ...b.settings }, backup: Date.parse(b.saved), day: null, run: null, planned: null });
  if (!state.library) return showKey({ imported: true });
  showSettings(); tellUnder('pick-backup', 'Copia restaurada.');
}
async function lessonChosen(file) {
  try {
    const library = makeLibrary(await importFile(await inTime(file.arrayBuffer())));
    if (state.run) state.arrived = library; else useLessons(library);
    tellUnder('pick-lesson', 'Lección importada.');
  } catch (err) {
    tellUnder('pick-lesson', err instanceof NotALesson ? 'Ese archivo no es una lección de Splot.' : err instanceof WrongKey ? 'Tu clave no abre esa lección.' : 'No se ha podido importar.', true);
  }
}
let lookedAt = 0;
async function lookForLessons() {
  if (!state.library || state.run || Date.now() - lookedAt < 3600e3) return;
  lookedAt = Date.now();
  navigator.serviceWorker?.ready.then((r) => r.update()).catch(() => {});
  try {
    const lessons = await lookForNew();
    if (!lessons) return;
    state.arrived = makeLibrary(lessons);
    if (state.run) return;
    useArrived();
    if (state.here === 'today') showToday();
    if (state.here === 'situations') showSituations();
  } catch (err) { if (err instanceof WrongKey) state.needsKey = true; else if (err instanceof NoInternet) lookedAt = 0; }
}

// ─── The other screens ───
function showSituations() {
  state.here = 'situations'; state.run = null;
  useArrived();
  const { facts } = overview({ library: state.library, log: state.log, now: Date.now(), canHear });
  draw(view.situations({ list: state.library.situations.map((s) => ({ situation: s, status: statusOf(s, facts) })) }));
}
function showSituation(id) {
  useArrived();
  if (!situationOf(id)) return showSituations();
  state.here = 'situation'; state.situation = id; state.run = null;
  draw(view.situation({ situation: situationOf(id), lang: lang(), hasSound: canHear }));
}
function showSettings() {
  state.here = 'settings'; state.run = null;
  const ago = state.backup && dayOf(Date.now()) - dayOf(state.backup);
  draw(view.settings({
    lang: lang(), voice: state.settings.voice, needsKey: state.needsKey,
    backup: !state.backup ? 'Todavía no has guardado ninguna.' : `Última: ${ago === 0 ? 'hoy' : ago === 1 ? 'ayer' : `hace ${ago} días`}`,
    voiceName: sound.polishVoice() && (/iPhone/.test(navigator.userAgent) ? 'Usar la voz del iPhone' : 'Usar la voz del dispositivo'),
  }));
}
// To find out what goes wrong on a phone that nobody else can see: a picture of this is enough
let version = '';
globalThis.caches?.keys().then((names) => { version = names.find((n) => n.startsWith('splot-'))?.slice(6) ?? ''; }).catch(() => {});
const WAITS = { cut: 'cortado', failed: 'falló' };
function forFaults() {
  const last = [...state.log.flatMap((e) => e.waits ?? []), ...sound.waits].slice(-12).map((w) => WAITS[w] ?? w);
  return { what: `Versión ${version || 'de prueba'}`, licence: last.length ? `Espera antes de los últimos sonidos, en milisegundos: ${last.join(', ')}.` : 'Todavía no ha sonado nada.' };
}
function showCredits() {
  state.here = 'credits';
  const people = [...state.library.situations.flatMap((s) => s.credits ?? []), ...(state.sounds?.credits ?? [])];
  draw(view.credits({ groups: [
    ...(people.length ? [{ title: 'Grabaciones', entries: people }] : []),
    { title: 'Tipografías', entries: [{ what: '*Bricolage Grotesque* y *Lato*', licence: 'SIL Open Font License' }] },
    { title: 'Programa', entries: [{ what: 'FSRS-6, de Open Spaced Repetition', licence: 'licencia MIT' }] },
    { title: 'Para buscar fallos', entries: [forFaults()] },
  ] }));
}
async function copyBriefing() {
  const text = briefing(situationOf(state.situation) ?? state.library.situations[0], lang());
  try { await navigator.clipboard.writeText(text); notify('Copiado. Pégalo en Claude o ChatGPT.'); } catch { notify('No se ha podido copiar.', true); }
}
// The buttons wait while a chosen file is read, not while the file window is open: closing it says nothing
function pick(what) { picker.value = ''; picker.onchange = () => { const [file] = picker.files; if (file) hold(() => what(file)); }; picker.click(); }
const inTime = (reading) => Promise.race([reading, new Promise((_, no) => { setTimeout(() => no(new Error('no answer')), 20000); })]);

// ─── What each button does ───
const tabs = { today: showToday, situations: showSituations, settings: showSettings };
const actions = {
  tab: ({ to }) => tabs[to](),
  start: () => start('day'),
  'start-short': () => start('short'),
  'start-extra': () => start('extra'),
  resume: () => { state.run = state.day; beginStep(); },
  practise: () => start('one', state.situation),
  leave: async () => { const { run } = state; await endRecording(); run.kind === 'one' ? showSituation(run.situation) : showToday(); },
  show: async () => { const { step } = state; await endRecording(); if (state.step !== step) return; step.phase = 'shown'; drawStep(); },
  grade: ({ grade }) => { const { step } = state; return finishStep({ grade: Number(grade), skill: step.do === 'hear' && !step.sound ? 'read' : step.do, ...(step.do === 'hear' && { by: step.sound ? step.clip ?? 'voice' : 'text' }) }); },
  next: async () => {
    const { step } = state;
    await endRecording();
    if (state.step !== step) return;
    if (step.do === 'first') {
      try { if (step.mine) await store.put('voices', { id: `first-${step.item}`, t: Date.now(), type: step.mine.type, data: await step.mine.arrayBuffer() }); } catch { return notify('La grabación no se ha podido guardar. Inténtalo otra vez.', true); }
      return state.step === step ? finishStep({ recorded: Boolean(step.mine) }) : undefined;
    }
    if (step.do === 'sound') return finishStep({ contrast: step.contrast, pair: step.pair.map((w) => w.pl), played: step.pair[step.played].pl, voice: step.pair[step.played].voice, right: step.choice === step.played });
    return finishStep(step.result);
  },
  play: () => playStep(false),
  'play-slow': () => playStep(true),
  'play-answer': () => playItem(item(state.step.answer)),
  'play-mine': () => sound.playBytes({ blob: state.step.mine }).catch(complain),
  'play-line': ({ line }) => playItem(item(line)),
  'play-both': () => playWords(state.step.pair),
  record: startRecording,
  'record-stop': () => endRecording(),
  letter: ({ letter }) => { const field = root.querySelector('#ending'); field.setRangeText(letter, field.selectionStart, field.selectionEnd, 'end'); },
  choose: ({ choice }) => { state.step.choice = Number(choice); state.step.phase = 'shown'; drawStep(); },
  open: ({ situation }) => showSituation(situation),
  note: () => { state.here = 'note'; draw(view.note()); },
  copy: copyBriefing,
  backup: saveBackup,
  'pick-backup': () => pick(backupChosen),
  'pick-lesson': () => pick(lessonChosen),
  restore: applyBackup,
  // On a new phone the key comes after the copy, so there may be no lessons yet
  'cancel-restore': () => { state.restoring = null; state.library ? showSettings() : showKey({ imported: state.log.length > 0 }); },
  credits: showCredits,
  'try-again': () => location.reload(),
  'new-key': () => showKey({ again: true }),
  'show-key': (_, button) => { const field = root.querySelector('#key'), hidden = field.type === 'password'; field.type = hidden ? 'text' : 'password'; button.textContent = hidden ? 'Ocultar' : 'Ver'; button.setAttribute('aria-pressed', String(hidden)); },
};
const forms = {
  key: (data) => openLessons(data.get('key'), state.keyOptions),
  note: async (data, form) => {
    const text = data.get('note').trim(), field = form.querySelector('textarea');
    if (!text) return field.focus();
    field.readOnly = true;   // nothing typed meanwhile can get lost
    const kept = await add([{ t: Date.now(), step: 'note', text }]);
    field.readOnly = false;
    if (!kept) return;
    field.value = ''; field.blur();
    if (state.here === 'note') showToday();
    confirmOn(root.querySelector('[data-form=note] [type=submit], [data-do=note]'), 'Guardado.');
  },
  ending: (data) => {
    const { step } = state, typed = data.get('ending'), verdict = checkEnding(typed, step.it);
    if (verdict === 'empty') return root.querySelector('#ending').focus();
    const attempts = [...(step.tries ?? []), typed.trim()], skill = 'end';
    if (verdict === 'right') { step.phase = 'right'; step.result = { grade: step.tried ? 2 : 3, skill, typed: attempts }; } else if (step.tried) { step.phase = 'answer'; step.result = { grade: 1, skill, typed: attempts }; } else { step.tried = verdict; step.typed = typed.trim(); step.tries = attempts; }
    drawStep();
  },
};
// While an answer is being saved, nothing else may happen: a second tap would count for the next exercise
const MOVING = new Set(['next', 'grade', 'leave', 'show', 'restore', 'note', 'key']), TOO_LONG = 45000;
let moving = null;
async function hold(what) {
  if (moving) return;
  const mine = moving = {}, open = () => { if (moving === mine) moving = null; };
  const limit = setTimeout(open, TOO_LONG);   // whatever happens, the buttons come back
  try { await what(); } finally { clearTimeout(limit); open(); }
}
function act(name, what) {
  sound.allow();
  const listening = name.startsWith('play');
  // A double tap must not answer the next screen as well. Listening does no harm
  if (moving || (!listening && performance.now() - Math.max(shownAt, sound.heldUp()) < 300)) return;
  // Some iPhones lose the microphone if they have to play something at the same time
  if (listening && (state.step?.mic === 'on' || state.step?.starting)) return notify('Detén la grabación antes de escuchar.', true);
  return MOVING.has(name) ? hold(what) : what();
}
root.addEventListener('click', (e) => { const button = e.target.closest('[data-do]'); if (button) act(button.dataset.do, () => { const going = actions[button.dataset.do]?.(button.dataset, button); if (button.dataset.do.startsWith('play')) light(button, going); return going; }); });
root.addEventListener('submit', (e) => { e.preventDefault(); act(e.target.dataset.form, () => forms[e.target.dataset.form]?.(new FormData(e.target), e.target)); });
root.addEventListener('change', (e) => {
  const { name, value, checked } = e.target;
  prepared = null;
  if (name === 'explain') state.settings.explain = value;
  else if (name === 'voice') { state.settings.voice = checked; state.planned = null; if (checked) sound.speak('Dzień dobry.').catch(complain); } else return;
  store.set('settings', state.settings).catch(() => notify('No se ha podido guardar.', true));
});
// Tapping a Polish letter must not close the keyboard
root.addEventListener('pointerdown', (e) => { if (e.target.closest('.letter-key')) e.preventDefault(); });

// While typing, everything has to fit above the iPhone keyboard
const visible = globalThis.visualViewport;
const onPhone = 'standalone' in navigator, KEYBOARD_LEAVES = 0.54;   // what is left of an iPhone's screen above the keyboard, more or less
let tallest = 0, width = innerWidth;
function makeRoomToType() {
  if (!visible) return;
  const field = document.activeElement, writing = field?.matches('input, textarea');
  if (innerWidth !== width) { width = innerWidth; tallest = 0; refit(); }   // the phone was turned
  if (!writing && innerHeight !== fitted) refit();   // this screen was drawn while the keyboard was still there
  // An installed app is told about the keyboard in three ways, depending on the version: the visible part shrinks, the whole page does, or nothing changes.
  // So the tallest height seen so far is what counts. On an iPhone a tapped field always means a keyboard, even if nobody says how high it is.
  const low = Math.min(innerHeight, visible.height); tallest = Math.max(tallest, innerHeight, visible.height);
  const seen = tallest - low > 120, typing = writing && field.matches('#ending, .capture-screen textarea') && visible.scale < 1.05 && (seen || onPhone), room = Math.round(seen ? low : tallest * KEYBOARD_LEAVES);
  root.style.setProperty('--view-height', typing ? `${room}px` : '100dvh');
  root.querySelector('.ending-screen, .capture-screen')?.classList.toggle('typing-screen', Boolean(typing));
  // Everything fits above the keyboard once the page is back at the top. Where it doesn't, Safari knows best.
  if (typing && seen && (visible.offsetTop > 1 || scrollY > 1) && root.scrollHeight <= low + 2) scrollTo(0, 0);
}
// Some versions leave the page short after the keyboard has gone. Taking it away and putting it back has it measured again.
function stretchAgain() {
  if (!onPhone || innerHeight >= tallest - 4 || document.activeElement?.matches('input, textarea')) return;
  const at = scrollY;
  root.style.display = 'none'; void root.offsetHeight; root.style.display = '';
  scrollTo(0, at); makeRoomToType();
}
visible?.addEventListener('resize', makeRoomToType);
visible?.addEventListener('scroll', makeRoomToType);
root.addEventListener('focusin', makeRoomToType);
root.addEventListener('focusout', (e) => { setTimeout(makeRoomToType, 60); if (e.target.matches('input, textarea')) setTimeout(stretchAgain, 600); });
// The first screen may be drawn before its letters arrive, and the phone can be turned
document.fonts.addEventListener('loadingdone', refit);
// All of them at once, and the first screen waits for them a moment, so that it doesn't change its letters while it's being read
const letters = Promise.race([(async () => { await Promise.all([...document.fonts].map((face) => face.load())); })().catch(() => {}), new Promise((r) => { setTimeout(r, 400); })]);
addEventListener('resize', makeRoomToType);
makeRoomToType();

document.addEventListener('visibilitychange', () => {
  const step = state.here === 'step' && state.step;
  if (document.visibilityState !== 'visible') { if (step) step.left ??= Date.now(); sound.stop(); sound.mayGoOff(); endRecording(); return; }
  // Time spent outside Splot isn't practice
  if (step?.left) { step.begun += Date.now() - step.left; step.left = null; }
  // Yesterday's session doesn't count for today, and neither does its "Listo por hoy"
  const today = dayOf(Date.now()), over = state.here === 'done' && state.finished !== today && !root.querySelector('#note')?.value.trim();
  if (state.library && (state.here === 'today' || over || (step && state.run?.day !== today))) showToday();
  lookForLessons();
});

// ─── Opening the app ───
const soundsLoaded = fetch('sounds/sounds.json', { signal: AbortSignal.timeout(10000) }).then((r) => r.json()).then(makeSounds).catch(() => null).then((sounds) => { state.sounds = sounds; });
async function begin() {
  if ('serviceWorker' in navigator) {
    // After an update, Hoy reloads itself. Anywhere else the new version waits until Hoy comes up again.
    // The very first one only takes charge of the page, that isn't an update.
    const worker = navigator.serviceWorker;
    let inCharge = Boolean(worker.controller);
    worker.addEventListener('controllerchange', () => { const update = inCharge; inCharge = Boolean(worker.controller); if (!update) return; state.updated = true; if (state.here === 'today' && !state.run) location.reload(); });
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  sound.onVoices(() => {
    state.planned = null;
    if (state.here === 'settings') showSettings();
    if (state.here === 'today' && state.library && state.settings.voice) showToday();
  });
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  // Only Safari on an iPhone or iPad has `standalone`. There, the app and its progress live behind the Home Screen icon.
  if ('standalone' in navigator && !installed) { await letters; return draw(view.install()); }
  try {
    const [settings, log, day, backup] = await Promise.all([store.get('settings'), store.all('log'), store.get('run'), store.get('backup'), letters]);
    Object.assign(state.settings, settings);
    Object.assign(state, { log, day: day ?? null, backup: backup ?? null });
    const lessons = await store.all('lessons');
    useLessons(lessons.length ? makeLibrary(lessons) : null);
    state.needsKey = Boolean(state.library) && !(await store.get('key'));
  } catch { return draw(view.broken({ installed })); }
  if (!state.library) return showKey({ imported: state.log.length > 0 });
  await soundsLoaded;
  try { showToday(); } catch {
    // Whatever goes wrong with today's session, the way to save a copy stays open
    showSettings();
    notify('No se ha podido preparar la sesión de hoy. Guarda una copia.', true);
  }
  lookForLessons();
}
begin();
