(function () {
  'use strict';

  const GRID_SIZE = 4;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const boardStage = document.getElementById('board-stage');
  const boardGrid = document.getElementById('board-grid');
  const pathOverlay = document.getElementById('path-overlay');
  const boardForm = document.getElementById('board-form');
  const solveBtn = document.getElementById('solve-btn');
  const generateBtn = document.getElementById('generate-btn');
  const clearBtn = document.getElementById('clear-btn');
  const minWordsInput = document.getElementById('min-words');
  const statusMessage = document.getElementById('status-message');
  const wordCountEl = document.getElementById('word-count');
  const totalScoreEl = document.getElementById('total-score');
  const attemptsCountEl = document.getElementById('attempts-count');
  const wordListEl = document.getElementById('word-list');
  const emptyStateEl = document.getElementById('empty-state');
  const activeWordIndicator = document.getElementById('active-word-indicator');

  const cells = [];
  const flatCells = [];

  let pinnedEntry = null;
  let previewEntry = null;
  let pinnedButton = null;

  function createGrid() {
    const fragment = document.createDocumentFragment();

    for (let r = 0; r < GRID_SIZE; r++) {
      cells[r] = [];
      for (let c = 0; c < GRID_SIZE; c++) {
        const index = r * GRID_SIZE + c;
        const cellId = `cell-${r}-${c}`;

        const cellEl = document.createElement('div');
        cellEl.className = 'tile-cell';

        const labelEl = document.createElement('label');
        labelEl.className = 'visually-hidden';
        labelEl.htmlFor = cellId;
        labelEl.textContent = `Row ${r + 1}, Column ${c + 1} letter`;

        const inputEl = document.createElement('input');
        inputEl.id = cellId;
        inputEl.name = cellId;
        inputEl.className = 'tile-input';
        inputEl.type = 'text';
        inputEl.maxLength = 1;
        inputEl.autocomplete = 'off';
        inputEl.setAttribute('autocorrect', 'off');
        inputEl.setAttribute('autocapitalize', 'characters');
        inputEl.spellcheck = false;

        const badgeEl = document.createElement('span');
        badgeEl.className = 'step-badge';
        badgeEl.setAttribute('aria-hidden', 'true');

        cellEl.append(labelEl, inputEl, badgeEl);
        fragment.appendChild(cellEl);

        const record = { cellEl, inputEl, badgeEl, row: r, col: c, index };
        cells[r][c] = record;
        flatCells.push(record);
        attachTileEvents(record);
      }
    }

    boardGrid.replaceChildren(fragment);
  }

  function focusCell(row, col) {
    const r = Math.max(0, Math.min(GRID_SIZE - 1, row));
    const c = Math.max(0, Math.min(GRID_SIZE - 1, col));
    const input = cells[r][c].inputEl;
    input.focus();
    input.select();
  }

  function attachTileEvents(cell) {
    const { inputEl, row, col, index } = cell;

    inputEl.addEventListener('focus', () => inputEl.select());

    inputEl.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'ArrowRight') { e.preventDefault(); focusCell(row, col + 1); return; }
      if (e.key === 'ArrowLeft')  { e.preventDefault(); focusCell(row, col - 1); return; }
      if (e.key === 'ArrowDown')  { e.preventDefault(); focusCell(row + 1, col); return; }
      if (e.key === 'ArrowUp')    { e.preventDefault(); focusCell(row - 1, col); return; }

      if (e.key === 'Backspace') {
        e.preventDefault();
        if (inputEl.value) {
          inputEl.value = '';
          onBoardEdited();
        } else if (index > 0) {
          flatCells[index - 1].inputEl.value = '';
          flatCells[index - 1].inputEl.focus();
          onBoardEdited();
        }
        return;
      }

      if (e.key.length === 1 && /^[a-zA-Z]$/.test(e.key)) {
        e.preventDefault();
        inputEl.value = e.key.toUpperCase();
        onBoardEdited();
        if (index + 1 < flatCells.length) {
          flatCells[index + 1].inputEl.focus();
        }
      }
    });

    inputEl.addEventListener('input', () => {
      const letters = inputEl.value.replace(/[^a-zA-Z]/g, '').toUpperCase();
      inputEl.value = letters ? letters.slice(-1) : '';
      onBoardEdited();
      if (inputEl.value && index + 1 < flatCells.length) {
        flatCells[index + 1].inputEl.focus();
      }
    });

    inputEl.addEventListener('paste', (e) => {
      const pasted = e.clipboardData?.getData('text') || '';
      const letters = pasted.replace(/[^a-zA-Z]/g, '').toUpperCase();
      if (!letters) return;
      e.preventDefault();

      const startIdx = letters.length >= 16 ? 0 : index;
      let lastIdx = startIdx;
      for (let i = 0; i < letters.length && startIdx + i < 16; i++) {
        flatCells[startIdx + i].inputEl.value = letters[i];
        lastIdx = startIdx + i;
      }
      onBoardEdited();
      flatCells[Math.min(15, lastIdx + 1)].inputEl.focus();
    });
  }

  function readGrid() {
    return cells.map((row) => row.map((cell) => cell.inputEl.value.trim().toUpperCase()));
  }

  function writeGrid(grid) {
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        cells[r][c].inputEl.value = (grid[r][c] || '').toUpperCase();
      }
    }
  }

  function onBoardEdited() {
    clearSelection();
    attemptsCountEl.textContent = '—';
  }

  function setStatus(text, isError = false) {
    statusMessage.textContent = text;
    statusMessage.classList.toggle('is-error', isError);
  }

  function setBusy(isBusy) {
    solveBtn.disabled = isBusy;
    generateBtn.disabled = isBusy;
  }

  function clearSelection() {
    if (pinnedButton) {
      pinnedButton.setAttribute('aria-pressed', 'false');
      pinnedButton = null;
    }
    pinnedEntry = null;
    previewEntry = null;
    highlightPath(null);
  }

  function highlightPath(entry) {
    for (let i = 0; i < flatCells.length; i++) {
      flatCells[i].cellEl.classList.remove('is-path', 'is-path-start');
      flatCells[i].badgeEl.textContent = '';
    }
    pathOverlay.replaceChildren();

    if (!entry || !entry.path || entry.path.length === 0) {
      activeWordIndicator.textContent = 'Hover or click a word to trace path';
      activeWordIndicator.classList.remove('is-active');
      return;
    }

    activeWordIndicator.textContent = `${entry.word} (${entry.score.toLocaleString()} pts)`;
    activeWordIndicator.classList.add('is-active');

    const stageW = boardStage.clientWidth || 380;
    const stageH = boardStage.clientHeight || 380;
    pathOverlay.setAttribute('viewBox', `0 0 ${stageW} ${stageH}`);

    const points = [];
    for (let step = 0; step < entry.path.length; step++) {
      const [row, col] = entry.path[step];
      const cell = cells[row][col];
      cell.cellEl.classList.add('is-path');
      if (step === 0) {
        cell.cellEl.classList.add('is-path-start');
      }
      cell.badgeEl.textContent = String(step + 1);

      points.push({
        x: cell.cellEl.offsetLeft + cell.cellEl.offsetWidth / 2,
        y: cell.cellEl.offsetTop + cell.cellEl.offsetHeight / 2,
      });
    }

    const polyline = document.createElementNS(SVG_NS, 'polyline');
    polyline.setAttribute('class', 'path-line');
    polyline.setAttribute('points', points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
    pathOverlay.appendChild(polyline);

    for (let i = 0; i < points.length; i++) {
      const circle = document.createElementNS(SVG_NS, 'circle');
      circle.setAttribute('cx', points[i].x.toFixed(1));
      circle.setAttribute('cy', points[i].y.toFixed(1));
      circle.setAttribute('r', i === 0 ? '9' : '5.5');
      circle.setAttribute('class', i === 0 ? 'path-node-start' : 'path-node');
      pathOverlay.appendChild(circle);
    }
  }

  function renderResults(data) {
    clearSelection();
    wordCountEl.textContent = data.word_count.toLocaleString();
    totalScoreEl.textContent = data.total_score.toLocaleString();

    if (data.word_count === 0) {
      wordListEl.replaceChildren();
      emptyStateEl.hidden = false;
      emptyStateEl.textContent = 'No valid 3+ letter words found on this board.';
      return;
    }

    emptyStateEl.hidden = true;
    const fragment = document.createDocumentFragment();

    for (let i = 0; i < data.words.length; i++) {
      const entry = data.words[i];
      const li = document.createElement('li');

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'word-item';
      btn.setAttribute('aria-pressed', 'false');

      const wordSpan = document.createElement('span');
      wordSpan.className = 'word-label';
      wordSpan.textContent = entry.word;

      const metaSpan = document.createElement('span');
      metaSpan.className = 'word-meta';

      const lenSpan = document.createElement('span');
      lenSpan.className = 'word-length';
      lenSpan.textContent = `${entry.word.length} letters`;

      const scoreSpan = document.createElement('span');
      scoreSpan.className = 'word-score';
      scoreSpan.textContent = `${entry.score.toLocaleString()} pts`;

      metaSpan.append(lenSpan, scoreSpan);
      btn.append(wordSpan, metaSpan);
      li.appendChild(btn);
      fragment.appendChild(li);

      btn.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'touch') return;
        previewEntry = entry;
        highlightPath(previewEntry);
      });

      btn.addEventListener('focus', () => {
        previewEntry = entry;
        highlightPath(previewEntry);
      });

      btn.addEventListener('click', () => {
        if (pinnedEntry && pinnedEntry.word === entry.word) {
          btn.setAttribute('aria-pressed', 'false');
          pinnedButton = null;
          pinnedEntry = null;
        } else {
          if (pinnedButton) pinnedButton.setAttribute('aria-pressed', 'false');
          btn.setAttribute('aria-pressed', 'true');
          pinnedButton = btn;
          pinnedEntry = entry;
        }
        highlightPath(pinnedEntry || previewEntry);
      });
    }

    wordListEl.replaceChildren(fragment);
  }

  async function solveBoard() {
    const grid = readGrid();
    let filled = 0;
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        if (grid[r][c]) filled += 1;
      }
    }

    if (filled < 3) {
      wordCountEl.textContent = '0';
      totalScoreEl.textContent = '0';
      wordListEl.replaceChildren();
      emptyStateEl.hidden = false;
      emptyStateEl.textContent = 'Enter at least 3 letters or click Generate New Board.';
      setStatus('Please enter at least 3 letters before solving.', true);
      return;
    }

    setBusy(true);
    setStatus('Solving board...');
    try {
      const response = await fetch('/solve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ grid }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to solve board.');

      attemptsCountEl.textContent = 'Manual';
      renderResults(data);
      setStatus(`Solved board: ${data.word_count.toLocaleString()} words found (${data.total_score.toLocaleString()} pts).`);
    } catch (err) {
      setStatus(err.message || 'Could not reach the Flask server.', true);
    } finally {
      setBusy(false);
    }
  }

  async function generateBoard() {
    const rawVal = minWordsInput.value.trim();
    const minWords = Number(rawVal);

    if (!rawVal || !Number.isInteger(minWords) || minWords < 1 || minWords > 500) {
      minWordsInput.setAttribute('aria-invalid', 'true');
      setStatus('Minimum required words must be a whole number between 1 and 500.', true);
      minWordsInput.focus();
      return;
    }

    minWordsInput.removeAttribute('aria-invalid');
    setBusy(true);
    setStatus(`Generating board with at least ${minWords} words...`);

    try {
      const response = await fetch('/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ min_words: minWords }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to generate board.');

      writeGrid(data.grid);
      renderResults(data);
      attemptsCountEl.textContent = String(data.attempts);

      const attemptWord = data.attempts === 1 ? 'attempt' : 'attempts';
      if (data.met_target) {
        setStatus(`Generated board in ${data.attempts} ${attemptWord}: ${data.word_count.toLocaleString()} words (${data.total_score.toLocaleString()} pts).`);
      } else {
        setStatus(
          `Reached ${data.attempts}-attempt limit; showing best board with ${data.word_count.toLocaleString()} words.`,
          true
        );
      }
    } catch (err) {
      setStatus(err.message || 'Could not reach the Flask server.', true);
    } finally {
      setBusy(false);
    }
  }

  function clearGrid() {
    for (let i = 0; i < flatCells.length; i++) {
      flatCells[i].inputEl.value = '';
    }
    clearSelection();
    wordCountEl.textContent = '0';
    totalScoreEl.textContent = '0';
    attemptsCountEl.textContent = '—';
    wordListEl.replaceChildren();
    emptyStateEl.hidden = false;
    emptyStateEl.textContent = 'No words yet. Generate a board or enter letters and click Solve Board.';
    setStatus('Grid cleared. Type letters or click Generate New Board.');
    focusCell(0, 0);
  }

  createGrid();
  boardForm.addEventListener('submit', (e) => { e.preventDefault(); solveBoard(); });
  generateBtn.addEventListener('click', generateBoard);
  clearBtn.addEventListener('click', clearGrid);
  minWordsInput.addEventListener('input', () => minWordsInput.removeAttribute('aria-invalid'));

  wordListEl.addEventListener('pointerleave', () => {
    previewEntry = null;
    highlightPath(pinnedEntry);
  });
  wordListEl.addEventListener('focusout', (e) => {
    if (!wordListEl.contains(e.relatedTarget)) {
      previewEntry = null;
      highlightPath(pinnedEntry);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (pinnedEntry || previewEntry)) clearSelection();
  });

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => {
      const active = previewEntry || pinnedEntry;
      if (active) highlightPath(active);
    }).observe(boardStage);
  }

  generateBoard();
})();
