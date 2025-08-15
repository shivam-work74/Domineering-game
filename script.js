// ===== CONFIG =====
let SIZE = 8;              // default board size (cells)
const DOT_R = 1.4;         // dot radius
const PREVIEW_PAD = 2;     // padding for domino rect (viewBox units)

// ===== STATE =====
let grid;                  // 2D array of null | "vertical" | "horizontal"
let current = "vertical";  // whose turn
let spacing;               // distance between dots in SVG units
let hoverEl = null;        // preview element
let historyStack = [];     // stack of moves for Undo
let gameOver = false;

// ===== DOM =====
const svg = document.getElementById("board");
const turnPill = document.getElementById("turnPill");

const howToBtn = document.getElementById("howToBtn");
const howToModal = document.getElementById("howToModal");
const closeHowTo = document.getElementById("closeHowTo");

const undoBtn = document.getElementById("undoBtn");
const resetBtn = document.getElementById("resetBtn");
const sizeBtn = document.getElementById("sizeBtn");

const sizeModal = document.getElementById("sizeModal");
const sizeClose = document.getElementById("sizeClose");

const winnerOverlay = document.getElementById("winnerOverlay");
const winnerText = document.getElementById("winnerText");
const restartBtn = document.getElementById("restartBtn");

// ===== SOUND (Web Audio, no files needed) =====
let audioCtx;
function ensureAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
}
function beep(freq = 440, dur = 0.06, type = "sine", gain = 0.04, when = 0) {
  ensureAudio();
  const t0 = audioCtx.currentTime + when;
  const osc = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(audioCtx.destination);
  osc.start(t0);
  osc.stop(t0 + dur);
}
function clickSound() {
  beep(520, 0.045, "triangle", 0.05, 0);
  beep(260, 0.045, "triangle", 0.04, 0.03);
}
function winSound() {
  const base = 440;
  beep(base,     0.10, "sine", 0.06, 0.00);
  beep(base*5/4, 0.10, "sine", 0.06, 0.10);
  beep(base*3/2, 0.12, "sine", 0.06, 0.20);
  beep(base*2,   0.16, "sine", 0.05, 0.35);
}
function undoSound() {
  beep(300, 0.06, "sawtooth", 0.03, 0);
}

// ===== HELPERS =====
const NS = "http://www.w3.org/2000/svg";
const coordX = c => (c + 1) * spacing;
const coordY = r => (r + 1) * spacing;

function updateTurnUI() {
  turnPill.innerHTML = `
    <span class="chip ${current === "vertical" ? "blue" : "red"}"></span>
    <span>${current === "vertical" ? "Vertical’s" : "Horizontal’s"} turn</span>
  `;
}

function clearChildren(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function inBounds(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

function validMove(r, c, player = current) {
  if (!inBounds(r, c) || grid[r][c] !== null) return false;
  if (player === "vertical") {
    return r + 1 < SIZE && grid[r + 1][c] === null;
  } else {
    return c + 1 < SIZE && grid[r][c + 1] === null;
  }
}

function anyMoves(player) {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (validMove(r, c, player)) return true;
    }
  }
  return false;
}

function getNearestRC(x, y) {
  // dots are from spacing..(100-spacing)
  const c = Math.round(x / spacing) - 1;
  const r = Math.round(y / spacing) - 1;
  return [
    Math.max(0, Math.min(SIZE - 1, r)),
    Math.max(0, Math.min(SIZE - 1, c)),
  ];
}

// ===== DRAWING =====
function drawBoard() {
  clearChildren(svg);

  const gDots = document.createElementNS(NS, "g");
  gDots.setAttribute("id", "dots");

  const gPieces = document.createElementNS(NS, "g");
  gPieces.setAttribute("id", "pieces");

  const gPreview = document.createElementNS(NS, "g");
  gPreview.setAttribute("id", "preview");

  // dots
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const dot = document.createElementNS(NS, "circle");
      dot.setAttribute("cx", coordX(c));
      dot.setAttribute("cy", coordY(r));
      dot.setAttribute("r", DOT_R);
      dot.setAttribute("class", "dot");
      gDots.appendChild(dot);
    }
  }

  svg.appendChild(gDots);
  svg.appendChild(gPieces);
  svg.appendChild(gPreview);
}

function showPreview(r, c) {
  const gPreview = svg.querySelector("#preview");
  clearChildren(gPreview);
  hoverEl = null;

  if (!validMove(r, c) || gameOver) return;

  const color = current === "vertical" ? "hsl(220 90% 60% / .45)" : "hsl(0 85% 62% / .45)";
  const shadow = current === "vertical" ? "hsl(220 90% 60%)" : "hsl(0 85% 62%)";
  const x = coordX(c);
  const y = coordY(r);

  const rect = document.createElementNS(NS, "rect");
  if (current === "vertical") {
    rect.setAttribute("x", x - PREVIEW_PAD);
    rect.setAttribute("y", y - PREVIEW_PAD);
    rect.setAttribute("width", PREVIEW_PAD * 2);
    rect.setAttribute("height", spacing + PREVIEW_PAD * 2);
  } else {
    rect.setAttribute("x", x - PREVIEW_PAD);
    rect.setAttribute("y", y - PREVIEW_PAD);
    rect.setAttribute("width", spacing + PREVIEW_PAD * 2);
    rect.setAttribute("height", PREVIEW_PAD * 2);
  }
  rect.setAttribute("rx", 1.5);
  rect.setAttribute("ry", 1.5);
  rect.setAttribute("fill", color);
  rect.style.filter = `drop-shadow(0 0 6px ${shadow})`;
  rect.style.opacity = "0.0";
  rect.style.transition = "opacity .12s ease";
  gPreview.appendChild(rect);

  requestAnimationFrame(() => (rect.style.opacity = "1"));
  hoverEl = rect;
}

function clearPreview() {
  const gPreview = svg.querySelector("#preview");
  clearChildren(gPreview);
  hoverEl = null;
}

function placeDomino(r, c) {
  const gPieces = svg.querySelector("#pieces");
  const color = current === "vertical" ? "var(--accent-blue)" : "var(--accent-red)";
  const x = coordX(c);
  const y = coordY(r);

  let r2 = r, c2 = c;
  if (current === "vertical") {
    r2 = r + 1;
    grid[r][c] = "vertical";
    grid[r2][c] = "vertical";
  } else {
    c2 = c + 1;
    grid[r][c] = "horizontal";
    grid[r][c2] = "horizontal";
  }

  const rect = document.createElementNS(NS, "rect");
  if (current === "vertical") {
    rect.setAttribute("x", x - PREVIEW_PAD);
    rect.setAttribute("y", y - PREVIEW_PAD);
    rect.setAttribute("width", PREVIEW_PAD * 2);
    rect.setAttribute("height", spacing + PREVIEW_PAD * 2);
  } else {
    rect.setAttribute("x", x - PREVIEW_PAD);
    rect.setAttribute("y", y - PREVIEW_PAD);
    rect.setAttribute("width", spacing + PREVIEW_PAD * 2);
    rect.setAttribute("height", PREVIEW_PAD * 2);
  }
  rect.setAttribute("rx", 1.6);
  rect.setAttribute("ry", 1.6);
  rect.setAttribute("fill", color);
  rect.style.filter = "drop-shadow(0 0 2px hsl(0 0% 0% / 0.4))";
  rect.style.opacity = "0";
  rect.style.transition = "opacity .22s ease";
  rect.style.animation = "fadeIn .22s ease";
  gPieces.appendChild(rect);

  // save to history for undo
  historyStack.push({ r1: r, c1: c, r2, c2, player: current, rect });

  requestAnimationFrame(() => (rect.style.opacity = "1"));

  // sound
  clickSound();
}

function checkEnd() {
  const next = current === "vertical" ? "horizontal" : "vertical";
  if (!anyMoves(next)) {
    const winner = current === "vertical" ? "Vertical" : "Horizontal";
    winnerText.textContent = `${winner} wins!`;
    winnerOverlay.style.display = "flex";
    winSound();
    gameOver = true;
    return true;
  }
  return false;
}

// ===== INTERACTION =====
function onMouseMove(e) {
  const pt = svg.createSVGPoint();
  pt.x = e.clientX;
  pt.y = e.clientY;
  const p = pt.matrixTransform(svg.getScreenCTM().inverse());
  const [r, c] = getNearestRC(p.x, p.y);
  showPreview(r, c);
}

function onClick(e) {
  ensureAudio(); // unlock audio after first gesture
  if (gameOver) return;

  const pt = svg.createSVGPoint();
  pt.x = e.clientX;
  pt.y = e.clientY;
  const p = pt.matrixTransform(svg.getScreenCTM().inverse());
  const [r, c] = getNearestRC(p.x, p.y);

  if (!validMove(r, c)) return;

  placeDomino(r, c);
  clearPreview();

  if (checkEnd()) return;

  current = current === "vertical" ? "horizontal" : "vertical";
  updateTurnUI();
}

// ===== UNDO =====
function undo() {
  if (historyStack.length === 0) return;
  // If a winner screen is showing, hide it on undo
  if (gameOver) {
    winnerOverlay.style.display = "none";
    gameOver = false;
  }

  const last = historyStack.pop();
  // clear cells
  grid[last.r1][last.c1] = null;
  grid[last.r2][last.c2] = null;

  // remove shape
  if (last.rect && last.rect.parentNode) last.rect.parentNode.removeChild(last.rect);

  // turn goes back to the player who made that move
  current = last.player;
  updateTurnUI();

  // sound
  undoSound();
}

// ===== SIZE CHANGE =====
function setSize(newSize) {
  SIZE = newSize;
  resetGame();
}

function openSizeModal() {
  sizeModal.style.display = "flex";
}
function closeSizeModal() {
  sizeModal.style.display = "none";
}

// ===== GAME LIFECYCLE =====
function resetGame() {
  grid = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  spacing = 100 / (SIZE + 1);
  current = "vertical";
  historyStack = [];
  gameOver = false;
  drawBoard();
  updateTurnUI();
  winnerOverlay.style.display = "none";
}

function setupUI() {
  svg.addEventListener("mousemove", onMouseMove);
  svg.addEventListener("mouseleave", clearPreview);
  svg.addEventListener("click", onClick);

  howToBtn.addEventListener("click", () => (howToModal.style.display = "flex"));
  closeHowTo.addEventListener("click", () => (howToModal.style.display = "none"));

  undoBtn.addEventListener("click", undo);
  resetBtn.addEventListener("click", resetGame);

  sizeBtn.addEventListener("click", openSizeModal);
  sizeClose.addEventListener("click", closeSizeModal);

  // size buttons inside modal
  sizeModal.querySelectorAll("button[data-size]").forEach(btn => {
    btn.addEventListener("click", () => {
      const s = parseInt(btn.getAttribute("data-size"), 10);
      setSize(s);
      closeSizeModal();
    });
  });

  restartBtn.addEventListener("click", resetGame);
}

// ===== BOOT =====
setupUI();
resetGame();
