// Tells apart a right ending, a missing Polish letter and a wrong ending.
const PLAIN = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };
const tidy = (text) => text.normalize('NFC').toLowerCase().replace(/[.,!?…]+/g, ' ').replace(/\s+/g, ' ').trim();
export const plain = (text) => tidy(text).replace(/[ąćęłńóśźż]/g, (c) => PLAIN[c]);

// Someone may type the whole sentence, or a word or two around the gap, like "na pizzę"
function missingPart(typed, frame) {
  const [before, after] = frame.split('___').map(tidy);
  let text = tidy(typed);
  const words = before.split(' '), lead = words.map((_, i) => words.slice(i).join(' ')).find((w) => w && plain(text).startsWith(plain(w) + ' '));
  if (lead) text = text.slice(lead.length).trim();
  if (after && plain(text).endsWith(' ' + plain(after))) text = text.slice(0, -after.length).trim();
  return text;
}

export function checkEnding(typed, { frame, from, to }) {
  const text = missingPart(typed, frame), target = tidy(to), start = tidy(from);
  if (!text) return 'empty';
  if (text === target) return 'right';
  if (plain(text) !== plain(target)) return 'wrong';
  // "mała kawę" for "małą kawę": the letters nearly match, but one word was left as it was, Polish letters and all
  const typedWords = text.split(' '), targetWords = target.split(' '), startWords = start.split(' ');
  const unchanged = typedWords.some((w, i) => w !== targetWords[i] && w === startWords[i] && w !== plain(w));
  return unchanged ? 'wrong' : 'nearly';
}

// The part of each word that changed, to underline it: "małą kawę" from "mała kawa" gives mał[ą] kaw[ę]
export function changes(from, to) {
  const start = from.split(' ');
  return to.split(' ').map((word, i) => {
    const old = start[i] ?? '';
    let same = 0;
    while (same < word.length && word[same] === old[same]) same++;
    return word === old ? { same: word, changed: '' } : { same: word.slice(0, same), changed: word.slice(same) };
  });
}
