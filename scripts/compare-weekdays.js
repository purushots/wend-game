/* Print each day's boards next to past LinkedIn dailies, on the same measures.
 *   node scripts/compare-weekdays.js */
'use strict';

const fs = require('fs');
const path = require('path');
const { features } = require('./grade.js');
const PROFILE = require('./weekday-profile.json');

const win = {};
new Function('window', fs.readFileSync(path.join(__dirname, '..', 'js', 'weekdays.js'), 'utf8'))(win);
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const sum = (l) => l.reduce((a, b) => a + b, 0);
const MEASURE = {
  size: (f) => f.size, words: (f) => f.lengths.length, letters: (f) => sum(f.lengths), 'word length': (f) => sum(f.lengths) / f.lengths.length,
  longest: (f) => Math.max(...f.lengths), holes: (f) => f.holes, rarity: (f) => f.rarity, decoys: (f) => f.decoys, turns: (f) => f.turns,
};
const COLS = Object.keys(MEASURE);
const mean = (l, k) => (l.reduce((s, x) => s + MEASURE[k](x), 0) / l.length).toFixed(2);

console.log('mean per board, past dailies / generated');
console.log('day   n ' + COLS.map((k) => k.padStart(14)).join(''));
DAYS.forEach((d, i) => {
  const gen = win.WEND_WEEKDAYS[i].map((p) => features(p));
  console.log(d, String(PROFILE[i].length).padStart(4) + ' ' + COLS.map((k) => (mean(PROFILE[i], k) + ' / ' + mean(gen, k)).padStart(14)).join(''));
});
