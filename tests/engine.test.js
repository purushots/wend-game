'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../js/engine.js');

// C A T      CAT runs along the top or down the side.
// A . O
// T E D
const P = {
  size: 3,
  letters: 'CATA.OTED',
  words: [{ word: 'CAT', path: [0, 1, 2] }, { word: 'DOE', path: [] }, { word: 'AT', path: [3, 6] }],
};

test('traces stay on touching open squares', () => {
  assert.deepEqual(E.neighbours(P)[1].sort(), [0, 2]);
  assert.deepEqual(E.neighbours(P)[4], []);
});

test('finds each way to trace a word', () => {
  const near = E.neighbours(P);
  assert.deepEqual(E.traces(P, near, 'CAT', new Set()), [[0, 1, 2], [0, 3, 6]]);
});

const Q = { size: 3, letters: 'CATA.SBED', words: [{ word: 'CAT', path: [0, 1, 2] }, { word: 'SDEBA', path: [5, 8, 7, 6, 3] }] };

test('a found word is accepted', () => assert.deepEqual(E.check(Q, {}, [0, 1, 2]), { result: 'found', index: 0 }));
test('a word that is not hidden is refused', () => assert.equal(E.check(Q, {}, [6, 7, 8]).result, 'no'));
test('the right word on letters another word needs is told apart', () => {
  const r = { size: 3, letters: 'CATA.STED', words: [{ word: 'CAT', path: [0, 1, 2] }, { word: 'SDETA', path: [5, 8, 7, 6, 3] }] };
  assert.equal(E.check(r, {}, [0, 3, 6]).result, 'strands');
  assert.equal(E.check(r, {}, [0, 1, 2]).result, 'found');
});
test('completing the board keeps the words already found', () => {
  assert.deepEqual(E.complete(Q, { 0: [0, 1, 2] }), { 0: [0, 1, 2], 1: [5, 8, 7, 6, 3] });
});
