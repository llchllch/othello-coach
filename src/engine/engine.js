// Negamax Alpha-Beta Othello Engine with Transposition Table,
// Iterative Deepening, Move Ordering, and Exact Endgame Solver.

import {
  FULL_MASK,
  legalMoves,
  applyMove,
  movesToArray,
  popcount,
  evaluate,
  SQUARE_WEIGHTS,
  scoreToDiscDiff,
} from './bitboard.js';

const TT_EXACT = 0;
const TT_LOWER = 1;
const TT_UPPER = 2;
const TT_MAX_SIZE = 1 << 16; // 65,536 entries for mobile memory safety

const INF = 1000000;

export class OthelloEngine {
  constructor() {
    this.tt = new Map();
    this.nodes = 0;
    this.timeLimit = 0;
    this.startTime = 0;
    this.aborted = false;
  }

  clearTT() {
    this.tt.clear();
  }

  _key(player, opponent) {
    return `${player.toString(36)}_${opponent.toString(36)}`;
  }

  _orderMoves(moves, player, opponent, ttMove) {
    if (moves.length <= 1) return moves;
    const scored = moves.map((sq) => {
      let score = SQUARE_WEIGHTS[sq];
      if (sq === ttMove) score += 10000;
      const res = applyMove(sq, player, opponent);
      if (res) {
        // Prefer limiting opponent mobility
        const oppMob = popcount(legalMoves(res.opponent, res.player));
        score -= oppMob * 14;
      }
      return { sq, score };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored.map((s) => s.sq);
  }

  _shouldAbort() {
    if (this.aborted) return true;
    if (this.timeLimit > 0 && (this.nodes & 2047) === 0) {
      if (performance.now() - this.startTime > this.timeLimit) {
        this.aborted = true;
        return true;
      }
    }
    return false;
  }

  // Exact endgame solver returning exact disc difference (player - opponent)
  _solveEndgame(player, opponent, alpha, beta, passed) {
    this.nodes++;
    if (this._shouldAbort()) return 0;

    const empties = popcount(~(player | opponent) & FULL_MASK);
    if (empties === 0) {
      return popcount(player) - popcount(opponent);
    }

    // Fast path for 1 empty square
    if (empties === 1) {
      const emptySq = movesToArray(~(player | opponent) & FULL_MASK)[0];
      const res = applyMove(emptySq, player, opponent);
      if (res) {
        return popcount(res.player) - popcount(res.opponent);
      }
      const oppRes = applyMove(emptySq, opponent, player);
      if (oppRes) {
        return -(popcount(oppRes.player) - popcount(oppRes.opponent));
      }
      return popcount(player) - popcount(opponent);
    }

    const key = this._key(player, opponent);
    const entry = this.tt.get(key);
    let ttMove = -1;
    if (entry && entry.exact && entry.depth >= empties) {
      ttMove = entry.bestMove;
      if (entry.flag === TT_EXACT) return entry.value;
      if (entry.flag === TT_LOWER && entry.value > alpha) alpha = entry.value;
      else if (entry.flag === TT_UPPER && entry.value < beta) beta = entry.value;
      if (alpha >= beta) return entry.value;
    } else if (entry) {
      ttMove = entry.bestMove;
    }

    const movesBB = legalMoves(player, opponent);
    if (movesBB === 0n) {
      if (passed) {
        return popcount(player) - popcount(opponent);
      }
      return -this._solveEndgame(opponent, player, -beta, -alpha, true);
    }

    const moves = this._orderMoves(movesToArray(movesBB), player, opponent, ttMove);
    const origAlpha = alpha;
    let bestVal = -INF;
    let bestMove = moves[0];

    for (let i = 0; i < moves.length; i++) {
      const sq = moves[i];
      const res = applyMove(sq, player, opponent);
      const val = -this._solveEndgame(res.opponent, res.player, -beta, -alpha, false);
      if (this.aborted) return 0;
      if (val > bestVal) {
        bestVal = val;
        bestMove = sq;
      }
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
    }

    if (this.tt.size > TT_MAX_SIZE) this.tt.clear();
    let flag = TT_EXACT;
    if (bestVal <= origAlpha) flag = TT_UPPER;
    else if (bestVal >= beta) flag = TT_LOWER;
    this.tt.set(key, { value: bestVal, depth: empties, flag, bestMove, exact: true });

    return bestVal;
  }

  _negamax(player, opponent, depth, alpha, beta, passed) {
    this.nodes++;
    if (this._shouldAbort()) return 0;

    if (depth <= 0) {
      return evaluate(player, opponent);
    }

    const key = this._key(player, opponent);
    const entry = this.tt.get(key);
    let ttMove = -1;
    if (entry && !entry.exact && entry.depth >= depth) {
      ttMove = entry.bestMove;
      if (entry.flag === TT_EXACT) return entry.value;
      if (entry.flag === TT_LOWER && entry.value > alpha) alpha = entry.value;
      else if (entry.flag === TT_UPPER && entry.value < beta) beta = entry.value;
      if (alpha >= beta) return entry.value;
    } else if (entry) {
      ttMove = entry.bestMove;
    }

    const movesBB = legalMoves(player, opponent);
    if (movesBB === 0n) {
      if (passed) {
        const diff = popcount(player) - popcount(opponent);
        if (diff > 0) return 10000 + diff * 100;
        if (diff < 0) return -10000 + diff * 100;
        return 0;
      }
      return -this._negamax(opponent, player, depth, -beta, -alpha, true);
    }

    const moves = this._orderMoves(movesToArray(movesBB), player, opponent, ttMove);
    const origAlpha = alpha;
    let bestVal = -INF;
    let bestMove = moves[0];

    for (let i = 0; i < moves.length; i++) {
      const sq = moves[i];
      const res = applyMove(sq, player, opponent);
      const val = -this._negamax(res.opponent, res.player, depth - 1, -beta, -alpha, false);
      if (this.aborted) return 0;
      if (val > bestVal) {
        bestVal = val;
        bestMove = sq;
      }
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
    }

    if (this.tt.size > TT_MAX_SIZE) this.tt.clear();
    let flag = TT_EXACT;
    if (bestVal <= origAlpha) flag = TT_UPPER;
    else if (bestVal >= beta) flag = TT_LOWER;
    this.tt.set(key, { value: bestVal, depth, flag, bestMove, exact: false });

    return bestVal;
  }

  // Analyze all legal moves at a position and return sorted candidates
  analyzePosition(player, opponent, options = {}) {
    const {
      midDepth = 6,
      exactThreshold = 12,
      timeLimitMs = 280,
    } = options;

    this.nodes = 0;
    this.timeLimit = timeLimitMs;
    this.startTime = performance.now();
    this.aborted = false;

    const empties = popcount(~(player | opponent) & FULL_MASK);
    const movesBB = legalMoves(player, opponent);
    const moves = movesToArray(movesBB);

    if (moves.length === 0) {
      return {
        bestMove: -1,
        bestScore: 0,
        discDiff: 0,
        isExact: empties === 0,
        depth: 0,
        nodes: 0,
        candidates: [],
      };
    }

    const useExact = empties <= exactThreshold;

    if (useExact) {
      const candidates = [];
      let bestMove = moves[0];
      let bestScore = -INF;
      const ordered = this._orderMoves(moves, player, opponent, -1);

      for (let i = 0; i < ordered.length; i++) {
        const sq = ordered[i];
        const res = applyMove(sq, player, opponent);
        const val = -this._solveEndgame(res.opponent, res.player, -64, 64, false);
        if (this.aborted) break;
        candidates.push({ sq, score: val, discDiff: val, isExact: true });
        if (val > bestScore) {
          bestScore = val;
          bestMove = sq;
        }
      }

      if (!this.aborted && candidates.length === ordered.length) {
        candidates.sort((a, b) => b.discDiff - a.discDiff);
        return {
          bestMove,
          bestScore,
          discDiff: bestScore,
          isExact: true,
          depth: empties,
          nodes: this.nodes,
          candidates,
        };
      }
      // Fall back to bounded midgame alpha-beta if exact solve timed out on mobile
      this.aborted = false;
      this.startTime = performance.now();
      this.timeLimit = Math.min(140, timeLimitMs);
    }

    // Iterative deepening for midgame
    let finalCandidates = moves.map((sq) => ({
      sq,
      score: 0,
      discDiff: 0,
      isExact: false,
    }));
    let completedDepth = 0;

    for (let d = 1; d <= midDepth; d++) {
      const iterCandidates = [];
      const ordered = this._orderMoves(moves, player, opponent, finalCandidates[0]?.sq ?? -1);
      let aborted = false;

      for (let i = 0; i < ordered.length; i++) {
        const sq = ordered[i];
        const res = applyMove(sq, player, opponent);
        const val = -this._negamax(res.opponent, res.player, d - 1, -INF, INF, false);
        if (this.aborted) {
          aborted = true;
          break;
        }
        iterCandidates.push({
          sq,
          score: val,
          discDiff: scoreToDiscDiff(val, false),
          isExact: false,
        });
      }

      if (!aborted) {
        iterCandidates.sort((a, b) => b.score - a.score);
        finalCandidates = iterCandidates;
        completedDepth = d;
      } else {
        break;
      }
    }

    const top = finalCandidates[0];
    return {
      bestMove: top.sq,
      bestScore: top.score,
      discDiff: top.discDiff,
      isExact: false,
      depth: completedDepth,
      nodes: this.nodes,
      candidates: finalCandidates,
    };
  }
}
