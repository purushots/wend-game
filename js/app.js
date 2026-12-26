/* Wend: tracing words. Puzzle logic is in engine.js, the rest of the page in shell.js. */
(function () {
  'use strict';

  const E = window.WendEngine;
  const boardEl = document.getElementById('board');
  const wordsEl = document.getElementById('words');
  const SVG = 'http://www.w3.org/2000/svg';
  let near, cells, svg, n;
  let trace = [];   // squares in the word being traced
  let drag = null;  // { id, moved }
  let glow = -1;    // square a hint is pointing at

  const shell = window.Shell({
    id: 'wend',
    name: 'Wend',
    pack: window.WEND_WEEKDAYS,
    colors: ['#0f6b78', '#e08a1e', '#b8436d', '#5a7d2b'],
    size: (p) => p.words.length + ' words',
    // found: word index -> path. wrong: traces that weren't a hidden word, left on
    // the board as a reminder. shown: how many letters a hint has given per word.
    fresh: () => ({ found: {}, wrong: [], shown: {} }),
    build,
    draw,
    hint,
    share: () => state.puzzle.words.map((w) => '▪'.repeat(w.word.length)).join('\n'),
  });
  const { state } = shell;

  // ---------- Board ----------

  function build() {
    const p = state.puzzle;
    n = p.size;
    near = E.neighbours(p);
    trace = [];
    drag = null;
    glow = -1;
    boardEl.style.setProperty('--n', n);
    boardEl.innerHTML = '';
    svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + n + ' ' + n);
    svg.setAttribute('class', 'ribbons');
    svg.setAttribute('aria-hidden', 'true');
    boardEl.appendChild(svg);
    cells = [...p.letters].map((ch, i) => {
      const cell = document.createElement(ch === '.' ? 'div' : 'button');
      cell.className = ch === '.' ? 'cell wall' : 'cell';
      if (ch !== '.') {
        cell.type = 'button';
        cell.textContent = ch;
        cell.setAttribute('aria-label', ch + ', row ' + (Math.floor(i / n) + 1) + ', column ' + (i % n + 1));
        cell.addEventListener('click', (e) => { if (e.detail === 0) pressKey(i); }); // keyboard only; pointers are below
      }
      boardEl.appendChild(cell);
      return cell;
    });
    wordsEl.innerHTML = '';
    p.words.forEach((w) => {
      const row = document.createElement('div');
      row.className = 'word';
      for (let i = 0; i < w.word.length; i++) row.appendChild(document.createElement('span'));
      wordsEl.appendChild(row);
    });
  }

  function ribbon(path, cls) {
    const el = document.createElementNS(SVG, 'polyline');
    const points = path.map((i) => (i % n + 0.5) + ',' + (Math.floor(i / n) + 0.5));
    el.setAttribute('points', points.length === 1 ? points[0] + ' ' + points[0] : points.join(' '));
    el.setAttribute('class', cls);
    svg.appendChild(el);
  }

  function draw() {
    const { puzzle, play } = state;
    svg.innerHTML = '';
    play.wrong.forEach((path) => ribbon(path, 'wrong'));
    const taken = new Set();
    Object.entries(play.found).forEach(([k, path]) => { ribbon(path, 'found w' + k); path.forEach((i) => taken.add(i)); });
    if (trace.length) ribbon(trace, 'trace');
    cells.forEach((cell, i) => {
      cell.classList.toggle('taken', taken.has(i));
      cell.classList.toggle('tracing', trace.includes(i));
      cell.classList.toggle('glow', i === glow);
    });
    puzzle.words.forEach((w, k) => {
      const done = !!play.found[k];
      const row = wordsEl.children[k];
      row.className = 'word' + (done ? ' found w' + k : '');
      row.setAttribute('aria-label', w.word.length + ' letters' + (done ? ', ' + w.word.toLowerCase() : ''));
      [...row.children].forEach((slot, i) => { slot.textContent = done || i < (play.shown[k] || 0) ? w.word[i] : ''; });
    });
  }

  // ---------- Tracing ----------

  const foundAt = (i) => Object.keys(state.play.found).find((k) => state.play.found[k].includes(i));

  function begin(i) {
    trace = [i];
    glow = -1;
    window.Feel.play('mark');
    shell.message(E.spell(state.puzzle, trace));
    draw();
  }

  // Adds a touching letter, or steps back when the trace returns on itself.
  function extend(i) {
    const seen = trace.indexOf(i);
    if (seen === trace.length - 1) return;
    if (seen !== -1) trace = trace.slice(0, seen + 1);
    else if (near[trace[trace.length - 1]].includes(i) && foundAt(i) === undefined) {
      trace = trace.concat(i);
      window.Feel.play('mark');
    } else return;
    shell.message(E.spell(state.puzzle, trace));
    draw();
  }

  function submit() {
    const path = trace;
    trace = [];
    const { puzzle, play } = state;
    if (path.length < 3) { shell.message(''); draw(); return; }
    const word = E.spell(puzzle, path);
    const { result, index } = E.check(puzzle, play.found, path);
    // New traces rub out any wrong ones they cross.
    const wrong = play.wrong.filter((w) => !w.some((i) => path.includes(i)));
    if (result === 'found') {
      shell.message('');
      shell.commit({ ...play, found: { ...play.found, [index]: path }, wrong });
      window.Feel.play('place');
      if (Object.keys(state.play.found).length === puzzle.words.length) shell.win();
      return;
    }
    shell.commit({ ...play, wrong: wrong.concat([path]) });
    shell.message(result === 'strands' ? word + ' is right, but with different letters.' : word + ' isn’t one of the hidden words.', 'error');
    window.Feel.play('error');
  }

  function pressKey(i) {
    if (shell.busy()) return;
    if (trace.length) submit();
    else if (foundAt(i) === undefined) begin(i);
  }

  // The square under the pointer. While tracing, corners don't count, so a
  // slightly diagonal swipe doesn't catch the wrong letter.
  function cellAt(e, strict) {
    const b = boardEl.getBoundingClientRect();
    const x = (e.clientX - b.left) / b.width * n, y = (e.clientY - b.top) / b.height * n;
    const c = Math.floor(x), r = Math.floor(y);
    if (c < 0 || r < 0 || c >= n || r >= n || state.puzzle.letters[r * n + c] === '.') return -1;
    if (strict && Math.hypot(x - c - 0.5, y - r - 0.5) > 0.46) return -1;
    return r * n + c;
  }

  let tapping = false; // building a word one tap at a time
  boardEl.addEventListener('pointerdown', (e) => {
    if (shell.busy() || e.button || drag) return;
    const i = cellAt(e);
    if (i === -1) return;
    const k = foundAt(i);
    if (k !== undefined) { // tapping a found word takes it back
      const found = { ...state.play.found };
      delete found[k];
      trace = [];
      shell.message('');
      shell.commit({ ...state.play, found });
      window.Feel.play('erase');
      return;
    }
    drag = { id: e.pointerId, moved: false, again: false };
    boardEl.setPointerCapture(e.pointerId);
    const last = trace[trace.length - 1];
    if (tapping && trace.length && i === last) drag.again = true;
    else if (tapping && trace.length && (near[last].includes(i) || trace.includes(i))) extend(i);
    else begin(i);
  });
  boardEl.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    for (const m of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
      const i = cellAt(m, true);
      if (i !== -1 && i !== trace[trace.length - 1]) { drag.moved = true; extend(i); }
    }
  });
  boardEl.addEventListener('pointerup', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { moved, again } = drag;
    drag = null;
    if (moved || again) { tapping = false; submit(); return; }
    tapping = true;
    // A tapped word goes in as soon as it matches; otherwise tap its last letter again.
    if (E.check(state.puzzle, state.play.found, trace).result === 'found') { tapping = false; submit(); }
  });
  boardEl.addEventListener('pointercancel', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    trace = [];
    shell.message('');
    draw();
  });

  boardEl.addEventListener('keydown', (e) => {
    const i = cells.indexOf(document.activeElement);
    const to = i + { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -n, ArrowDown: n }[e.key];
    if (i === -1 || Number.isNaN(to)) return;
    e.preventDefault();
    if (!near[i].includes(to)) return;
    if (trace.length) { extend(to); cells[trace[trace.length - 1]].focus(); } else cells[to].focus();
  });

  // ---------- Hint ----------

  function hint() {
    const { puzzle, play } = state;
    trace = [];
    window.Feel.play('hint');
    if (play.wrong.length) {
      shell.commit({ ...play, wrong: [] });
      shell.message('Cleared the traces that weren’t hidden words.');
      return;
    }
    const paths = E.complete(puzzle, play.found);
    const k = puzzle.words.findIndex((_, i) => !play.found[i]);
    const shown = Math.min((play.shown[k] || 0) + 1, puzzle.words[k].word.length);
    glow = paths[k][shown - 1];
    shell.commit({ ...play, shown: { ...play.shown, [k]: shown } });
    shell.message((shown === 1 ? 'The ' + puzzle.words[k].word.length + '-letter word starts here.' : 'Letter ' + shown + ' of the ' + puzzle.words[k].word.length + '-letter word.'));
  }
  // Undo and Clear redraw the board, so drop any half-made trace first.
  ['undoBtn', 'clearBtn'].forEach((id) => document.getElementById(id).addEventListener('click', () => { trace = []; glow = -1; }, true));

  shell.begin();
  window.__wend = { state, playDay: shell.playDay }; // for automated tests
})();
