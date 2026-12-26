/* Wend puzzle logic: trace hidden words through touching letters until every
 * letter is used once. Works in the browser (window.WendEngine) and in Node.
 *
 * A puzzle is { size, letters, words: [{ word, path }] }. `letters` runs left to
 * right, top to bottom, with '.' for a blocked square. Paths are lists of cells. */
(function () {
  'use strict';

  function neighbours(puzzle) {
    const n = puzzle.size;
    return [...puzzle.letters].map((ch, i) => {
      if (ch === '.') return [];
      const c = i % n;
      const list = [];
      if (i >= n) list.push(i - n);
      if (c < n - 1) list.push(i + 1);
      if (i < n * n - n) list.push(i + n);
      if (c > 0) list.push(i - 1);
      return list.filter((j) => puzzle.letters[j] !== '.');
    });
  }

  const spell = (puzzle, path) => path.map((i) => puzzle.letters[i]).join('');

  // Every way to trace `word` through squares not in `used`.
  function traces(puzzle, near, word, used) {
    const out = [];
    const path = [];
    const go = (i, k) => {
      if (used.has(i) || path.includes(i) || puzzle.letters[i] !== word[k]) return;
      path.push(i);
      if (k === word.length - 1) out.push(path.slice());
      else near[i].forEach((j) => go(j, k + 1));
      path.pop();
    };
    for (let i = 0; i < near.length; i++) go(i, 0);
    return out;
  }

  // Places the words still missing so that every letter is used, given the paths
  // already found ({ word index: path }). Returns all paths by index, or null.
  function complete(puzzle, found) {
    const near = neighbours(puzzle);
    const used = new Set(Object.values(found).flat());
    const left = puzzle.words.map((_, i) => i).filter((i) => !found[i])
      .sort((a, b) => puzzle.words[b].word.length - puzzle.words[a].word.length);
    const paths = { ...found };
    const go = (k) => {
      if (k === left.length) return true;
      const { word, path } = puzzle.words[left[k]];
      const same = path.join();
      const options = traces(puzzle, near, word, used).sort((a, b) => (b.join() === same) - (a.join() === same));
      for (const option of options) {
        option.forEach((i) => used.add(i));
        paths[left[k]] = option;
        if (go(k + 1)) return true;
        option.forEach((i) => used.delete(i));
        delete paths[left[k]];
      }
      return false;
    };
    return go(0) ? paths : null;
  }

  // Judges a finished trace: 'found' with the word's index, 'strands' when the
  // word is right but these letters leave the rest unsolvable, or 'no'.
  function check(puzzle, found, path) {
    const text = spell(puzzle, path);
    const index = puzzle.words.findIndex((w, i) => w.word === text && !found[i]);
    if (index === -1) return { result: 'no' };
    return { result: complete(puzzle, { ...found, [index]: path }) ? 'found' : 'strands', index };
  }

  const api = { neighbours, spell, traces, complete, check };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.WendEngine = api;
})();
