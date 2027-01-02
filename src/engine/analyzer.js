// Converts engine evaluations into accuracy %, Best/Inaccuracy/Mistake/Blunder tags,
// positional themes, opening analysis, and actionable blunder puzzles.

import {
  BLACK,
  WHITE,
  sqToCoord,
  replayGame,
  detectMoveThemes,
} from './bitboard.js';
import { identifyOpening, getBookTip } from './openings.js';

export function classifyLoss(loss) {
  if (loss <= 0.5) return 'best';
  if (loss <= 2.0) return 'good';
  if (loss <= 4.5) return 'inaccuracy';
  if (loss <= 9.0) return 'mistake';
  return 'blunder';
}

// Chess.com-style accuracy curve adapted to Othello disc-diff loss
export function lossToAccuracy(loss) {
  if (loss <= 0) return 100;
  const acc = 100 * Math.exp(-0.115 * loss);
  return Math.max(5, Math.min(100, acc));
}

export function analyzeGameWithEngine(game, engine, mode = 'fast', onProgress = null) {
  const states = replayGame(game.moves);
  const opening = identifyOpening(game.moves);
  const playerColor = game.playerColor === 'W' || game.playerColor === WHITE ? WHITE : BLACK;

  const opts =
    mode === 'deep'
      ? { midDepth: 6, exactThreshold: 11, timeLimitMs: 360 }
      : { midDepth: 5, exactThreshold: 10, timeLimitMs: 200 };

  const moveEvals = [];
  const evalCurve = [{ ply: 0, blackEval: 0, moveCoord: 'START', isExact: false }];

  const counts = { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
  const oppCounts = { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
  const playerLosses = [];
  const oppLosses = [];
  const puzzles = [];

  engine.clearTT();

  // Analyze each ply where a non-pass move was made
  for (let i = 1; i < states.length; i++) {
    const prev = states[i - 1];
    const curr = states[i];

    if (onProgress) {
      onProgress({
        current: i,
        total: states.length - 1,
        ply: i,
        moveCoord: curr.moveCoord,
      });
    }

    if (curr.moveSq < 0) {
      moveEvals.push({
        ply: i,
        mover: curr.mover,
        moveSq: -1,
        moveCoord: 'PA',
        bestSq: -1,
        bestCoord: 'PA',
        playedEval: evalCurve[evalCurve.length - 1].blackEval,
        bestEval: evalCurve[evalCurve.length - 1].blackEval,
        loss: 0,
        tag: 'best',
        isExact: false,
        themes: [],
        depth: 0,
      });
      continue;
    }

    const mover = curr.mover;
    const p = mover === BLACK ? prev.black : prev.white;
    const o = mover === BLACK ? prev.white : prev.black;

    const result = engine.analyzePosition(p, o, opts);
    const playedCand = result.candidates.find((c) => c.sq === curr.moveSq);
    const bestDiff = result.discDiff;
    const playedDiff = playedCand ? playedCand.discDiff : bestDiff;
    const loss = Math.max(0, Math.round((bestDiff - playedDiff) * 2) / 2);

    // Eval from Black's perspective for consistent eval graph
    const blackEvalAfter = mover === BLACK ? playedDiff : -playedDiff;
    const blackBestEval = mover === BLACK ? bestDiff : -bestDiff;
    const tag = classifyLoss(loss);
    const themes = detectMoveThemes(prev.black, prev.white, curr.moveSq, mover, result.bestMove);
    const isPlayer = mover === playerColor;

    if (isPlayer) {
      counts[tag]++;
      playerLosses.push(loss);
    } else {
      oppCounts[tag]++;
      oppLosses.push(loss);
    }

    const entry = {
      ply: i,
      mover,
      isPlayer,
      moveSq: curr.moveSq,
      moveCoord: curr.moveCoord,
      bestSq: result.bestMove,
      bestCoord: sqToCoord(result.bestMove),
      playedEval: blackEvalAfter,
      bestEval: blackBestEval,
      playedMoverEval: playedDiff,
      bestMoverEval: bestDiff,
      loss,
      tag,
      isExact: result.isExact,
      depth: result.depth,
      themes,
      empties: prev.empties,
      inBook: i <= opening.bookDepth,
      candidates: result.candidates.slice(0, 4).map((c) => ({
        sq: c.sq,
        coord: sqToCoord(c.sq),
        discDiff: c.discDiff,
      })),
    };

    moveEvals.push(entry);
    evalCurve.push({
      ply: i,
      blackEval: blackEvalAfter,
      moveCoord: curr.moveCoord,
      tag,
      isPlayer,
      isExact: result.isExact,
    });

    // Extract puzzle if user made a Mistake or Blunder in a winnable/competitive position
    // (skip positions where every legal move is already hopelessly negative)
    if (
      isPlayer &&
      (tag === 'mistake' || tag === 'blunder') &&
      bestDiff >= -2 &&
      result.bestMove >= 0 &&
      result.bestMove !== curr.moveSq
    ) {
      puzzles.push({
        id: `${game.id}-p${i}`,
        gameId: game.id,
        ply: i,
        opponent: game.opponent || 'Opponent',
        date: game.date,
        playerColor: playerColor === BLACK ? 'B' : 'W',
        blackHex: prev.black.toString(16),
        whiteHex: prev.white.toString(16),
        wrongSq: curr.moveSq,
        wrongCoord: curr.moveCoord,
        bestSq: result.bestMove,
        bestCoord: sqToCoord(result.bestMove),
        loss,
        bestMoverEval: bestDiff,
        playedMoverEval: playedDiff,
        themes,
        empties: prev.empties,
        openingName: opening.name,
        isExact: result.isExact,
        // Spaced repetition state
        box: 1,
        intervalDays: 0,
        dueAt: Date.now(),
        attempts: 0,
        solvedCount: 0,
      });
    }
  }

  const avgLoss =
    playerLosses.length > 0
      ? Math.round((playerLosses.reduce((a, b) => a + b, 0) / playerLosses.length) * 10) / 10
      : 0;

  const accuracy =
    playerLosses.length > 0
      ? Math.round(
          (playerLosses.reduce((sum, l) => sum + lossToAccuracy(l), 0) / playerLosses.length) * 10
        ) / 10
      : 100;

  const oppAccuracy =
    oppLosses.length > 0
      ? Math.round(
          (oppLosses.reduce((sum, l) => sum + lossToAccuracy(l), 0) / oppLosses.length) * 10
        ) / 10
      : 100;

  // Detect first notable error out of book
  const firstDeviation = moveEvals.find(
    (m) => m.isPlayer && !m.inBook && (m.tag === 'inaccuracy' || m.tag === 'mistake' || m.tag === 'blunder')
  );

  return {
    gameId: game.id,
    analyzedAt: Date.now(),
    mode,
    opening: {
      ...opening,
      tip: getBookTip(opening.family),
      firstDeviationPly: firstDeviation?.ply ?? null,
    },
    accuracy,
    oppAccuracy,
    avgLoss,
    counts,
    oppCounts,
    evalCurve,
    moveEvals,
    puzzles,
  };
}
