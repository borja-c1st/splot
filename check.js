// One-page check of what the real app will need from the iPhone.
// Everything stays on the phone: nothing is sent anywhere.
const $ = (id) => document.getElementById(id);
const results = {};
let store = {};

const LABELS = {
  home: 'Home Screen', offline: 'Without internet', play: 'Plays sound', record: 'Records voice',
  backup: 'Backup', memory: 'Remembers', voice: 'Polish voice',
};

function setState(key, kind, text) {
  results[key] = { kind, text };
  const el = $('s-' + key);
  el.textContent = text;
  el.className = 'state' + (kind === 'ok' ? ' ok' : kind === 'bad' ? ' bad' : '');
  renderSummary();
}

function renderSummary() {
  const lines = Object.keys(LABELS).map((k) => {
    const r = results[k];
    const mark = !r ? '•' : r.kind === 'ok' ? '✓' : r.kind === 'bad' ? '✗' : '•';
    return `${mark} ${LABELS[k]}: ${r ? r.text : 'to do'}`;
  });
  if (store.recordType) lines.push(`Recording format: ${store.recordType}`);
  if (store.voiceReport) lines.push(`What the phone says about the voice: ${store.voiceReport}`);
  // The iOS version is left out on purpose: Safari no longer reports it reliably.
  lines.push(`${/iPhone/.test(navigator.userAgent) ? 'iPhone' : 'Not an iPhone'}, ${new Date().toLocaleString('en-GB')}`);
  $('summary').textContent = lines.join('\n');
}

// --- Saved data (IndexedDB, the same storage the real app will use) ---
function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('polish-check', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
let dbPromise;
const db = () => (dbPromise ??= openDb());
async function read(key) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const req = d.transaction('kv').objectStore('kv').get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function write(key, value) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction('kv', 'readwrite');
    tx.objectStore('kv').put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
async function saveStore(patch) {
  store = { ...store, ...patch };
  await write('store', store);
}

// --- 1. Home Screen ---
function checkHome() {
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  setState('home', installed ? 'ok' : 'wait', installed ? 'Yes' : 'Not yet');
  $('home-text').textContent = installed
    ? 'You opened it from the Home Screen icon.'
    : 'In Safari, tap Share (it may be inside the page menu), then “Add to Home Screen”. Make sure “Open as Web App” is on. Open it from the new icon and do the rest there.';
}

// --- 2. Offline ---
// Asks for the one file that is never saved on the phone. A timeout counts as online, so slow internet can't pass for none.
async function noInternet() {
  if (!navigator.onLine) return true;
  try {
    await fetch('sw.js', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    return false;
  } catch (err) {
    return err.name === 'TypeError';
  }
}
async function checkOffline() {
  if (!('serviceWorker' in navigator)) {
    setState('offline', 'bad', 'Not supported');
    $('offline-text').textContent = 'This browser can’t keep the app for offline use.';
    return;
  }
  try {
    await navigator.serviceWorker.register('sw.js');
    await Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('it took too long. Close the app and open it again')), 20000))]);
    if (await noInternet()) await saveStore({ openedOffline: new Date().toISOString() });
    if (store.openedOffline) {
      setState('offline', 'ok', 'Yes');
      $('offline-text').textContent = 'It opened with no internet.' + (store.playOffline ? '' : ' While still in flight mode, play the sound below.');
    } else {
      setState('offline', 'wait', 'Ready to test');
      $('offline-text').textContent = 'Turn on flight mode with Wi-Fi off, close this app fully, and open it again from the icon.';
    }
  } catch (err) {
    setState('offline', 'bad', 'Failed');
    $('offline-text').textContent = `Couldn’t save the app on this phone: ${err.message}`;
  }
}

// --- 3. Play ---
$('play').addEventListener('click', async () => {
  try {
    $('clip').currentTime = 0;
    await $('clip').play();
    $('play-ask').hidden = false;
  } catch (err) {
    setState('play', 'bad', err.name);
  }
});

// --- 4. Record ---
let replayUrl;
function playBlob(blob) {
  if (replayUrl) URL.revokeObjectURL(replayUrl);
  replayUrl = URL.createObjectURL(blob);
  return new Audio(replayUrl).play();
}
$('record').addEventListener('click', async () => {
  const button = $('record');
  let stream;
  button.disabled = true;
  // Set to playback only, an iPhone refuses the microphone. And on iOS 27 its own voice can mute a recording.
  if (window.speechSynthesis?.speaking) window.speechSynthesis.cancel();
  soundAs('auto');
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported(t));
    const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks = [];
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise((resolve, reject) => { recorder.onstop = resolve; recorder.onerror = (e) => reject(e.error); });
    recorder.start();
    $('record-text').textContent = 'Recording. Say something…';
    await new Promise((r) => setTimeout(r, 3000));
    recorder.stop();
    await stopped;
    const blob = new Blob(chunks, { type: recorder.mimeType });
    if (!blob.size) throw new Error('The recording was empty');
    await write('recording', blob);
    await saveStore({ recordType: recorder.mimeType, recordedOn: new Date().toDateString() });
    $('record-text').textContent = 'Saved. Playing it back…';
    $('record-ask').hidden = false;
    $('replay').hidden = false;
    renderSummary();
    stream.getTracks().forEach((t) => t.stop());
    await playBlob(blob).catch(() => { $('record-text').textContent = 'Saved. Tap “Play saved recording”.'; });
  } catch (err) {
    const denied = err.name === 'NotAllowedError';
    setState('record', 'bad', denied ? 'No permission' : 'Failed');
    $('record-text').textContent = denied
      ? 'The microphone was refused. Tap Record again and choose Allow.'
      : `It didn’t work: ${err.message}`;
  } finally {
    stream?.getTracks().forEach((t) => t.stop());
    button.disabled = false;
  }
});
$('replay').addEventListener('click', async () => {
  try {
    await playBlob(await read('recording'));
    $('record-ask').hidden = false;
  } catch (err) {
    setState('record', 'bad', 'Can’t replay');
    $('record-text').textContent = `The saved recording didn’t play: ${err.message}`;
  }
});

// --- Yes / no answers for sound and voice ---
document.addEventListener('click', async (e) => {
  const answer = e.target.dataset?.answer;
  if (!answer) return;
  const [key, value] = answer.split(':');
  $(key + '-ask').hidden = true;
  const patch = { [key]: value };
  // The app depends most on sound without internet, so that answer is also kept apart.
  if (key === 'play' && await noInternet()) patch.playOffline = value;
  await saveStore(patch);
  showAnswer(key);
});
function showAnswer(key) {
  if (key === 'voice') return showVoice();
  const value = store[key];
  if (!value) return;
  if (value === 'no') setState(key, 'bad', 'Not heard');
  else if (key !== 'play') setState(key, 'ok', 'Yes');
  else if (store.playOffline === 'yes') setState('play', 'ok', 'Yes, offline too');
  else if (store.playOffline === 'no') setState('play', 'bad', 'Not offline');
  else setState('play', 'wait', 'Yes, now try offline');
}

// --- 5. Backup ---
$('save').addEventListener('click', async () => {
  const code = Math.random().toString(36).slice(2, 8);
  await saveStore({ backupCode: code });
  const text = JSON.stringify({ app: 'polish-check', code, saved: new Date().toISOString() }, null, 2);
  const file = new File([text], 'polish-backup.json', { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] });
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file);
      a.download = file.name;
      a.click();
    }
    $('backup-text').textContent = 'Now tap Open and pick polish-backup.json.';
  } catch (err) {
    if (err.name === 'AbortError') { $('backup-text').textContent = 'Not saved yet.'; return; }
    setState('backup', 'bad', 'Can’t save');
    $('backup-text').textContent = `Saving failed: ${err.message}`;
  }
});
$('open').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let data = null;
  try { data = JSON.parse(await file.text()); } catch { /* not our file */ }
  if (data?.app !== 'polish-check') {
    $('backup-text').textContent = `“${file.name}” isn’t the backup from this page. Pick polish-backup.json.`;
    return;
  }
  const same = data.code === store.backupCode;
  await saveStore({ backup: same ? 'yes' : 'old' });
  showBackup();
});
function showBackup() {
  if (store.backup === 'yes') { setState('backup', 'ok', 'Yes'); $('backup-text').textContent = 'Saved and opened again correctly.'; }
  if (store.backup === 'old') { setState('backup', 'wait', 'Older file'); $('backup-text').textContent = 'That is an earlier backup. Pick the newest one.'; }
}

// --- 6. Memory ---
async function checkMemory() {
  const today = new Date().toDateString();
  const days = [...new Set([...(store.days ?? []), today])];
  await saveStore({ days });
  const kept = await navigator.storage?.persist?.().catch(() => false);
  const recording = await read('recording');
  const nextDay = days.length > 1;
  const olderRecording = recording && store.recordedOn && store.recordedOn !== today;
  setState('memory', nextDay ? 'ok' : 'wait', nextDay ? `Yes, ${days.length} days` : 'Open it tomorrow');
  $('memory-text').textContent = (nextDay
    ? `First opened ${days[0]}.${olderRecording ? ' Your earlier recording is still here. Tap “Play saved recording” above to check it.' : ''}`
    : 'Open it again tomorrow to see whether everything is still here.')
    + (kept ? ' The phone agreed to keep the data.' : ' The phone didn’t promise to keep the data, so backups matter.');
  if (recording) $('replay').hidden = false;
}

// --- 7. Polish voice ---
// In silent mode an iPhone mutes its own voice, though not recordings, and the page can't tell. Playing a moment of silence as
// a recording, in the same tap, has made the voice audible on a real iPhone. The answer shows whether it does on this one.
const soundAs = (type) => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* stays as it was */ } };
const wav = atob('UklGRrQBAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YZABAACA' + 'gICA'.repeat(133));   // 0.05 s of silence
const silence = new Audio(URL.createObjectURL(new Blob([Uint8Array.from(wav, (c) => c.charCodeAt(0))], { type: 'audio/wav' })));
let polish, saying;
function checkVoice() {
  const synth = window.speechSynthesis;
  const update = () => { polish = synth?.getVoices().find((v) => /^pl\b/i.test(v.lang)); $('speak').disabled = !polish; showVoice(); };
  update();
  synth?.addEventListener?.('voiceschanged', update);
}
function showVoice() {
  if (!polish) return setState('voice', 'wait', 'None found');
  const [kind, text] = { yes: ['ok', 'heard'], no: ['bad', 'not heard'] }[store.voice] ?? ['wait', 'not tried yet'];
  setState('voice', kind, `${polish.name}, ${text}`);
  $('voice-text').textContent = store.voice === 'no'
    ? 'Turn silent mode off and tap “Hear it” again. On newer iPhones it’s in Settings, under Sounds & Haptics. On older ones it’s the switch above the volume buttons.' : '';
}
$('speak').addEventListener('click', () => {
  const synth = window.speechSynthesis, busy = synth.speaking || synth.pending;
  soundAs('playback');
  silence.play().catch(() => {});
  $('voice-ask').hidden = false;
  saying = null;
  const say = () => {
    const u = saying = new SpeechSynthesisUtterance('Dzień dobry. Poproszę małą kawę.');
    const report = (text) => { if (saying === u) saveStore({ voiceReport: text }).then(renderSummary); };
    let begun = 0;
    u.lang = 'pl-PL';
    u.voice = polish;
    u.onstart = () => { begun = Date.now(); report('it started'); };
    u.onend = () => { report(`it spoke for ${((Date.now() - begun) / 1000).toFixed(1)} s`); if (saying === u) soundAs('auto'); };
    u.onerror = (e) => report(`it failed (${e.error})`);
    setTimeout(() => { if (!begun) report('it never started'); }, 5000);
    synth.speak(u);
  };
  if (!busy) return say();
  synth.cancel();
  setTimeout(say, 150);   // some iPhones drop whatever comes right after a cancel
});

(async () => {
  try {
    store = (await read('store')) ?? {};
  } catch (err) {
    setState('memory', 'bad', 'No storage');
    $('memory-text').textContent = `This browser won’t save data here: ${err.message}`;
  }
  checkHome();
  showAnswer('play');
  showAnswer('record');
  showBackup();
  checkVoice();
  renderSummary();
  if (!results.memory) await checkMemory();
  await checkOffline();
})();
