// Computes concrete, bitboard-backed coaching explanations comparing a student's played move
// against the engine's recommended move — written like a real Othello teacher.

import {
  BLACK,
  FULL_MASK,
  CORNERS,
  EDGES,
  applyMove,
  legalMoves,
  popcount,
  frontierDiscs,
  approxStableCount,
  sqToCoord,
  movesToArray,
  SQUARE_WEIGHTS,
  scoreToDiscDiff,
} from './bitboard.js';
import { OthelloEngine } from './engine.js';

const coachEngine = new OthelloEngine();

const CORNER_GROUPS = [
  { corner: 0, cornerName: 'A1', x: 9, c: [1, 8] },
  { corner: 7, cornerName: 'H1', x: 14, c: [6, 15] },
  { corner: 56, cornerName: 'A8', x: 49, c: [48, 57] },
  { corner: 63, cornerName: 'H8', x: 54, c: [55, 62] },
];

function analyzeMoveMetrics(player, opponent, sq) {
  const emptyBefore = ~(player | opponent) & FULL_MASK;
  const empties = popcount(emptyBefore);
  const res = applyMove(sq, player, opponent);
  if (!res) return null;

  const emptyAfter = ~(res.player | res.opponent) & FULL_MASK;
  const flips = popcount(res.flipped);
  const ownMobAfter = popcount(legalMoves(res.player, res.opponent));
  const oppMobBB = legalMoves(res.opponent, res.player);
  const oppMobAfter = popcount(oppMobBB);

  const frontBefore = popcount(frontierDiscs(player, emptyBefore));
  const frontAfter = popcount(frontierDiscs(res.player, emptyAfter));
  const frontDelta = frontAfter - frontBefore;

  const stableBefore = approxStableCount(player, opponent);
  const stableAfter = approxStableCount(res.player, res.opponent);
  const stableDelta = stableAfter - stableBefore;

  const moveBit = 1n << BigInt(sq);
  const isCorner = (CORNERS & moveBit) !== 0n;
  const isEdge = (EDGES & moveBit) !== 0n;

  // Check if this move grants the opponent an immediate corner capture!
  const oppCorners = movesToArray(oppMobBB & CORNERS);
  const givesCornerName = oppCorners.length > 0 ? sqToCoord(oppCorners[0]) : null;

  // Check if this move is an X-square or C-square while its adjacent corner is empty
  let riskType = null;
  let riskCorner = null;
  for (const grp of CORNER_GROUPS) {
    if (((player | opponent) & (1n << BigInt(grp.corner))) === 0n) {
      if (sq === grp.x) {
        riskType = 'x-square';
        riskCorner = grp.cornerName;
      } else if (grp.c.includes(sq)) {
        riskType = 'c-square';
        riskCorner = grp.cornerName;
      }
    }
  }

  // Pick a likely punishing reply for the opponent (corner first, else highest positional weight & low player mobility)
  let oppReplySq = -1;
  if (oppCorners.length > 0) {
    oppReplySq = oppCorners[0];
  } else {
    const oppMoves = movesToArray(oppMobBB);
    if (oppMoves.length > 0) {
      oppMoves.sort((a, b) => {
        const ra = applyMove(a, res.opponent, res.player);
        const rb = applyMove(b, res.opponent, res.player);
        const scoreA = SQUARE_WEIGHTS[a] - (ra ? popcount(legalMoves(ra.opponent, ra.player)) * 8 : 0);
        const scoreB = SQUARE_WEIGHTS[b] - (rb ? popcount(legalMoves(rb.opponent, rb.player)) * 8 : 0);
        return scoreB - scoreA;
      });
      oppReplySq = oppMoves[0];
    }
  }

  return {
    sq,
    coord: sqToCoord(sq),
    empties,
    flips,
    ownMobAfter,
    oppMobAfter,
    frontDelta,
    stableDelta,
    isCorner,
    isEdge,
    riskType,
    riskCorner,
    givesCornerName,
    oppReplySq,
    oppReplyCoord: oppReplySq >= 0 ? sqToCoord(oppReplySq) : 'PASS',
    afterPlayer: res.player,
    afterOpponent: res.opponent,
    flippedBB: res.flipped,
  };
}

export function explainMoveComparison(black, white, mover, wrongSq, bestSq) {
  if (wrongSq < 0 || bestSq < 0 || wrongSq === bestSq) return null;
  const player = mover === BLACK ? black : white;
  const opponent = mover === BLACK ? white : black;

  const w = analyzeMoveMetrics(player, opponent, wrongSq);
  const b = analyzeMoveMetrics(player, opponent, bestSq);
  if (!w || !b) return null;

  const phase =
    w.empties > 42 ? 'Opening' : w.empties > 16 ? 'Midgame' : 'Endgame';

  // Build concrete "What went wrong" points
  const wrongPoints = [];
  if (w.givesCornerName && !b.givesCornerName) {
    wrongPoints.push(
      `It hands your opponent immediate access to corner ${w.givesCornerName}, anchoring permanent stable discs.`
    );
  }
  if (w.riskType === 'x-square' && b.riskType !== 'x-square') {
    wrongPoints.push(
      `${w.coord} is an X-square next to empty corner ${w.riskCorner}. Without a forced trap, it almost always forfeits the corner diagonal.`
    );
  } else if (w.riskType === 'c-square' && b.riskType !== 'c-square') {
    wrongPoints.push(
      `${w.coord} steps onto a C-square next to empty corner ${w.riskCorner}, inviting your opponent to wedge the edge and steal tempo.`
    );
  }
  if (w.oppMobAfter - b.oppMobAfter >= 2) {
    wrongPoints.push(
      `It gives your opponent ${w.oppMobAfter} legal replies (vs. only ${b.oppMobAfter} after ${b.coord}), letting them dictate the tempo.`
    );
  }
  if (w.frontDelta - b.frontDelta >= 2) {
    wrongPoints.push(
      `It adds ${w.frontDelta > 0 ? `+${w.frontDelta}` : w.frontDelta} frontier discs (exposing more of your shape to future flips), compared to ${b.frontDelta > 0 ? `+${b.frontDelta}` : b.frontDelta} after ${b.coord}.`
    );
  }
  if (w.flips >= b.flips + 2 && phase !== 'Endgame') {
    wrongPoints.push(
      `Flipping ${w.flips} discs here is greedy for the ${phase.toLowerCase()} — larger walls shrink your own future moves and feed your opponent easy targets.`
    );
  }
  if (wrongPoints.length === 0) {
    wrongPoints.push(
      `Although ${w.coord} looks reasonable immediately, it loosens your control and lets your opponent respond actively with ${w.oppReplyCoord}.`
    );
  }

  // Build concrete "Why best move is better" points
  const bestPoints = [];
  if (b.isCorner && !w.isCorner) {
    bestPoints.push(
      `${b.coord} claims a corner — it can never be flipped and begins building a permanent stable wedge.`
    );
  }
  if (b.stableDelta > w.stableDelta) {
    bestPoints.push(
      `It locks in +${b.stableDelta - w.stableDelta} more stable disc${b.stableDelta - w.stableDelta > 1 ? 's' : ''} immediately.`
    );
  }
  if (b.oppMobAfter < w.oppMobAfter) {
    bestPoints.push(
      `It restricts your opponent to ${b.oppMobAfter} legal move${b.oppMobAfter === 1 ? '' : 's'} (down from ${w.oppMobAfter}), squeezing their options.`
    );
  }
  if (b.ownMobAfter > w.ownMobAfter) {
    bestPoints.push(
      `It leaves you with ${b.ownMobAfter} future replies instead of ${w.ownMobAfter}, keeping flexibility for the next turns.`
    );
  }
  if (b.frontDelta < w.frontDelta && phase !== 'Endgame') {
    bestPoints.push(
      `It is a quieter move (${b.frontDelta >= 0 ? `+${b.frontDelta}` : b.frontDelta} frontier discs vs. ${w.frontDelta >= 0 ? `+${w.frontDelta}` : w.frontDelta}), keeping your discs tucked safely inside.`
    );
  }
  if (b.flips < w.flips && phase !== 'Endgame') {
    bestPoints.push(
      `It flips fewer discs (${b.flips} vs. ${w.flips}), following the core Othello principle of staying small and flexible until the endgame.`
    );
  }
  if (bestPoints.length === 0) {
    bestPoints.push(
      `${b.coord} preserves better balance across the board and denies your opponent a sharp counterplay like ${w.oppReplyCoord}.`
    );
  }

  // Big-picture coaching summary tailored to game phase
  let bigPicture = '';
  if (phase === 'Opening') {
    bigPicture =
      `In the Opening (${w.empties} empties left), disc count barely matters — tempo and center flexibility win games. Giving away even 2–3 extra opponent moves now compounds into forced bad plays by ply 25.`;
  } else if (phase === 'Midgame') {
    bigPicture =
      `In the Midgame (${w.empties} empties left), the player who runs out of quiet moves first is forced to open a corner or X-square. Keeping your opponent's mobility low lets you cash in during the endgame.`;
  } else {
    bigPicture =
      `In the Endgame (${w.empties} empties left), exact disc count and parity take over. Look for odd-empty regions where you get the last move, and double-check forced passes before grabbing edges.`;
  }

  // Memorable future takeaway (rule of thumb)
  let takeaway = 'Before committing, ask: "How many legal moves does this leave my opponent — and does it open a corner?"';
  if (w.givesCornerName) {
    takeaway = 'Always scan all 4 corners before clicking: if a move creates an immediate corner reply, double-check whether you truly have a trap.';
  } else if (w.riskType === 'x-square') {
    takeaway = 'Treat X-squares as "danger by default." Only play one if you have read a forced sequence that recovers the corner or locks the diagonal.';
  } else if (w.riskType === 'c-square') {
    takeaway = 'Before touching a C-square next to an empty corner, look for a quiet interior move first to avoid handing away edge tempo.';
  } else if (w.oppMobAfter - b.oppMobAfter >= 3) {
    takeaway = 'Count your opponent\'s legal moves, not your flipped discs. A move that cuts their options by 2–3 usually wins the midgame battle.';
  } else if (w.frontDelta - b.frontDelta >= 2 && phase !== 'Endgame') {
    takeaway = 'Prefer quiet moves: turning 1–2 interior discs beats flipping 4+ exterior discs that build a targetable wall.';
  } else if (phase === 'Endgame') {
    takeaway = 'In the final 16 moves, pause to count empty squares in each corner zone — moving last in odd regions swings games by 6–12 discs.';
  }

  return {
    phase,
    empties: w.empties,
    wrong: {
      coord: w.coord,
      flips: w.flips,
      ownMob: w.ownMobAfter,
      oppMob: w.oppMobAfter,
      frontDelta: w.frontDelta,
      stableDelta: w.stableDelta,
      oppReplyCoord: w.oppReplyCoord,
      givesCornerName: w.givesCornerName,
      blackAfter: mover === BLACK ? w.afterPlayer : w.afterOpponent,
      whiteAfter: mover === BLACK ? w.afterOpponent : w.afterPlayer,
      flippedBB: w.flippedBB,
    },
    best: {
      coord: b.coord,
      flips: b.flips,
      ownMob: b.ownMobAfter,
      oppMob: b.oppMobAfter,
      frontDelta: b.frontDelta,
      stableDelta: b.stableDelta,
      oppReplyCoord: b.oppReplyCoord,
      blackAfter: mover === BLACK ? b.afterPlayer : b.afterOpponent,
      whiteAfter: mover === BLACK ? b.afterOpponent : b.afterPlayer,
      flippedBB: b.flippedBB,
    },
    wrongPoints,
    bestPoints,
    bigPicture,
    takeaway,
  };
}

export function formatSignedDiff(val) {
  if (typeof val !== 'number' || Number.isNaN(val)) return '0';
  const rounded = Math.round(val * 2) / 2;
  if (rounded === 0) return '0';
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
}

function buildContinuationLine(startBlack, startWhite, startMover, firstSq, maxPlies = 5) {
  const steps = [];
  let black = startBlack;
  let white = startWhite;
  let turn = startMover;

  // Apply the forced first move (either bestSq or wrongSq)
  const p0 = turn === BLACK ? black : white;
  const o0 = turn === BLACK ? white : black;
  const r0 = applyMove(firstSq, p0, o0);
  if (!r0) return steps;

  if (turn === BLACK) {
    black = r0.player;
    white = r0.opponent;
  } else {
    white = r0.player;
    black = r0.opponent;
  }

  steps.push({
    step: 1,
    sq: firstSq,
    coord: sqToCoord(firstSq),
    mover: turn,
    black,
    white,
    flippedBB: r0.flipped,
    note: 'Starting choice',
  });

  turn = -turn;

  for (let i = 2; i <= maxPlies; i++) {
    let p = turn === BLACK ? black : white;
    let o = turn === BLACK ? white : black;
    let legBB = legalMoves(p, o);

    if (legBB === 0n) {
      const oppLeg = legalMoves(o, p);
      if (oppLeg === 0n) break;
      // Forced pass
      steps.push({
        step: i,
        sq: -1,
        coord: 'PA',
        mover: turn,
        black,
        white,
        flippedBB: 0n,
        note: `${turn === BLACK ? 'Black' : 'White'} has no legal move (Pass)`,
      });
      turn = -turn;
      p = turn === BLACK ? black : white;
      o = turn === BLACK ? white : black;
      legBB = legalMoves(p, o);
      if (legBB === 0n) break;
    }

    const res = coachEngine.analyzePosition(p, o, {
      midDepth: 3,
      exactThreshold: 8,
      timeLimitMs: 70,
    });
    const nextSq = res.bestMove;
    if (nextSq < 0) break;

    const applied = applyMove(nextSq, p, o);
    if (!applied) break;

    const oppMobAfter = popcount(legalMoves(applied.opponent, applied.player));
    const isCorner = (CORNERS & (1n << BigInt(nextSq))) !== 0n;
    const flips = popcount(applied.flipped);

    if (turn === BLACK) {
      black = applied.player;
      white = applied.opponent;
    } else {
      white = applied.player;
      black = applied.opponent;
    }

    let note = isCorner
      ? `Secures corner ${sqToCoord(nextSq)}`
      : oppMobAfter <= 2
        ? `Squeezes opponent to ${oppMobAfter} move${oppMobAfter === 1 ? '' : 's'}`
        : flips <= 2
          ? `Quiet reply (${flips} disc${flips === 1 ? '' : 's'})`
          : `Flips ${flips} discs, leaving ${oppMobAfter} replies`;

    steps.push({
      step: i,
      sq: nextSq,
      coord: sqToCoord(nextSq),
      mover: turn,
      black,
      white,
      flippedBB: applied.flipped,
      note,
    });

    turn = -turn;
  }

  return steps;
}

export function computeAllMoveEvalsAndLine(black, white, mover, wrongSq, bestSq) {
  const player = mover === BLACK ? black : white;
  const opponent = mover === BLACK ? white : black;

  coachEngine.clearTT();
  const analysis = coachEngine.analyzePosition(player, opponent, {
    midDepth: 4,
    exactThreshold: 9,
    timeLimitMs: 220,
  });

  const bestScore = analysis.candidates[0]?.discDiff ?? 0;
  const allOptions = (analysis.candidates || []).map((c, idx) => {
    const dd = c.isExact ? c.discDiff : Math.round(c.discDiff * 2) / 2;
    const loss = Math.max(0, Math.round((bestScore - dd) * 2) / 2);
    let tag = 'best';
    if (loss > 0.5 && loss <= 2.5) tag = 'good';
    else if (loss > 2.5 && loss <= 5.5) tag = 'inaccuracy';
    else if (loss > 5.5 && loss <= 10) tag = 'mistake';
    else if (loss > 10) tag = 'blunder';

    return {
      rank: idx + 1,
      sq: c.sq,
      coord: sqToCoord(c.sq),
      discDiff: dd,
      loss,
      tag,
      isExact: Boolean(c.isExact),
      isBest: c.sq === bestSq || idx === 0,
      isPlayed: c.sq === wrongSq,
    };
  });

  const bestLine = bestSq >= 0 ? buildContinuationLine(black, white, mover, bestSq, 5) : [];
  const wrongLine = wrongSq >= 0 && wrongSq !== bestSq ? buildContinuationLine(black, white, mover, wrongSq, 4) : [];

  return {
    allOptions,
    bestLine,
    wrongLine,
  };
}
