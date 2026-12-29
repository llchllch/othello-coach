// Turns one missed move into a lesson. Every sentence is computed from the board.
import { legalMoves, applyMove, popcount, frontierDiscs, sqToCoord, CORNERS, X_SQUARES, C_SQUARES, FULL_MASK } from '../engine/bitboard.js';
import { OthelloEngine } from '../engine/engine.js';

const engine = new OthelloEngine();

// Plays `first`, then the engine's replies. `me` and `opp` stay from your point of view.
function playLine(me, opp, first, plies = 6) {
  const steps = [];
  let mine = true;
  let sq = first;
  while (steps.length < plies) {
    const res = applyMove(sq, mine ? me : opp, mine ? opp : me);
    if (!res) break;
    me = mine ? res.player : res.opponent;
    opp = mine ? res.opponent : res.player;
    steps.push({ sq, coord: sqToCoord(sq), mine, me, opp });
    mine = !mine;
    if (!legalMoves(mine ? me : opp, mine ? opp : me)) {
      mine = !mine; // forced pass
      if (!legalMoves(mine ? me : opp, mine ? opp : me)) break;
    }
    if (steps.length < plies) {
      sq = engine.analyzePosition(mine ? me : opp, mine ? opp : me, { midDepth: 4, exactThreshold: 8, timeLimitMs: 150 }).bestMove;
    }
  }
  return steps;
}

// The position right after your move, before the reply.
function facts({ sq, me, opp }) {
  const bit = 1n << BigInt(sq);
  const empty = ~(me | opp) & FULL_MASK;
  const replies = legalMoves(opp, me);
  const nearEmptyCorner = [0, 7, 56, 63].some((c) => {
    const near = Math.abs((c % 8) - (sq % 8)) <= 1 && Math.abs((c >> 3) - (sq >> 3)) <= 1;
    return near && (empty & (1n << BigInt(c))) !== 0n;
  });
  return {
    replies: popcount(replies),
    frontier: popcount(frontierDiscs(me, empty)),
    corner: (replies & CORNERS) !== 0n,
    danger: nearEmptyCorner && (bit & (X_SQUARES | C_SQUARES)) !== 0n,
    tookCorner: (bit & CORNERS) !== 0n,
  };
}

export function buildLesson(black, white, isBlack, playedSq, bestSq) {
  const me = isBlack ? black : white;
  const opp = isBlack ? white : black;
  const bestLine = playLine(me, opp, bestSq);
  const playedLine = playLine(me, opp, playedSq);
  const a = facts(bestLine[0]);
  const b = facts(playedLine[0]);
  const B = sqToCoord(bestSq);
  const P = sqToCoord(playedSq);
  const points = [];
  const habits = [];

  if (b.corner && !a.corner) {
    points.push(`${P} lets your opponent take a corner at once. ${B} does not.`);
    habits.push('Before you move, check whether your opponent can answer in a corner.');
  }
  if (a.tookCorner) {
    points.push(`${B} takes a corner, which can never be flipped back.`);
    habits.push('Look for a corner first, then ask what you can build from it.');
  }
  if (b.danger && !a.danger) {
    points.push(`${P} sits next to an empty corner, which often helps your opponent reach it.`);
    habits.push('Treat X and C squares beside empty corners as last resorts unless you can see why they are safe.');
  }
  if (a.replies < b.replies) {
    points.push(`After ${B} your opponent has ${a.replies} legal moves, against ${b.replies} after ${P}. Fewer choices make a bad move more likely.`);
    habits.push('Count your opponent’s replies and prefer the move that leaves fewer good ones.');
  }
  if (a.frontier < b.frontier) {
    points.push(`${B} leaves ${a.frontier} of your discs next to empty squares, against ${b.frontier}. That gives your opponent less to flip against.`);
    habits.push('Flip quietly: keep your discs inside the group.');
  }
  if (!points.length) {
    points.push(`The simple measures don’t explain why ${B} is better. The difference shows up later, so step through both lines.`);
    habits.push('When two moves look alike, read the opponent’s best reply to each.');
  }
  return { bestLine, playedLine, points, habit: habits[0] };
}
