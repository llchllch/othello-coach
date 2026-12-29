// High-speed 64-bit BigInt bitboard representation & positional evaluator for Othello.
// Bit index: sq = row * 8 + col (row 0..7 = rank 1..8, col 0..7 = file A..H)

export const FULL_MASK = 0xffffffffffffffffn;
export const NOT_A_FILE = 0xfefefefefefefefen;
export const NOT_H_FILE = 0x7f7f7f7f7f7f7f7fn;

export const CORNERS = 0x8100000000000081n;
export const X_SQUARES = 0x0042000000004200n;
export const C_SQUARES = 0x4281000000008142n;
export const EDGES = 0x7e8181818181817en;

export const INIT_BLACK = (1n << 28n) | (1n << 35n); // E4, D5
export const INIT_WHITE = (1n << 27n) | (1n << 36n); // D4, E5

export const BLACK = 1;
export const WHITE = -1;

const FILES = 'ABCDEFGH';

export function sqToCoord(sq) {
  if (sq < 0 || sq > 63) return 'PA';
  const col = sq & 7;
  const row = sq >> 3;
  return `${FILES[col]}${row + 1}`;
}

export function coordToSq(coord) {
  if (!coord || typeof coord !== 'string') return -1;
  const s = coord.trim().toUpperCase();
  if (s === 'PA' || s === 'PS' || s === 'PASS' || s === '--') return -1;
  if (s.length !== 2) return -1;
  const col = FILES.indexOf(s[0]);
  const row = parseInt(s[1], 10) - 1;
  if (col < 0 || col > 7 || isNaN(row) || row < 0 || row > 7) return -1;
  return row * 8 + col;
}

// Fast 32-bit SWAR popcount split across low/high halves
function popcount32(v) {
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

export function popcount(bb) {
  const lo = Number(bb & 0xffffffffn) | 0;
  const hi = Number(bb >> 32n) | 0;
  return popcount32(lo) + popcount32(hi);
}

// Kogge-Stone legal moves generation across all 8 directions
export function legalMoves(player, opponent) {
  const empty = ~(player | opponent) & FULL_MASK;
  let moves = 0n;

  const pH = opponent & NOT_A_FILE & NOT_H_FILE;

  // East (+1)
  let t = pH & (player << 1n);
  t |= pH & (t << 1n);
  t |= pH & (t << 1n);
  t |= pH & (t << 1n);
  t |= pH & (t << 1n);
  t |= pH & (t << 1n);
  moves |= empty & (t << 1n) & NOT_A_FILE;

  // West (-1)
  t = pH & (player >> 1n);
  t |= pH & (t >> 1n);
  t |= pH & (t >> 1n);
  t |= pH & (t >> 1n);
  t |= pH & (t >> 1n);
  t |= pH & (t >> 1n);
  moves |= empty & (t >> 1n) & NOT_H_FILE;

  // South (+8)
  t = opponent & (player << 8n);
  t |= opponent & (t << 8n);
  t |= opponent & (t << 8n);
  t |= opponent & (t << 8n);
  t |= opponent & (t << 8n);
  t |= opponent & (t << 8n);
  moves |= empty & (t << 8n);

  // North (-8)
  t = opponent & (player >> 8n);
  t |= opponent & (t >> 8n);
  t |= opponent & (t >> 8n);
  t |= opponent & (t >> 8n);
  t |= opponent & (t >> 8n);
  t |= opponent & (t >> 8n);
  moves |= empty & (t >> 8n);

  // South-East (+9)
  t = pH & (player << 9n);
  t |= pH & (t << 9n);
  t |= pH & (t << 9n);
  t |= pH & (t << 9n);
  t |= pH & (t << 9n);
  t |= pH & (t << 9n);
  moves |= empty & (t << 9n) & NOT_A_FILE;

  // North-West (-9)
  t = pH & (player >> 9n);
  t |= pH & (t >> 9n);
  t |= pH & (t >> 9n);
  t |= pH & (t >> 9n);
  t |= pH & (t >> 9n);
  t |= pH & (t >> 9n);
  moves |= empty & (t >> 9n) & NOT_H_FILE;

  // South-West (+7)
  t = pH & (player << 7n);
  t |= pH & (t << 7n);
  t |= pH & (t << 7n);
  t |= pH & (t << 7n);
  t |= pH & (t << 7n);
  t |= pH & (t << 7n);
  moves |= empty & (t << 7n) & NOT_H_FILE;

  // North-East (-7)
  t = pH & (player >> 7n);
  t |= pH & (t >> 7n);
  t |= pH & (t >> 7n);
  t |= pH & (t >> 7n);
  t |= pH & (t >> 7n);
  t |= pH & (t >> 7n);
  moves |= empty & (t >> 7n) & NOT_A_FILE;

  return moves & FULL_MASK;
}

const DIRS = [
  { dr: 0, dc: 1 },
  { dr: 0, dc: -1 },
  { dr: 1, dc: 0 },
  { dr: -1, dc: 0 },
  { dr: 1, dc: 1 },
  { dr: -1, dc: -1 },
  { dr: 1, dc: -1 },
  { dr: -1, dc: 1 },
];

export function computeFlips(sq, player, opponent) {
  const moveBit = 1n << BigInt(sq);
  if (((player | opponent) & moveBit) !== 0n) return 0n;
  const r0 = sq >> 3;
  const c0 = sq & 7;
  let flips = 0n;

  for (let d = 0; d < 8; d++) {
    const { dr, dc } = DIRS[d];
    let r = r0 + dr;
    let c = c0 + dc;
    let line = 0n;
    while (r >= 0 && r < 8 && c >= 0 && c < 8) {
      const bit = 1n << BigInt(r * 8 + c);
      if ((opponent & bit) !== 0n) {
        line |= bit;
        r += dr;
        c += dc;
      } else if ((player & bit) !== 0n) {
        flips |= line;
        break;
      } else {
        break;
      }
    }
  }
  return flips;
}

export function applyMove(sq, player, opponent) {
  const flipped = computeFlips(sq, player, opponent);
  if (flipped === 0n) return null;
  const moveBit = 1n << BigInt(sq);
  return {
    player: player | moveBit | flipped,
    opponent: opponent & ~flipped,
    flipped,
  };
}

export function movesToArray(movesBB) {
  const arr = [];
  let m = movesBB;
  let idx = 0;
  // Split into 32-bit halves for speed
  let lo = Number(m & 0xffffffffn) >>> 0;
  while (lo !== 0) {
    const lsb = lo & -lo;
    arr.push(31 - Math.clz32(lsb));
    lo ^= lsb;
  }
  let hi = Number(m >> 32n) >>> 0;
  while (hi !== 0) {
    const lsb = hi & -hi;
    arr.push(32 + (31 - Math.clz32(lsb)));
    hi ^= lsb;
  }
  return arr;
}

// Compute frontier discs (discs adjacent to at least one empty square)
export function frontierDiscs(discs, empty) {
  const adj =
    ((empty << 1n) & NOT_A_FILE) |
    ((empty >> 1n) & NOT_H_FILE) |
    (empty << 8n) |
    (empty >> 8n) |
    ((empty << 9n) & NOT_A_FILE) |
    ((empty >> 9n) & NOT_H_FILE) |
    ((empty << 7n) & NOT_H_FILE) |
    ((empty >> 7n) & NOT_A_FILE);
  return discs & adj & FULL_MASK;
}

// Fast corner-anchored stable disc estimate along edges and diagonals
export function approxStableCount(player, opponent) {
  const occupied = player | opponent;
  let stable = 0n;
  const cornerDefs = [
    { sq: 0, dr: 1, dc: 1 },
    { sq: 7, dr: 1, dc: -1 },
    { sq: 56, dr: -1, dc: 1 },
    { sq: 63, dr: -1, dc: -1 },
  ];

  for (const { sq, dr, dc } of cornerDefs) {
    const cBit = 1n << BigInt(sq);
    if ((player & cBit) === 0n) continue;
    stable |= cBit;
    const r0 = sq >> 3;
    const c0 = sq & 7;

    // Along horizontal edge
    let maxColRun = 0;
    for (let i = 1; i < 8; i++) {
      const bit = 1n << BigInt(r0 * 8 + (c0 + dc * i));
      if ((player & bit) !== 0n) {
        stable |= bit;
        maxColRun = i;
      } else {
        break;
      }
    }

    // Along vertical edge
    let maxRowRun = 0;
    for (let i = 1; i < 8; i++) {
      const bit = 1n << BigInt((r0 + dr * i) * 8 + c0);
      if ((player & bit) !== 0n) {
        stable |= bit;
        maxRowRun = i;
      } else {
        break;
      }
    }

    // Triangle interior anchored to full edge runs
    let limit = maxColRun;
    for (let rStep = 1; rStep <= maxRowRun; rStep++) {
      let rowRun = 0;
      for (let cStep = 1; cStep < limit; cStep++) {
        const bit = 1n << BigInt((r0 + dr * rStep) * 8 + (c0 + dc * cStep));
        if ((player & bit) !== 0n) {
          stable |= bit;
          rowRun = cStep;
        } else {
          break;
        }
      }
      limit = rowRun;
      if (limit === 0) break;
    }
  }

  // Full rows/cols/diagonals never flip if full
  const fullMaskCount = (lineMask) => (occupied & lineMask) === lineMask;
  if (fullMaskCount(0x00000000000000ffn)) stable |= player & 0x00000000000000ffn;
  if (fullMaskCount(0xff00000000000000n)) stable |= player & 0xff00000000000000n;
  if (fullMaskCount(0x0101010101010101n)) stable |= player & 0x0101010101010101n;
  if (fullMaskCount(0x8080808080808080n)) stable |= player & 0x8080808080808080n;

  return popcount(stable);
}

// Tuned static positional weights (symmetry-invariant)
export const SQUARE_WEIGHTS = [
  120, -20,  20,   5,   5,  20, -20, 120,
  -20, -40,  -5,  -5,  -5,  -5, -40, -20,
   20,  -5,  15,   3,   3,  15,  -5,  20,
    5,  -5,   3,   3,   3,   3,  -5,   5,
    5,  -5,   3,   3,   3,   3,  -5,   5,
   20,  -5,  15,   3,   3,  15,  -5,  20,
  -20, -40,  -5,  -5,  -5,  -5, -40, -20,
  120, -20,  20,   5,   5,  20, -20, 120,
];

const CORNER_ADJACENT = [
  { corner: 0, x: 9, c1: 1, c2: 8 },
  { corner: 7, x: 14, c1: 6, c2: 15 },
  { corner: 56, x: 49, c1: 48, c2: 57 },
  { corner: 63, x: 54, c1: 55, c2: 62 },
];

export function evaluate(player, opponent) {
  const occupied = player | opponent;
  const empty = ~occupied & FULL_MASK;
  const empties = popcount(empty);

  const pMobBB = legalMoves(player, opponent);
  const oMobBB = legalMoves(opponent, player);
  const pMob = popcount(pMobBB);
  const oMob = popcount(oMobBB);

  // Terminal position check
  if (pMob === 0 && oMob === 0) {
    const diff = popcount(player) - popcount(opponent);
    if (diff > 0) return 10000 + diff * 100;
    if (diff < 0) return -10000 + diff * 100;
    return 0;
  }

  const pCount = popcount(player);
  const oCount = popcount(opponent);
  const discDiff = pCount - oCount;

  // Corners
  const pCorners = popcount(player & CORNERS);
  const oCorners = popcount(opponent & CORNERS);
  const cornerDiff = pCorners - oCorners;

  // X and C squares relative to empty corners
  let xPenalty = 0;
  let cPenalty = 0;
  for (let i = 0; i < 4; i++) {
    const { corner, x, c1, c2 } = CORNER_ADJACENT[i];
    const cBit = 1n << BigInt(corner);
    if ((occupied & cBit) === 0n) {
      const xBit = 1n << BigInt(x);
      if ((player & xBit) !== 0n) xPenalty -= 1;
      else if ((opponent & xBit) !== 0n) xPenalty += 1;

      const c1Bit = 1n << BigInt(c1);
      const c2Bit = 1n << BigInt(c2);
      if ((player & c1Bit) !== 0n) cPenalty -= 1;
      else if ((opponent & c1Bit) !== 0n) cPenalty += 1;
      if ((player & c2Bit) !== 0n) cPenalty -= 1;
      else if ((opponent & c2Bit) !== 0n) cPenalty += 1;
    }
  }

  // Mobility
  const mobScore = pMob + oMob > 0 ? (100 * (pMob - oMob)) / (pMob + oMob) : 0;

  // Potential mobility (empty adjacent to opponent discs)
  const pPot = popcount(frontierDiscs(opponent, empty) & ~0n); // opponent frontier proxy
  const oPot = popcount(frontierDiscs(player, empty) & ~0n);
  const frontierDiff = oPot - pPot; // Fewer own frontier discs is better (quiet moves!)

  // Stability
  const pStable = approxStableCount(player, opponent);
  const oStable = approxStableCount(opponent, player);
  const stableDiff = pStable - oStable;

  // Parity bonus for having the last move
  const parity = (empties & 1) === 1 ? 18 : -18;

  // Phase-dependent weights (measured in pseudo disc-diff scale: ~100 = 1 disc)
  let score = 0;
  if (empties > 44) {
    // Opening: prioritize mobility, low frontier, avoid X/C
    score =
      mobScore * 6.5 +
      frontierDiff * 24 +
      cornerDiff * 600 +
      xPenalty * 280 +
      cPenalty * 140 +
      discDiff * -8;
  } else if (empties > 16) {
    // Midgame: mobility, stability, corners, frontier, quiet play
    score =
      mobScore * 5.2 +
      frontierDiff * 22 +
      cornerDiff * 720 +
      stableDiff * 95 +
      xPenalty * 260 +
      cPenalty * 130 +
      parity +
      discDiff * (empties < 26 ? 12 : -4);
  } else {
    // Late game: disc count + stability + corners + parity
    score =
      discDiff * 35 +
      cornerDiff * 650 +
      stableDiff * 130 +
      mobScore * 3.0 +
      xPenalty * 160 +
      cPenalty * 80 +
      parity * 2;
  }

  return Math.round(score);
}

// Convert internal score to estimated disc difference (from perspective of side to move)
export function scoreToDiscDiff(score, isExact = false) {
  if (isExact) return score;
  if (Math.abs(score) >= 9000) {
    return Math.round((score - Math.sign(score) * 10000) / 100);
  }
  const dd = score / 90;
  return Math.max(-64, Math.min(64, Math.round(dd * 2) / 2));
}

// Build a plain 64-element Int8Array for UI rendering: 1=Black, -1=White, 0=Empty
export function bitboardToBoard(black, white) {
  const board = new Int8Array(64);
  for (let sq = 0; sq < 64; sq++) {
    const bit = 1n << BigInt(sq);
    if ((black & bit) !== 0n) board[sq] = BLACK;
    else if ((white & bit) !== 0n) board[sq] = WHITE;
  }
  return board;
}

// Compute game replay states from an array of move squares (-1 = pass)
export function replayGame(moves) {
  let black = INIT_BLACK;
  let white = INIT_WHITE;
  let turn = BLACK;
  const states = [
    {
      ply: 0,
      moveSq: -1,
      moveCoord: 'START',
      turn,
      black,
      white,
      blackCount: 2,
      whiteCount: 2,
      empties: 60,
      legalBlack: legalMoves(black, white),
      legalWhite: legalMoves(white, black),
      passed: false,
      flipped: 0n,
    },
  ];

  for (let i = 0; i < moves.length; i++) {
    const sq = moves[i];
    const p = turn === BLACK ? black : white;
    const o = turn === BLACK ? white : black;
    const leg = legalMoves(p, o);

    // Auto-pass if no legal move
    if (leg === 0n) {
      turn = -turn;
      if (sq === -1) {
        states.push({
          ply: states.length,
          moveSq: -1,
          moveCoord: 'PA',
          turn,
          black,
          white,
          blackCount: popcount(black),
          whiteCount: popcount(white),
          empties: 64 - popcount(black | white),
          legalBlack: legalMoves(black, white),
          legalWhite: legalMoves(white, black),
          passed: true,
          flipped: 0n,
          mover: -turn,
        });
        continue;
      }
    }

    if (sq === -1) {
      turn = -turn;
      states.push({
        ply: states.length,
        moveSq: -1,
        moveCoord: 'PA',
        turn,
        black,
        white,
        blackCount: popcount(black),
        whiteCount: popcount(white),
        empties: 64 - popcount(black | white),
        legalBlack: legalMoves(black, white),
        legalWhite: legalMoves(white, black),
        passed: true,
        flipped: 0n,
        mover: -turn,
      });
      continue;
    }

    const curP = turn === BLACK ? black : white;
    const curO = turn === BLACK ? white : black;
    const res = applyMove(sq, curP, curO);
    if (!res) break;

    if (turn === BLACK) {
      black = res.player;
      white = res.opponent;
    } else {
      white = res.player;
      black = res.opponent;
    }

    const mover = turn;
    turn = -turn;

    // Check if next player is forced to pass
    const nextLeg = legalMoves(turn === BLACK ? black : white, turn === BLACK ? white : black);
    const otherLeg = legalMoves(turn === BLACK ? white : black, turn === BLACK ? black : white);
    if (nextLeg === 0n && otherLeg !== 0n) {
      turn = -turn;
    }

    states.push({
      ply: states.length,
      moveSq: sq,
      moveCoord: sqToCoord(sq),
      mover,
      turn,
      black,
      white,
      blackCount: popcount(black),
      whiteCount: popcount(white),
      empties: 64 - popcount(black | white),
      legalBlack: legalMoves(black, white),
      legalWhite: legalMoves(white, black),
      passed: nextLeg === 0n && otherLeg !== 0n,
      flipped: res.flipped,
    });
  }

  return states;
}

// Classify positional themes for coaching attribution
export function detectMoveThemes(prevBlack, prevWhite, moveSq, mover, bestSq) {
  const themes = [];
  if (moveSq < 0) return themes;

  const p = mover === BLACK ? prevBlack : prevWhite;
  const o = mover === BLACK ? prevWhite : prevBlack;
  const occupied = p | o;
  const empty = ~occupied & FULL_MASK;
  const empties = popcount(empty);
  const moveBit = 1n << BigInt(moveSq);

  const after = applyMove(moveSq, p, o);
  if (!after) return themes;

  // Corner grab
  if ((CORNERS & moveBit) !== 0n) themes.push('corner');

  // X-square / C-square when corner is empty
  for (const { corner, x, c1, c2 } of CORNER_ADJACENT) {
    if ((occupied & (1n << BigInt(corner))) === 0n) {
      if (moveSq === x) themes.push('x-square');
      if (moveSq === c1 || moveSq === c2) themes.push('c-square');
    }
  }

  // Edge play (non-corner, non-C)
  if ((EDGES & moveBit) !== 0n && !themes.includes('c-square')) {
    themes.push('edge');
  }

  // Mobility change
  const mobBefore = popcount(legalMoves(p, o));
  const oppMobAfter = popcount(legalMoves(after.opponent, after.player));
  const ownMobAfter = popcount(legalMoves(after.player, after.opponent));
  if (oppMobAfter - ownMobAfter >= 3) themes.push('mobility');

  // Frontier / Quiet move check
  const frontBefore = popcount(frontierDiscs(p, empty));
  const emptyAfter = ~(after.player | after.opponent) & FULL_MASK;
  const frontAfter = popcount(frontierDiscs(after.player, emptyAfter));
  if (frontAfter - frontBefore >= 3) themes.push('frontier');
  else if (frontAfter - frontBefore <= 0 && popcount(after.flipped) <= 2) themes.push('quiet-move');

  // Late-game parity
  if (empties <= 18) themes.push('parity');

  return [...new Set(themes)];
}
