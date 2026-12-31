// When to see each line again: FSRS-6 with its published default weights.
// Every answer is kept in the log, so the schedule is always worked out from scratch and can be changed later.
const W = [0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542];
const DECAY = -W[20];
const FACTOR = 0.9 ** (1 / DECAY) - 1;
const LONGEST = 180;

export const NOT_YET = 1, NEARLY = 2, YES = 3;

// A day ends at four in the morning, so practising after midnight still belongs to the evening before.
export function dayOf(time) {
  const d = new Date(time);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() - (d.getHours() < 4 ? 1 : 0)) / 864e5;
}

const between = (d) => Math.min(10, Math.max(1, d));
const firstDifficulty = (grade) => W[4] - Math.exp(W[5] * (grade - 1)) + 1;

// How likely the line still comes to mind, from 0 to 1
export const chance = (card, day) => (1 + (FACTOR * Math.max(0, day - card.day)) / card.stability) ** DECAY;

// Days until that chance has dropped to 90%. A missed line always comes back the next day, as the app says.
export const wait = (card) => (card.grade === NOT_YET ? 1 : Math.min(LONGEST, Math.max(1, Math.round(card.stability))));
export const dueOn = (card) => card.day + wait(card);

export function review(card, grade, day) {
  if (!card) return { stability: W[grade - 1], difficulty: between(firstDifficulty(grade)), day, grade, times: 1 };
  const { stability: s, difficulty: d } = card;
  let stability;
  if (day <= card.day) {
    const change = Math.exp(W[17] * (grade - 3 + W[18])) * s ** -W[19];
    stability = s * (grade >= YES ? Math.max(1, change) : change);
  } else {
    const r = chance(card, day);
    stability = grade === NOT_YET
      ? Math.min(W[11] * d ** -W[12] * ((s + 1) ** W[13] - 1) * Math.exp(W[14] * (1 - r)), s / Math.exp(W[17] * W[18]))
      : s * (1 + Math.exp(W[8]) * (11 - d) * s ** -W[9] * (Math.exp(W[10] * (1 - r)) - 1) * (grade === NEARLY ? W[15] : 1));
  }
  const eased = d + (-W[6] * (grade - 3) * (10 - d)) / 9;
  const difficulty = between(W[7] * firstDifficulty(4) + (1 - W[7]) * eased);
  return { stability: Math.max(0.001, stability), difficulty, day: Math.max(day, card.day), grade, times: card.times + 1 };
}

// Understanding, saying and endings are remembered apart: one card for each line and skill.
export function remember(log) {
  const cards = new Map();
  for (const e of log) {
    if (!e.grade) continue;
    const key = `${e.item}:${e.skill}`;
    cards.set(key, review(cards.get(key), e.grade, dayOf(e.t)));
  }
  return cards;
}
