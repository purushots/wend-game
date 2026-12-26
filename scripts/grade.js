/* Measures how a Wend board plays, for matching boards to past dailies. */
'use strict';

const { neighbours, complete } = require('../js/engine.js');
const WORDS = require('./words.json');

// Bands run from the most common words to the least.
const band = new Map();
for (const group of [WORDS.plain, WORDS.endings]) group.forEach((list, b) => list.split(' ').forEach((w) => band.set(w.toUpperCase(), b)));

const trie = {};
for (const w of band.keys()) {
  let node = trie;
  for (const ch of w) node = node[ch] = node[ch] || {};
  node.end = true;
}

// Every common word that can be traced on the board, with the squares it uses.
function allTraces(puzzle, lengths) {
  const near = neighbours(puzzle);
  const out = new Map();
  const path = [];
  const go = (i, node) => {
    const next = node[puzzle.letters[i]];
    if (!next || path.includes(i)) return;
    path.push(i);
    if (next.end && lengths.has(path.length)) {
      const key = path.slice().sort((a, b) => a - b).join();
      const word = path.map((k) => puzzle.letters[k]).join('');
      if (!out.has(word)) out.set(word, new Map());
      if (!out.get(word).has(key)) out.get(word).set(key, path.slice());
    }
    near[i].forEach((j) => go(j, next));
    path.pop();
  };
  near.forEach((_, i) => { if (puzzle.letters[i] !== '.') go(i, trie); });
  return out;
}

// Can other common words of the same lengths also fill the board?
function hasRival(puzzle, found) {
  const cells = [...puzzle.letters].map((ch, i) => i).filter((i) => puzzle.letters[i] !== '.');
  const at = new Map(cells.map((c) => [c, []]));
  const answer = new Set(puzzle.words.map((w) => w.word));
  for (const [word, paths] of found) for (const path of paths.values()) path.forEach((c) => at.get(c).push({ word, path }));
  const left = {};
  puzzle.words.forEach((w) => { left[w.word.length] = (left[w.word.length] || 0) + 1; });
  const used = new Set();
  const go = (odd) => {
    let best = null;
    for (const c of cells) {
      if (used.has(c)) continue;
      const options = at.get(c).filter((t) => left[t.path.length] && !t.path.some((x) => used.has(x)));
      if (!best || options.length < best.length) best = options;
      if (!best.length) return false;
    }
    if (!best) return odd;
    for (const t of best) {
      t.path.forEach((x) => used.add(x));
      left[t.path.length]--;
      const hit = go(odd || !answer.has(t.word));
      t.path.forEach((x) => used.delete(x));
      left[t.path.length]++;
      if (hit) return true;
    }
    return false;
  };
  return go(false);
}

function features(puzzle) {
  const lengths = puzzle.words.map((w) => w.word.length);
  const found = allTraces(puzzle, new Set(lengths));
  const answer = new Set(puzzle.words.map((w) => w.word));
  const paths = complete(puzzle, {});
  if (!paths) return null;
  let turns = 0, bends = 0;
  Object.values(paths).forEach((p) => {
    for (let i = 2; i < p.length; i++) { bends++; if (p[i] - p[i - 1] !== p[i - 1] - p[i - 2]) turns++; }
  });
  return {
    size: puzzle.size,
    lengths: lengths.slice().sort((a, b) => a - b),
    holes: [...puzzle.letters].filter((ch) => ch === '.').length,
    rarity: +(puzzle.words.reduce((s, w) => s + (band.has(w.word) ? band.get(w.word) : 5), 0) / puzzle.words.length).toFixed(2),
    decoys: [...found.keys()].filter((w) => !answer.has(w)).length,
    turns: +(turns / bends).toFixed(3),
    rival: hasRival(puzzle, found),
  };
}

module.exports = { features, WORDS };
