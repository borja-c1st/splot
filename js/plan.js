// What to practise today. The rules come from the plan this app was built on:
// three minutes of review aloud, four of hearing a reply and answering it, two of new lines, one of sounds or endings.
import { chance, dayOf, dueOn, remember, NOT_YET, YES } from './memory.js';

const USUAL = { first: 25, say: 20, hear: 35, read: 20, end: 22, new: 30, sound: 12 };   // seconds, until the app knows this learner's pace
const REVIEW = 180, HEAR = 240, NEW = 160, LAST = 60, SHORT = 180, EXTRA = 300, FULL = 600;
const NEW_A_DAY = 3, RESTED = 2, LONGEST_STEP = 90e3;
export const FULL_WEEK = 5;

const PRACTICE = new Set(['say', 'hear', 'read', 'end', 'new']);
const sum = (list) => list.reduce((a, b) => a + b, 0);
const spent = (entries) => sum(entries.map((e) => Math.min(e.ms ?? 0, LONGEST_STEP))) / 1000;

function shuffle(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

export function pace(log) {
  const out = {};
  for (const [step, usual] of Object.entries(USUAL)) {
    const recent = log.filter((e) => e.step === step && e.ms).slice(-40);
    out[step] = (usual * 8 + spent(recent)) / (8 + recent.length);
  }
  return out;
}

// A day counts once a session was finished, or after three minutes of practice
export function practiceDays(log) {
  const time = new Map(), days = new Set();
  for (const e of log) {
    const day = dayOf(e.t);
    if (e.step === 'done') days.add(day);
    if (!e.ms) continue;
    time.set(day, (time.get(day) ?? 0) + Math.min(e.ms, LONGEST_STEP));
    if (time.get(day) >= 180e3) days.add(day);
  }
  return days;
}

export function daysThisWeek(log, now) {
  const today = dayOf(now), monday = today - ((today + 3) % 7);
  return [...practiceDays(log)].filter((d) => d >= monday && d <= today).length;
}

// Under four days in the last seven: nothing new until the rhythm is back. The first week is free.
export function inRhythm(log, now) {
  const today = dayOf(now), days = [...practiceDays(log)].filter((d) => d < today);
  if (!days.length || today - Math.min(...days) < 7) return true;
  return days.filter((d) => d >= today - 7).length >= 4;
}

// Hearing a reply and reading it are different skills, so a line read for lack of a recording isn't counted as heard.
export const skillFor = (item, canHear) => (item.role === 'hear' && !canHear(item) ? 'read' : item.role);

// Everything that has been met, and the answers among them: the app never asks for one it hasn't taught
export const met = (log) => new Set(log.filter((e) => PRACTICE.has(e.step) && e.item).map((e) => e.item));
export const answersTo = (item, library, known) => (item.answers ?? []).filter((id) => library.items.get(id)?.ok && known.has(id));

export function overview({ library, log, now, canHear }) {
  const today = dayOf(now), cards = remember(log), known = met(log);
  const facts = [...library.items.values()].filter((item) => item.ok).map((item) => {
    const skill = skillFor(item, canHear), card = cards.get(`${item.id}:${skill}`);
    return { item, skill, card, known: known.has(item.id), due: !card || dueOn(card) <= today, chance: card ? chance(card, today) : 0 };
  });
  return { today, cards, known, facts };
}

// "Ya sale sola" is about talking, so every reply has to have been understood by ear
export function statusOf(situation, facts) {
  const lines = facts.filter((f) => f.item.situation === situation.id);
  if (!lines.some((f) => f.known)) return 'new';
  const spoken = lines.filter((f) => f.item.role === 'say' || f.item.role === 'hear');
  return spoken.length && spoken.every((f) => f.skill === f.item.role && f.card?.grade === YES && f.card.stability >= 14) ? 'ready' : 'active';
}

export function plan({ library, log, now, canHear = () => false, sounds = null, kind = 'day', situation = null, random = Math.random }) {
  const secs = pace(log), { today, known, facts: every } = overview({ library, log, now, canHear });
  const facts = situation ? every.filter((f) => f.item.situation === situation) : every;
  const role = (...roles) => (f) => roles.includes(f.item.role);
  const step = (f, part) => ({ do: f.item.role, item: f.item.id, part });
  const cost = (f) => secs[f.item.role], costs = (list) => sum(list.map(cost));
  const weakest = (list) => [...list].sort((a, b) => a.chance - b.chance);
  const fit = (list, limit) => { let t = 0; return list.filter((f) => (t + cost(f) <= limit + 1 ? (t += cost(f), true) : false)); };
  const learned = facts.filter((f) => f.known), aloud = learned.filter(role('say', 'read')), dueAloud = aloud.filter((f) => f.due);
  const parts = [], total = () => sum(parts.map((p) => p.seconds));
  const add = (name, steps) => { if (steps.length) parts.push({ name, steps, seconds: sum(steps.map((s) => secs[s.do])) }); };

  // Anything new waits while the reviews take over three minutes, or until the rhythm is back
  const allowNew = costs(dueAloud) <= REVIEW && inRhythm(log, now);

  // New lines come in the order of the lesson, variations at the end. A question comes straight after the first answer to it, never before.
  const waiting = () => {
    const list = facts.filter((f) => !f.known && !role('end')(f)), left = new Set([...list.filter((f) => !f.item.later), ...list.filter((f) => f.item.later)]), out = [];
    const take = (f) => { left.delete(f); out.push(f); };
    for (const f of [...left]) {
      if (!left.has(f)) continue;
      const answers = (f.item.answers ?? []).filter((id) => library.items.get(id)?.ok);
      if (answers.length && !answers.some((id) => known.has(id) || out.some((o) => o.item.id === id))) { const first = [...left].find((o) => answers.includes(o.item.id)); if (first) take(first); }
      take(f);
      if (role('say')(f)) { const question = [...left].find((o) => o.item.answers?.includes(f.item.id)); if (question) take(question); }
    }
    return out;
  };
  // Look at two, then recall both, then the next two. A sign is met by trying it.
  const introduce = (list) => {
    const steps = [];
    for (let i = 0; i < list.length; i += 2) {
      const two = list.slice(i, i + 2);
      steps.push(...two.filter((f) => !role('read')(f)).map((f) => ({ do: 'new', item: f.item.id, part: 'new' })), ...two.map((f) => ({ ...step(f, 'new'), fresh: true })));
    }
    return steps;
  };
  const newCost = (f) => cost(f) + (role('read')(f) ? 0 : secs.new);

  // Several replies in random order, so the next one can't be guessed. Most of the time goes to those that ask for an answer,
  // the rest to those that only have to be understood. What can be heard comes before what has to be read.
  const replies = (limit, twice) => {
    const all = learned.filter(role('hear')), asks = (f) => answersTo(f.item, library, known).length > 0, first = (f) => (f.due ? 0 : 2) + (f.skill === 'hear' ? 0 : 1);
    const inTurn = (list) => { const once = weakest(list).sort((a, b) => first(a) - first(b)); return twice && all.length >= 3 ? [...once, ...once] : once; };
    const talk = fit(inTurn(all.filter(asks)), limit * 0.75), understand = fit(inTurn(all.filter((f) => !asks(f))), limit - costs(talk)), left = limit - costs(talk) - costs(understand);
    const chosen = [...talk, ...understand, ...fit(inTurn(all.filter(asks)).slice(talk.length), left)];
    let mixed = shuffle(chosen, random);
    for (let tries = 0; tries < 20 && mixed.some((f, i) => i && f === mixed[i - 1]); tries++) mixed = shuffle(chosen, random);
    return mixed.filter((f, i) => !i || f !== mixed[i - 1]);
  };

  if (kind === 'short') {
    add('review', shuffle(fit([...weakest(learned.filter((f) => f.due)), ...weakest(learned.filter((f) => !f.due))], SHORT), random).map((f) => step(f, 'review')));
  } else if (kind === 'extra') {
    const rested = learned.filter((f) => !f.card || f.card.day < today), pool = rested.length >= 4 ? rested : learned;
    const heard = replies(EXTRA * 0.6, true).filter((f) => pool.includes(f));
    add('hear', heard.map((f) => step(f, 'hear')));
    add('review', shuffle(fit(weakest(pool.filter(role('say', 'read', 'end'))), EXTRA - costs(heard)), random).map((f) => step(f, 'review')));
  } else if (kind === 'one') {
    // Asked for by name, so a situation that hasn't been started may start here
    if (allowNew || !learned.length) add('new', introduce(waiting().slice(0, NEW_A_DAY)));
    add('hear', replies(150, true).map((f) => step(f, 'hear')));
    add('review', shuffle(fit(weakest(learned.filter(role('say', 'read', 'end'))), 150), random).map((f) => step(f, 'review')));
    if (!parts.length) add('last', facts.filter(role('end')).slice(0, 3).map((f) => step(f, 'last')));
  } else {
    if (!log.some((e) => e.item) && library.first.length) add('first', library.first.map((item) => ({ do: 'first', item, part: 'first' })));

    // Sounds one day, endings the next. Once every sound is known, endings every day.
    const soundDay = sounds && practiceDays(log.filter((e) => dayOf(e.t) < today)).size % 2 === 0;
    let last = soundDay ? sounds.trials({ log, today, count: Math.max(3, Math.floor(LAST / secs.sound)), random }) : [];
    const dueEndings = learned.filter((f) => role('end')(f) && f.due);
    // "Volverá mañana" has to be true on a day for sounds as well
    const review = fit(weakest([...dueAloud, ...(last.length ? dueEndings.filter((f) => f.card?.grade === NOT_YET) : [])]), REVIEW);
    const heard = replies(HEAR, learned.some((f) => f.skill === 'hear'));

    if (!last.length) {
      // An ending waits for the line that shows it, because the exercise gives no translation
      const begun = new Set(learned.map((f) => f.item.situation)), shown = ({ item }) => (library.items.get(item.after)?.ok ? known.has(item.after) : begun.has(item.situation));
      const unseen = allowNew ? facts.filter((f) => role('end')(f) && !f.known && shown(f)).slice(0, 2) : [];
      last = fit([...weakest(dueEndings), ...unseen], LAST + 10).map((f) => step(f, 'last'));
    }

    const fresh = [], used = total() + costs(review) + costs(heard) + sum(last.map((s) => secs[s.do]));
    if (allowNew) {
      const already = new Set(log.filter((e) => e.step === 'new' && dayOf(e.t) === today).map((e) => e.item)).size;
      for (const f of waiting()) {
        const time = sum(fresh.map(newCost)) + newCost(f);
        if (fresh.length + already >= NEW_A_DAY || (fresh.length && time > NEW + 10) || used + time > FULL) break;
        fresh.push(f);
      }
    }
    // Whatever is left of the ten minutes: today's lines once more at the end, then the weakest of those that have rested
    let left = FULL - used - sum(fresh.map(newCost));
    const again = fit(fresh.filter((f) => !role('read')(f)), left);
    left -= costs(again);
    const rested = fit(weakest(aloud.filter((f) => !f.due && today - f.card.day >= RESTED)), Math.min(left, REVIEW - costs(review)));

    add('review', shuffle([...review, ...rested], random).map((f) => step(f, 'review')));
    add('hear', heard.map((f) => step(f, 'hear')));
    add('new', introduce(fresh));
    add('last', last);
    add('again', again.map((f) => step(f, 'again')));
    if (!parts.length) add('review', shuffle(fit(weakest(learned), SHORT), random).map((f) => step(f, 'review')));
  }

  const steps = parts.flatMap((p) => p.steps), about = (id) => library.items.get(id)?.situation, count = new Map();
  for (const s of steps) if (s.item) count.set(about(s.item), (count.get(about(s.item)) ?? 0) + (s.do === 'new' ? 100 : 1));
  const shown = parts.map((p) => ({ name: p.name, minutes: Math.max(1, Math.round(p.seconds / 60)), steps: p.steps.length, sounds: p.steps.some((s) => s.do === 'sound'),
    read: p.name === 'hear' && !p.steps.some((s) => canHear(library.items.get(s.item))) }));
  return { kind, steps, parts: shown, minutes: sum(shown.map((p) => p.minutes)), situation: situation ?? [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? library.situations[0]?.id };
}

// The minutes above are a guess. If today's reviews really took much longer, the new lines wait for another day.
export function easeOff(run, log) {
  const fresh = (x) => x === 'new' || x === 'again';
  if (run.steps[run.at]?.part !== 'new' || run.steps[run.at - 1]?.part === 'new') return run;
  const reviews = log.filter((e) => e.run === run.id && e.step !== 'done').filter((e, i) => run.steps[i]?.part === 'review');
  if (spent(reviews) <= REVIEW * 1.5) return run;
  return { ...run, steps: run.steps.filter((s) => !fresh(s.part)), parts: run.parts.filter((p) => !fresh(p.name)) };
}
