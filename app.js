"use strict";

const HAMSTERS = [
  { name: "Sleepy", src: "assets/hammy-snooze.jpg", crop: "50% 57%" },
  { name: "Cozy", src: "assets/hammy-cozy.jpg", crop: "50% 40%" },
  { name: "Cloud", src: "assets/hammy-cloud.jpg", crop: "50% 55%" },
  { name: "Doodle", src: "assets/hammy-doodle.png", crop: "50% 48%" },
  { name: "Pocket", src: "assets/hammy-handful.png", crop: "50% 52%" }
];
const BOARD_SIZES = [6, 8, 10];
const SAVE_KEY = "hammidoku-game-v1";
const DIFFICULTIES = [
  { name: "Easy", style: "easy" },
  { name: "Medium", style: "medium" },
  { name: "Hard", style: "hard" }
];
const SIX_COLORS = ["#dfbb49", "#83be7d", "#c87598", "#8b72c4", "#91abc9", "#e69d65"];

function readSolvedCount() {
  try {
    const solved = Number(localStorage.getItem("hammidoku-solved") || 0);
    return Number.isFinite(solved) && solved >= 0 ? solved : 0;
  } catch {
    return 0;
  }
}

const state = {
  level: 1,
  size: 6,
  hamster: HAMSTERS[0],
  difficulty: DIFFICULTIES[0],
  solution: [],
  regions: [],
  placements: [],
  xMarks: [],
  startCells: [],
  selectedCell: null,
  history: [],
  conflicts: new Set(),
  solved: readSolvedCount(),
  startedAt: Date.now(),
  isSolved: false
};

const boardEl = document.getElementById("gameBoard");
const legendEl = document.getElementById("regionLegend");
const progressEl = document.getElementById("tokenProgress");
const statusEl = document.getElementById("statusMessage");
const timerEl = document.getElementById("timer");
const autosaveStatusEl = document.getElementById("autosaveStatus");
let pendingCellClick = null;
let lastAutosaveSecond = 0;

function shuffled(items) {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function range(size) {
  return Array.from({ length: size }, (_, index) => index);
}

function orthogonalNeighbors(row, column, size) {
  return [
    { row: row - 1, column },
    { row: row + 1, column },
    { row, column: column - 1 },
    { row, column: column + 1 }
  ].filter((cell) => cell.row >= 0 && cell.row < size && cell.column >= 0 && cell.column < size);
}

function makeRandomSolution(size) {
  const current = Array(size).fill(-1);
  const usedColumns = new Set();

  function visit(row) {
    if (row === size) return true;
    for (const column of shuffled(range(size))) {
      if (usedColumns.has(column)) continue;
      if (row > 0 && Math.abs(column - current[row - 1]) <= 1) continue;
      current[row] = column;
      usedColumns.add(column);
      if (visit(row + 1)) return true;
      usedColumns.delete(column);
      current[row] = -1;
    }
    return false;
  }

  return visit(0) ? current.slice() : null;
}

function growConnectedRegions(size, solution) {
  const regions = Array.from({ length: size }, () => Array(size).fill(-1));
  const sizes = Array(size).fill(1);
  solution.forEach((column, row) => { regions[row][column] = row; });
  let remaining = size * size - size;

  // Give every seed one neighboring square before the dens start expanding.
  // The backtracking match prevents any den from being left as a one-cell color.
  const extraOptions = solution.map((column, row) =>
    shuffled(orthogonalNeighbors(row, column, size).filter((cell) => regions[cell.row][cell.column] === -1))
  );
  const seedOrder = shuffled(range(size)).sort((a, b) => extraOptions[a].length - extraOptions[b].length);
  function giveEveryDenASecondCell(index) {
    if (index === size) return true;
    const region = seedOrder[index];
    for (const cell of extraOptions[region]) {
      if (regions[cell.row][cell.column] !== -1) continue;
      regions[cell.row][cell.column] = region;
      sizes[region] += 1;
      if (giveEveryDenASecondCell(index + 1)) return true;
      regions[cell.row][cell.column] = -1;
      sizes[region] -= 1;
    }
    return false;
  }
  if (!giveEveryDenASecondCell(0)) throw new Error("Could not give every den a second square.");
  remaining -= size;

  while (remaining > 0) {
    const frontier = [];
    for (let row = 0; row < size; row += 1) {
      for (let column = 0; column < size; column += 1) {
        if (regions[row][column] !== -1) continue;
        const neighbors = [];
        if (row > 0 && regions[row - 1][column] >= 0) neighbors.push(regions[row - 1][column]);
        if (row < size - 1 && regions[row + 1][column] >= 0) neighbors.push(regions[row + 1][column]);
        if (column > 0 && regions[row][column - 1] >= 0) neighbors.push(regions[row][column - 1]);
        if (column < size - 1 && regions[row][column + 1] >= 0) neighbors.push(regions[row][column + 1]);
        if (neighbors.length) frontier.push({ row, column, neighbors: Array.from(new Set(neighbors)) });
      }
    }

    const cell = frontier[Math.floor(Math.random() * frontier.length)];
    const smallest = Math.min(...cell.neighbors.map((region) => sizes[region]));
    const choices = cell.neighbors.filter((region) => sizes[region] === smallest);
    const region = choices[Math.floor(Math.random() * choices.length)];
    regions[cell.row][cell.column] = region;
    sizes[region] += 1;
    remaining -= 1;
  }
  return regions;
}

function rowCombinations(size, count) {
  const result = [];
  function visit(next, chosen) {
    if (chosen.length === count) {
      result.push(chosen.slice());
      return;
    }
    for (let row = next; row < size; row += 1) {
      chosen.push(row);
      visit(row + 1, chosen);
      chosen.pop();
    }
  }
  visit(0, []);
  return shuffled(result);
}

function countValidPlacements(size, regions, solution, startRows, nodeLimit) {
  const fixed = Array(size).fill(-1);
  startRows.forEach((row) => { fixed[row] = solution[row]; });
  const usedColumns = Array(size).fill(false);
  const usedRegions = Array(size).fill(false);
  let solutions = 0;
  let nodes = 0;

  function visit(row, previousColumn) {
    if (solutions > 1 || nodes > nodeLimit) return;
    nodes += 1;
    if (row === size) {
      solutions += 1;
      return;
    }

    const options = fixed[row] >= 0 ? [fixed[row]] : shuffled(range(size));
    for (const column of options) {
      if (usedColumns[column]) continue;
      if (row > 0 && Math.abs(column - previousColumn) <= 1) continue;
      const region = regions[row][column];
      if (usedRegions[region]) continue;

      usedColumns[column] = true;
      usedRegions[region] = true;
      visit(row + 1, column);
      usedColumns[column] = false;
      usedRegions[region] = false;
      if (solutions > 1 || nodes > nodeLimit) return;
    }
  }

  visit(0, -1);
  return nodes > nodeLimit ? 2 : solutions;
}

function makeUniqueLayout(size, difficultyName) {
  const startsByDifficulty = { Easy: 3, Medium: 2, Hard: 1 };
  const preferredStarts = startsByDifficulty[difficultyName] || 2;
  const nodeLimit = size === 6 ? 6000 : size === 8 ? 18000 : 45000;
  let bestLayout = null;

  for (let attempt = 0; attempt < 100; attempt += 1) {
    const solution = makeRandomSolution(size);
    const regions = growConnectedRegions(size, solution);
    for (let startCount = preferredStarts; startCount <= 3; startCount += 1) {
      const combinations = rowCombinations(size, startCount);
      const comboLimit = size === 6 ? combinations.length : size === 8 ? 16 : 24;
      for (const rows of combinations.slice(0, comboLimit)) {
        if (countValidPlacements(size, regions, solution, rows, nodeLimit) === 1) {
          const startCells = rows.map((row) => ({ row, column: solution[row] }));
          const layout = { solution, regions, startCells };
          if (startCount === preferredStarts) return layout;
          if (!bestLayout || startCells.length < bestLayout.startCells.length) bestLayout = layout;
          break;
        }
      }
      if (bestLayout && bestLayout.startCells.length === startCount) break;
    }
    if (bestLayout && bestLayout.startCells.length === preferredStarts) return bestLayout;
  }

  if (bestLayout) return bestLayout;

  const solution = makeRandomSolution(size);
  const regions = growConnectedRegions(size, solution);
  const rows = range(size).slice(0, 3);
  return { solution, regions, startCells: rows.map((row) => ({ row, column: solution[row] })) };
}

function cellKey(row, column) {
  return row + "," + column;
}

function regionColor(region) {
  if (state.size === 6) return SIX_COLORS[region];
  const hue = Math.round((36 + region * 360 / state.size) % 360);
  return "hsl(" + hue + ", 59%, 77%)";
}

function regionName(region) {
  return String.fromCharCode(65 + region);
}

function cellAriaLabel(row, column) {
  const region = state.regions[row][column];
  const content = state.placements[row][column]
    ? hamsterName() + " hamster"
    : state.xMarks[row][column] ? "crossed off" : "empty";
  const isStart = state.startCells.some((cell) => cell.row === row && cell.column === column) && !state.placements[row][column];
  return "Row " + (row + 1) + ", column " + (column + 1) + ", den " + regionName(region) + ", " + content + (isStart ? ", start here" : "") + ". Click once to mark X, double-click to place a hamster. Press X to mark or Enter to place.";
}

function hamsterName() {
  return state.hamster.name;
}

function updatePuzzleHeader() {
  document.getElementById("levelNumber").textContent = state.level;
  document.getElementById("totalCount").textContent = state.size;
  document.getElementById("boardSizeBadge").textContent = state.size + "×" + state.size;
  document.getElementById("placedCount").textContent = getPlacedCells().length;
  const badge = document.getElementById("difficultyBadge");
  badge.className = "difficulty-badge " + state.difficulty.style;
  badge.innerHTML = '<span class="difficulty-dot"></span>' + state.difficulty.name;
  document.getElementById("currentHamster").src = state.hamster.src;
  document.getElementById("currentHamster").alt = state.hamster.name + " hamster for this level";
  document.getElementById("currentHamster").style.objectPosition = state.hamster.crop;
  document.getElementById("hamsterName").textContent = state.hamster.name;
  document.getElementById("solvedCount").textContent = state.solved;
  document.getElementById("checkBtn").innerHTML = state.isSolved
    ? 'Next hamster <span aria-hidden="true">♡</span>'
    : 'Check my puzzle <span aria-hidden="true">♡</span>';
}

function createPuzzle() {
  if (pendingCellClick) clearTimeout(pendingCellClick);
  pendingCellClick = null;
  state.size = BOARD_SIZES[Math.floor(Math.random() * BOARD_SIZES.length)];
  state.hamster = HAMSTERS[(state.level - 1) % HAMSTERS.length];
  state.difficulty = DIFFICULTIES[Math.floor(Math.random() * DIFFICULTIES.length)];
  const layout = makeUniqueLayout(state.size, state.difficulty.name);
  state.solution = layout.solution;
  state.regions = layout.regions;
  state.startCells = layout.startCells;
  state.placements = Array.from({ length: state.size }, () => Array(state.size).fill(false));
  state.xMarks = Array.from({ length: state.size }, () => Array(state.size).fill(false));
  state.selectedCell = null;
  state.history = [];
  state.conflicts = new Set();
  state.isSolved = false;
  state.startedAt = Date.now();
  timerEl.textContent = "00:00";
  updatePuzzleHeader();
  setStatus("Place " + hamsterName() + " in any lavender start box, then fill the " + state.size + " rows!");
  render();
}

function isBooleanGrid(grid, size) {
  return Array.isArray(grid) && grid.length === size && grid.every((row) =>
    Array.isArray(row) && row.length === size && row.every((value) => typeof value === "boolean")
  );
}

function isIntegerGrid(grid, size) {
  return Array.isArray(grid) && grid.length === size && grid.every((row) =>
    Array.isArray(row) && row.length === size && row.every((value) => Number.isInteger(value) && value >= 0 && value < size)
  );
}

function restoreGame() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
  } catch {
    return false;
  }
  if (!saved || saved.version !== 1 || !BOARD_SIZES.includes(saved.size) || !Number.isSafeInteger(saved.level) || saved.level < 1) return false;

  const size = saved.size;
  const difficulty = DIFFICULTIES.find((item) => item.name === saved.difficulty);
  const regionIds = Array.isArray(saved.regions) && saved.regions.every(Array.isArray)
    ? new Set(saved.regions.flat()) : new Set();
  const validSolution = Array.isArray(saved.solution) && saved.solution.length === size
    && saved.solution.every((column) => Number.isInteger(column) && column >= 0 && column < size)
    && new Set(saved.solution).size === size;
  const validStarts = Array.isArray(saved.startCells) && saved.startCells.length >= 1 && saved.startCells.length <= 3
    && saved.startCells.every((cell) => cell && Number.isInteger(cell.row) && cell.row >= 0 && cell.row < size
      && Number.isInteger(cell.column) && cell.column >= 0 && cell.column < size);
  if (!difficulty || !validSolution || !validStarts || regionIds.size !== size
    || !isIntegerGrid(saved.regions, size) || !isBooleanGrid(saved.placements, size) || !isBooleanGrid(saved.xMarks, size)) return false;

  state.level = saved.level;
  state.size = size;
  state.hamster = HAMSTERS[(state.level - 1) % HAMSTERS.length];
  state.difficulty = difficulty;
  state.solution = saved.solution.slice();
  state.regions = saved.regions.map((row) => row.slice());
  state.placements = saved.placements.map((row) => row.slice());
  state.xMarks = saved.xMarks.map((row) => row.slice());
  state.startCells = saved.startCells.map((cell) => ({ row: cell.row, column: cell.column }));
  state.selectedCell = Array.isArray(saved.selectedCell) && saved.selectedCell.length === 2
    && Number.isInteger(saved.selectedCell[0]) && saved.selectedCell[0] >= 0 && saved.selectedCell[0] < size
    && Number.isInteger(saved.selectedCell[1]) && saved.selectedCell[1] >= 0 && saved.selectedCell[1] < size
    ? saved.selectedCell.slice() : null;
  state.history = (Array.isArray(saved.history) ? saved.history : []).slice(-100).map((snapshot) =>
    Array.isArray(snapshot) ? snapshot.filter((cell) => cell && Number.isInteger(cell.row) && cell.row >= 0 && cell.row < size
      && Number.isInteger(cell.column) && cell.column >= 0 && cell.column < size
      && typeof cell.placement === "boolean" && typeof cell.mark === "boolean") : []
  ).filter((snapshot) => snapshot.length > 0);
  state.conflicts = findConflicts();
  state.isSolved = saved.isSolved === true;
  state.solved = Math.max(state.solved, Number.isSafeInteger(saved.solved) ? saved.solved : 0);
  const elapsed = Number.isFinite(saved.elapsedSeconds) ? Math.max(0, Math.min(saved.elapsedSeconds, 604800)) : 0;
  state.startedAt = Date.now() - elapsed * 1000;

  updatePuzzleHeader();
  tickTimer();
  setStatus(state.isSolved
    ? "Welcome back! This level is complete. Choose Next hamster when you’re ready."
    : "Welcome back! Your puzzle was saved on this device.");
  render();
  return true;
}

function saveGame() {
  if (!state.regions.length || !state.solution.length) return;
  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - state.startedAt) / 1000));
  lastAutosaveSecond = elapsedSeconds;
  const save = {
    version: 1,
    level: state.level,
    size: state.size,
    difficulty: state.difficulty.name,
    solution: state.solution,
    regions: state.regions,
    placements: state.placements,
    xMarks: state.xMarks,
    startCells: state.startCells,
    selectedCell: state.selectedCell,
    history: state.history.slice(-100),
    solved: state.solved,
    elapsedSeconds,
    isSolved: state.isSolved
  };
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    localStorage.setItem("hammidoku-solved", String(state.solved));
    autosaveStatusEl.textContent = "Saved on this device";
    autosaveStatusEl.title = "Your current puzzle is saved in this browser.";
  } catch {
    autosaveStatusEl.textContent = "Auto-save unavailable";
    autosaveStatusEl.title = "This browser did not allow local saving.";
  }
}

function setStatus(message) {
  statusEl.textContent = message;
}

function getPlacedCells() {
  const cells = [];
  for (let row = 0; row < state.size; row += 1) {
    for (let column = 0; column < state.size; column += 1) {
      if (state.placements[row][column]) cells.push({ row, column, region: state.regions[row][column] });
    }
  }
  return cells;
}

function findConflicts() {
  const cells = getPlacedCells();
  const conflicts = new Set();
  for (let first = 0; first < cells.length; first += 1) {
    for (let second = first + 1; second < cells.length; second += 1) {
      const a = cells[first];
      const b = cells[second];
      const sameLine = a.row === b.row || a.column === b.column;
      const sameDen = a.region === b.region;
      const touching = Math.abs(a.row - b.row) <= 1 && Math.abs(a.column - b.column) <= 1;
      if (sameLine || sameDen || touching) {
        conflicts.add(cellKey(a.row, a.column));
        conflicts.add(cellKey(b.row, b.column));
      }
    }
  }
  return conflicts;
}

function captureCells(cells) {
  const unique = new Map();
  cells.forEach(({ row, column }) => {
    unique.set(cellKey(row, column), {
      row,
      column,
      placement: state.placements[row][column],
      mark: state.xMarks[row][column]
    });
  });
  return Array.from(unique.values());
}

function saveHistory(snapshot) {
  if (snapshot.length) state.history.push(snapshot);
}

function render() {
  renderBoard();
  renderTokenProgress();
  renderLegend();
  renderControls();
  document.getElementById("placedCount").textContent = getPlacedCells().length;
  document.getElementById("solvedCount").textContent = state.solved;
  saveGame();
}

function renderBoard(focusRow, focusColumn) {
  boardEl.innerHTML = "";
  boardEl.style.gridTemplateColumns = "repeat(" + state.size + ", minmax(0, 1fr))";
  boardEl.setAttribute("aria-label", state.size + " by " + state.size + " hamster puzzle");
  const selected = state.selectedCell;
  const startKeys = new Set(state.startCells.map((cell) => cellKey(cell.row, cell.column)));

  for (let row = 0; row < state.size; row += 1) {
    for (let column = 0; column < state.size; column += 1) {
      const region = state.regions[row][column];
      const button = document.createElement("button");
      button.type = "button";
      button.className = "cell";
      button.setAttribute("role", "gridcell");
      button.dataset.row = row;
      button.dataset.column = column;
      button.style.backgroundColor = regionColor(region);
      const isStart = startKeys.has(cellKey(row, column)) && !state.placements[row][column];
      button.setAttribute("aria-label", cellAriaLabel(row, column));
      button.tabIndex = selected && selected[0] === row && selected[1] === column ? 0 : isStart ? 0 : -1;

      if (isStart) button.classList.add("start-here");
      if (selected && (selected[0] === row || selected[1] === column)) button.classList.add("peer");
      if (selected && selected[0] === row && selected[1] === column) button.classList.add("selected");
      if (state.conflicts.has(cellKey(row, column))) button.classList.add("conflict");

      if (state.placements[row][column]) {
        const image = document.createElement("img");
        image.className = "cell-photo";
        image.src = state.hamster.src;
        image.alt = state.hamster.name + " hamster";
        image.style.objectPosition = state.hamster.crop;
        button.appendChild(image);
      } else if (state.xMarks[row][column]) {
        const mark = document.createElement("span");
        mark.className = "cell-x";
        mark.setAttribute("aria-hidden", "true");
        mark.textContent = "×";
        button.appendChild(mark);
      }

      button.addEventListener("click", () => handleCellClick(row, column));
      button.addEventListener("dblclick", (event) => handleCellDoubleClick(event, row, column));
      button.addEventListener("keydown", (event) => moveFocus(event, row, column));
      boardEl.appendChild(button);
    }
  }

  if (Number.isInteger(focusRow) && Number.isInteger(focusColumn)) {
    const target = boardEl.querySelector('[data-row="' + focusRow + '"][data-column="' + focusColumn + '"]');
    if (target) target.focus();
  }
}

function renderTokenProgress() {
  progressEl.innerHTML = "";
  const count = getPlacedCells().length;
  progressEl.setAttribute("aria-label", state.size + " hamsters to place");
  for (let index = 0; index < state.size; index += 1) {
    const slot = document.createElement("span");
    slot.className = "token-slot" + (index < count ? " filled" : "");
    if (index < count) {
      const image = document.createElement("img");
      image.src = state.hamster.src;
      image.alt = "";
      image.style.objectPosition = state.hamster.crop;
      slot.appendChild(image);
    } else {
      slot.textContent = "🐹";
      slot.setAttribute("aria-hidden", "true");
    }
    progressEl.appendChild(slot);
  }
}

function renderLegend() {
  legendEl.innerHTML = "";
  const placed = getPlacedCells();
  for (let region = 0; region < state.size; region += 1) {
    const chip = document.createElement("span");
    const complete = placed.filter((cell) => cell.region === region).length === 1;
    chip.className = "region-chip" + (complete ? " complete" : "");
    chip.style.backgroundColor = regionColor(region);
    chip.setAttribute("aria-label", "Den " + regionName(region) + (complete ? ", complete" : ""));
    chip.innerHTML = '<span>✿</span><span>Den ' + regionName(region) + '</span>' + (complete ? '<span class="region-check" aria-hidden="true">✓</span>' : "");
    legendEl.appendChild(chip);
  }
}

function renderControls() {
  document.getElementById("undoBtn").disabled = state.history.length === 0 || state.isSolved;
  document.getElementById("hintBtn").disabled = state.isSolved;
}

function handleCellClick(row, column) {
  if (pendingCellClick) clearTimeout(pendingCellClick);
  pendingCellClick = setTimeout(() => {
    pendingCellClick = null;
    markX(row, column);
  }, 260);
}

function handleCellDoubleClick(event, row, column) {
  event.preventDefault();
  if (pendingCellClick) clearTimeout(pendingCellClick);
  pendingCellClick = null;
  placeHamster(row, column);
}

function markX(row, column) {
  state.selectedCell = [row, column];
  if (state.isSolved) return;

  if (state.placements[row][column]) {
    setStatus("That square has a hamster. Double-click it to pick the hamster up.");
    updateSelectionClasses(row, column);
    return;
  }

  const snapshot = captureCells([{ row, column }]);
  state.xMarks[row][column] = !state.xMarks[row][column];
  setStatus(state.xMarks[row][column] ? "Spot crossed off. Good thinking!" : "Your X mark is removed.");
  saveHistory(snapshot);

  const button = boardEl.querySelector('[data-row="' + row + '"][data-column="' + column + '"]');
  if (button) {
    button.replaceChildren();
    if (state.xMarks[row][column]) {
      const mark = document.createElement("span");
      mark.className = "cell-x";
      mark.setAttribute("aria-hidden", "true");
      mark.textContent = "×";
      button.appendChild(mark);
    }
    button.setAttribute("aria-label", cellAriaLabel(row, column));
  }
  updateSelectionClasses(row, column);
  renderControls();
  saveGame();
}

function updateSelectionClasses(row, column) {
  boardEl.querySelectorAll(".cell").forEach((button) => {
    const cellRow = Number(button.dataset.row);
    const cellColumn = Number(button.dataset.column);
    button.classList.toggle("peer", cellRow === row || cellColumn === column);
    button.classList.toggle("selected", cellRow === row && cellColumn === column);
  });
}

function placeHamster(row, column) {
  state.selectedCell = [row, column];
  if (state.isSolved) return;

  const snapshot = captureCells([{ row, column }]);
  let placedHamster = false;
  if (state.placements[row][column]) {
    state.placements[row][column] = false;
    setStatus("Hamster picked up. Double-click a new spot to place it!");
  } else {
    state.placements[row][column] = true;
    state.xMarks[row][column] = false;
    placedHamster = true;
    setStatus("Hamster placed. Check the pink outlines for rule clashes.");
  }

  saveHistory(snapshot);
  state.conflicts = findConflicts();
  if (state.conflicts.size) setStatus("Some hamsters share a row, column, den, or touch. Pink outlines show the spots.");
  else if (placedHamster && getPlacedCells().filter((cell) => cell.region === state.regions[row][column]).length === 1) {
    setStatus("Den " + regionName(state.regions[row][column]) + " is complete! Its color stays the same in the den guide.");
  }
  render();
  renderBoard(row, column);
}

function moveFocus(event, row, column) {
  if (event.key.toLowerCase() === "x") {
    event.preventDefault();
    markX(row, column);
    return;
  }
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    placeHamster(row, column);
    return;
  }
  const offsets = {
    ArrowUp: [-1, 0],
    ArrowDown: [1, 0],
    ArrowLeft: [0, -1],
    ArrowRight: [0, 1]
  };
  if (!offsets[event.key]) return;
  event.preventDefault();
  const move = offsets[event.key];
  const nextRow = (row + move[0] + state.size) % state.size;
  const nextColumn = (column + move[1] + state.size) % state.size;
  state.selectedCell = [nextRow, nextColumn];
  renderBoard(nextRow, nextColumn);
  saveGame();
}

function undoMove() {
  const snapshot = state.history.pop();
  if (!snapshot) return;
  snapshot.forEach((cell) => {
    state.placements[cell.row][cell.column] = cell.placement;
    state.xMarks[cell.row][cell.column] = cell.mark;
  });
  state.conflicts = findConflicts();
  state.selectedCell = [snapshot[0].row, snapshot[0].column];
  setStatus("Move undone. No worries, hammy!");
  render();
  renderBoard(state.selectedCell[0], state.selectedCell[1]);
}

function clearMarks() {
  const marked = [];
  for (let row = 0; row < state.size; row += 1) {
    for (let column = 0; column < state.size; column += 1) {
      if (state.xMarks[row][column] && !state.placements[row][column]) marked.push({ row, column });
    }
  }
  const snapshot = captureCells(marked);
  marked.forEach(({ row, column }) => { state.xMarks[row][column] = false; });
  saveHistory(snapshot);
  setStatus(marked.length ? "Your X marks have been cleared." : "There aren’t any X marks to clear.");
  render();
}

function giveHint() {
  if (state.isSolved) return;
  const placed = getPlacedCells();
  let target = null;
  for (let row = 0; row < state.size; row += 1) {
    const column = state.solution[row];
    if (!state.placements[row][column]) {
      target = { row, column };
      break;
    }
  }

  const changes = [];
  let incorrect = null;
  if (placed.length >= state.size && target) {
    incorrect = placed.find((cell) => state.solution[cell.row] !== cell.column);
    if (incorrect) changes.push({ row: incorrect.row, column: incorrect.column });
  }
  if (target && !changes.some((cell) => cell.row === target.row && cell.column === target.column)) {
    changes.push({ row: target.row, column: target.column });
  }
  if (!target && placed.length > state.size) {
    incorrect = placed.find((cell) => state.solution[cell.row] !== cell.column);
    if (incorrect) changes.push({ row: incorrect.row, column: incorrect.column });
  }
  if (!changes.length) {
    setStatus("All " + state.size + " hamsters are in their cozy spots. Check your puzzle!");
    return;
  }

  const snapshot = captureCells(changes);
  if (incorrect) state.placements[incorrect.row][incorrect.column] = false;
  if (target) {
    state.placements[target.row][target.column] = true;
    state.xMarks[target.row][target.column] = false;
    state.selectedCell = [target.row, target.column];
  }
  saveHistory(snapshot);
  state.conflicts = findConflicts();
  setStatus(target
    ? "A tiny hint! " + hamsterName() + " belongs in that den."
    : "One misplaced hamster picked up. Keep going!");
  render();
  if (target) renderBoard(target.row, target.column);
}

function checkPuzzle() {
  if (state.isSolved) return;
  const placed = getPlacedCells();
  if (placed.length < state.size) {
    const remaining = state.size - placed.length;
    setStatus("Place " + remaining + " more " + hamsterName() + " hamster" + (remaining === 1 ? "" : "s") + ".");
    return;
  }
  if (placed.length > state.size) {
    state.conflicts = findConflicts();
    setStatus("There are too many hamsters. Pick up a few and check the pink outlines.");
    render();
    return;
  }

  state.conflicts = findConflicts();
  if (state.conflicts.size) {
    const first = placed.find((cell) => state.conflicts.has(cellKey(cell.row, cell.column)));
    if (first) state.selectedCell = [first.row, first.column];
    setStatus("A few hamsters break a cozy rule. Pink outlines show where to check.");
    render();
    if (first) renderBoard(first.row, first.column);
    return;
  }

  const matches = placed.every((cell) => state.solution[cell.row] === cell.column);
  if (!matches) {
    const wrong = placed.find((cell) => state.solution[cell.row] !== cell.column);
    if (wrong) {
      state.conflicts.add(cellKey(wrong.row, wrong.column));
      state.selectedCell = [wrong.row, wrong.column];
    }
    setStatus("One last spot needs a rethink. Check the pink outline!");
    render();
    if (wrong) renderBoard(wrong.row, wrong.column);
    return;
  }
  finishPuzzle();
}

function finishPuzzle() {
  state.isSolved = true;
  state.solved += 1;
  updatePuzzleHeader();
  setStatus("Puzzle complete! Your cuddle crew is very proud of you. ✿");
  render();
}

function nextPuzzle() {
  state.level += 1;
  createPuzzle();
}

function tickTimer() {
  const seconds = Math.floor((Date.now() - state.startedAt) / 1000);
  timerEl.textContent = String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
  if (!state.isSolved && seconds - lastAutosaveSecond >= 5) {
    lastAutosaveSecond = seconds;
    saveGame();
  }
}

document.getElementById("newPuzzleBtn").addEventListener("click", nextPuzzle);
document.getElementById("clearMarksBtn").addEventListener("click", clearMarks);
document.getElementById("hintBtn").addEventListener("click", giveHint);
document.getElementById("undoBtn").addEventListener("click", undoMove);
document.getElementById("checkBtn").addEventListener("click", () => {
  if (state.isSolved) nextPuzzle();
  else checkPuzzle();
});
document.getElementById("helpBtn").addEventListener("click", () => {
  const guide = document.getElementById("howToPlay");
  guide.open = !guide.open;
  guide.scrollIntoView({ behavior: "smooth", block: "nearest" });
});
window.addEventListener("beforeunload", saveGame);
setInterval(tickTimer, 1000);
if (!restoreGame()) createPuzzle();
