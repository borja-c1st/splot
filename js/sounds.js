// The sound drill: hear a word, say which of two it was. Only recordings of real people, several voices.
// The first time, a short test of every contrast. After that one minute on the weakest, until it's heard in new words and voices.
import { dayOf } from './memory.js';
import { fromBase64 } from './pack.js';

const IN_TEST = 3, RECENT = 10, GOOD = 9, PAIRS = 3, MONTH = 30;

// data: { contrasts: [{ id, pairs: [['wiesz', 'wieś'], …] }], words: { wiesz: { es, en, clips: [{ id, voice, audio }] } } }
export function makeSounds(data) {
  if (!data?.contrasts?.length) return null;
  const pick = (list, random) => list[Math.floor(random() * list.length)];

  function standing(log, today) {
    return data.contrasts.map((c) => {
      const mine = log.filter((e) => e.step === 'sound' && e.contrast === c.id && Array.isArray(e.pair)), recent = mine.slice(-RECENT), right = recent.filter((e) => e.right).length;
      const known = recent.length === RECENT && right >= GOOD && new Set(recent.map((e) => e.pair.join())).size >= Math.min(PAIRS, c.pairs.length);
      return { c, mine, known, chance: (right + 1) / (recent.length + 2), away: mine.length ? today - dayOf(mine.at(-1).t) : Infinity };
    });
  }

  // A person who recorded both words says both. With a different person for each, the voice alone would give the answer away.
  function choose(pair, times, random) {
    const least = (list) => { const n = Math.min(...list.map((x) => times(x.id))); return pick(list.filter((x) => times(x.id) === n), random); };
    const all = pair.map((w) => data.words[w].clips), shared = all.map((mine, i) => mine.filter((x) => all[1 - i].some((y) => y.voice === x.voice)));
    const played = random() < 0.5 ? 0 : 1, clip = least(shared[played].length ? shared[played] : all[played]);
    const other = least(shared[1 - played].length ? shared[1 - played].filter((x) => x.voice === clip.voice) : all[1 - played]);
    return { played, clips: played ? [other.id, clip.id] : [clip.id, other.id] };
  }

  // Words and voices that haven't been heard yet come first, and either word can be the one that plays
  function some(c, count, heard, random) {
    const out = [], times = (id) => heard.get(id) ?? 0;
    let pairs = [];
    while (out.length < count) {
      if (!pairs.length) {
        pairs = c.pairs.map((pair) => ({ pair, n: pair.reduce((n, w) => n + times(w), 0) + random() })).sort((a, b) => b.n - a.n).map((p) => p.pair);
        if (out.length && pairs.length > 1 && pairs.at(-1) === out.at(-1).pair) pairs.unshift(pairs.pop());
      }
      const pair = pairs.pop(), { played, clips } = choose(pair, times, random);
      heard.set(pair[played], times(pair[played]) + 1); heard.set(clips[played], times(clips[played]) + 1);
      out.push({ do: 'sound', part: 'last', contrast: c.id, pair, clips, played });
    }
    return out;
  }

  return {
    trials({ log, today, count, random }) {
      const all = standing(log, today), heard = new Map();
      for (const e of log) if (e.step === 'sound') for (const id of [e.played, e.voice]) heard.set(id, (heard.get(id) ?? 0) + 1);
      const untested = all.filter((s) => !s.mine.length);
      if (untested.length) {
        const rounds = untested.map((s) => some(s.c, IN_TEST, heard, random));
        return Array.from({ length: IN_TEST }, (_, i) => rounds.map((r) => r[i])).flat();   // one of each, three times round
      }
      const next = all.find((s) => s.known && s.away >= MONTH) ?? all.filter((s) => !s.known).sort((a, b) => a.chance - b.chance || b.away - a.away)[0];
      return next ? some(next.c, count, heard, random) : [];
    },
    // The words, meanings and recordings behind a step
    look: (step) => step.pair.map((w, i) => { const word = data.words[w], clip = word?.clips.find((x) => x.id === step.clips[i]); return clip && { pl: w, es: word.es, en: word.en, voice: clip.id, clip: { data: fromBase64(clip.audio), type: 'audio/mp4' } }; }),
    credits: data.credits ?? [],
  };
}
