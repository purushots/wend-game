'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const engine = require('../js/engine.js');

const win = {};
new Function('window', fs.readFileSync(path.join(__dirname, '..', 'js', 'weekdays.js'), 'utf8'))(win);
const PACK = win.WEND_WEEKDAYS;
const each = (check) => PACK.forEach((day, d) => day.forEach((p, i) => check(p, 'day ' + (d + 1) + ' board ' + (i + 1))));

test('weekdays: 100 different boards for each of the seven days', () => {
  assert.deepEqual(PACK.map((d) => d.length), new Array(7).fill(100));
  assert.equal(new Set(PACK.flat().map((p) => JSON.stringify(p))).size, 700);
});

test('weekdays: the words cover every letter once, along touching squares', () => each((p, label) => {
  const near = engine.neighbours(p);
  const used = p.words.flatMap((w) => w.path);
  assert.equal(new Set(used).size, used.length, label + ': no letter used twice');
  assert.equal(used.length, [...p.letters].filter((ch) => ch !== '.').length, label + ': no letter left over');
  p.words.forEach((w) => {
    assert.equal(engine.spell(p, w.path), w.word, label);
    w.path.slice(1).forEach((c, i) => assert.ok(near[w.path[i]].includes(c), label + ': ' + w.word));
  });
}));

test('weekdays: no other common words of the same lengths fill the board', () => {
  const { features } = require('../scripts/grade.js');
  each((p, label) => assert.equal(features(p).rival, false, label));
});
