// Phones differ in height, and so do the lines. A screen that is too tall is tightened one step at a time, until it fits
// without scrolling: css/app.css says what each step takes away. If the last one isn't enough, the page scrolls.
const STEPS = 5;
// The gap is about as wide as the word needs, so that the full stop stays with it. It counts the longer of the two forms, so it gives nothing away.
const WIDE = /[mwMW]/, NARROW = /[iljtfrI ,.]/;
function sizeGap(root) {
  const field = root.querySelector('.sentence__input'), gap = field?.closest('.sentence__blank');
  if (gap) gap.style.setProperty('--answer-width', `${Math.max(3.6, [...field.dataset.longest].reduce((n, c) => n + (WIDE.test(c) ? 0.9 : NARROW.test(c) ? 0.36 : 0.6), 0.9)).toFixed(2)}em`);
}

export function fit(root) {
  sizeGap(root);
  root.removeAttribute('data-tight');
  if (root.querySelector('[data-long]')) return 0;
  let step = 0;
  while (step < STEPS && document.documentElement.scrollHeight > innerHeight + 1) root.dataset.tight = Array.from({ length: ++step }, (_, i) => i + 1).join(' ');
  return step;
}
