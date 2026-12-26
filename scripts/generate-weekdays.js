/*
 * Build the weekday packs: js/weekdays.js, 100 boards for each day, Monday first.
 *
 *   node scripts/generate-weekdays.js
 *
 * scripts/weekday-profile.json describes past LinkedIn dailies as measurements
 * only (size, word lengths, blocked squares, how common the words are), never the boards.
 * Each day draws original boards shaped like that day's profiles, then keeps
 * the ones that play closest to them. Same seeds, same output.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { neighbours } = require('../js/engine.js');
const { features, WORDS } = require('./grade.js');
const PROFILE = require('./weekday-profile.json');

const PER_DAY = 100;
const POOL = 3000; // boards drawn per day
const SLICES = 10;
const OUT = path.join(__dirname, '..', 'js', 'weekdays.js');

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (list, rng) => list[Math.floor(rng() * list.length)];
function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const FLIPS = {
  half: (r, c, m) => [m - r, m - c],
  sides: (r, c, m) => [r, m - c],
  topDown: (r, c, m) => [m - r, c],
  diagonal: (r, c) => [c, r],
  anti: (r, c, m) => [m - c, m - r],
};

// Blocked squares, mirrored the way most LinkedIn boards are.
function placeHoles(p, rng) {
  const n = p.size;
  const flip = (x) => {
    if (!p.mirror) return x;
    const [r, c] = FLIPS[p.mirror](Math.floor(x / n), x % n, n - 1);
    return r * n + c;
  };
  const holes = new Set();
  for (let k = 0; holes.size < p.holes && k < 200; k++) {
    const x = Math.floor(rng() * n * n);
    if (new Set([...holes, x, flip(x)]).size <= p.holes) holes.add(x).add(flip(x));
  }
  return holes.size === p.holes ? holes : null;
}

// Cut the open squares into winding paths of the wanted lengths.
function cutPaths(n, holes, lengths, rng) {
  const near = neighbours({ size: n, letters: Array.from({ length: n * n }, (_, i) => (holes.has(i) ? '.' : 'A')).join('') });
  const used = new Set(holes);
  const free = (i) => near[i].filter((j) => !used.has(j));
  let budget = 3000;

  // Can each separate patch still be filled by some of the lengths left?
  function fits(left) {
    const seen = new Set(used);
    const sums = new Set([0]);
    for (const l of left) for (const s of [...sums]) sums.add(s + l);
    for (let i = 0; i < n * n; i++) {
      if (seen.has(i)) continue;
      const patch = new Set([i]);
      for (const x of patch) near[x].forEach((y) => { if (!seen.has(y)) patch.add(y); });
      patch.forEach((x) => seen.add(x));
      if (!sums.has(patch.size)) return false;
    }
    return true;
  }
  function go(left) {
    if (!left.length) return [];
    if (!fits(left)) return null;
    // Start in the tightest corner, since that square is likely to be an end.
    let start = -1;
    for (const i of shuffle([...near.keys()], rng)) if (!used.has(i) && (start < 0 || free(i).length < free(start).length)) start = i;
    for (const len of shuffle(left.slice(), rng)) {
      for (let k = 0; k < 6; k++) {
        if (--budget < 0) return null;
        const path = [start];
        used.add(start);
        while (path.length < len) {
          const next = free(path[path.length - 1]);
          if (!next.length) break;
          path.push(pick(next, rng));
          used.add(path[path.length - 1]);
        }
        if (path.length === len) {
          const rest = left.slice();
          rest.splice(rest.indexOf(len), 1);
          const tail = go(rest);
          if (tail) return [rng() < 0.5 ? path : path.reverse(), ...tail];
        }
        path.forEach((x) => used.delete(x));
      }
    }
    return null;
  }
  return go(lengths);
}

// Words by length and band, most common band first.
const byLength = {};
for (const kind of ['plain', 'endings']) {
  WORDS[kind].forEach((list, band) => list.split(' ').forEach((w) => {
    ((byLength[w.length] = byLength[w.length] || { plain: [[], [], [], [], []], endings: [[], [], [], [], []] })[kind][band]).push(w.toUpperCase());
  }));
}

function chooseWord(length, target, rng) {
  // About one LinkedIn word in twelve is a plural or has an -ed or -ing ending.
  const lists = byLength[length][rng() < 0.08 ? 'endings' : 'plain'];
  for (let tries = 0; tries < 30; tries++) {
    const band = Math.max(0, Math.min(4, Math.round(target + (rng() + rng() - 1) * 2.4)));
    if (lists[band].length) return pick(lists[band], rng);
  }
  return pick(byLength[length].plain.flat(), rng);
}

function drawPuzzle(p, rng) {
  const holes = placeHoles(p, rng);
  const paths = holes && cutPaths(p.size, holes, p.lengths, rng);
  if (!paths) return null;
  for (let tries = 0; tries < 6; tries++) {
    const letters = new Array(p.size * p.size).fill('.');
    const words = paths.map((path) => ({ word: chooseWord(path.length, Math.min(4, p.rarity), rng), path }));
    if (new Set(words.map((w) => w.word)).size !== words.length) continue;
    words.forEach((w) => w.path.forEach((x, i) => { letters[x] = w.word[i]; }));
    words.sort((a, b) => a.word.length - b.word.length);
    const puzzle = { size: p.size, letters: letters.join(''), words };
    const f = features(puzzle);
    if (f && !f.rival) return { puzzle, f }; // no other common words may fill the board
  }
  return null;
}

const KEYS = { rarity: 2, decoys: 1.5, turns: 1 };

// One slice of a day's pool. Slices have their own seeds, so they can run at once.
function drawSlice({ day, slice }) {
  const rng = mulberry32(0x3e71 + day * 7919 + slice * 104729);
  const profiles = PROFILE[day];
  const pool = [];
  for (let i = slice; i < POOL; i += SLICES) {
    let drawn = null;
    for (let tries = 0; !drawn && tries < 60; tries++) drawn = drawPuzzle(profiles[i % profiles.length], rng);
    if (drawn) pool.push(drawn);
  }
  return pool;
}

function chooseDay(day, pool) {
  const rng = mulberry32(0x77 + day);
  const everyone = PROFILE.flat();
  const sd = {};
  for (const k in KEYS) {
    const mean = everyone.reduce((s, p) => s + p[k], 0) / everyone.length;
    sd[k] = Math.sqrt(everyone.reduce((s, p) => s + (p[k] - mean) ** 2, 0) / everyone.length);
  }
  // Deal the day's profiles round and round; each takes its nearest unused board.
  const chosen = [];
  const used = new Set();
  const times = {}; // how often each word has come up this day
  const order = shuffle(PROFILE[day].slice(), rng);
  for (let i = 0; i < PER_DAY; i++) {
    const p = order[i % order.length];
    let best = -1, bestD = Infinity;
    pool.forEach((b, j) => {
      if (used.has(j) || b.f.size !== p.size || b.f.holes !== p.holes || b.f.lengths.join() !== p.lengths.join()) return;
      let d = b.puzzle.words.reduce((s, w) => s + (times[w.word] || 0), 0) * 3;
      for (const k in KEYS) d += KEYS[k] * ((b.f[k] - p[k]) / sd[k]) ** 2;
      if (d < bestD) { bestD = d; best = j; }
    });
    used.add(best);
    pool[best].puzzle.words.forEach((w) => { times[w.word] = (times[w.word] || 0) + 1; });
    chosen.push(pool[best].puzzle);
  }
  return shuffle(chosen, rng);
}

if (!isMainThread) {
  parentPort.postMessage(drawSlice(workerData));
} else {
  const jobs = [];
  for (let slice = 0; slice < SLICES; slice++) for (let day = 6; day >= 0; day--) jobs.push({ day, slice });
  const pools = Array.from({ length: 7 }, () => []);
  let left = jobs.length;
  const run = () => {
    const job = jobs.shift();
    if (!job) return;
    new Worker(__filename, { workerData: job })
      .on('error', (e) => { throw e; })
      .on('message', (pool) => {
        pools[job.day][job.slice] = pool;
        if (--left === 0) {
          const days = pools.map((p, day) => chooseDay(day, p.flat()));
          console.log('chose from ' + pools.map((p) => p.flat().length).join(', '));
          fs.writeFileSync(OUT, '/* Weekday boards, Monday first. Generated by scripts/generate-weekdays.js. Do not edit by hand. */\n' +
            'window.WEND_WEEKDAYS = [\n' + days.map((d) => '[\n' + d.map((p) => JSON.stringify(p)).join(',\n') + '\n]').join(',\n') + '\n];\n');
        }
        run();
      });
  };
  for (let i = 0; i < Math.max(1, os.cpus().length - 4); i++) run();
}
