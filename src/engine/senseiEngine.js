// Adapter wrapping the Apache-2.0 Othello Sensei WebAssembly engine (public/sensei/).
// Runs pattern-based evaluation, opening book lookup, and continuous deepening right inside
// OthelloCoach — zero external app switching required on Android.

import { BLACK, WHITE, sqToCoord, replayGame, detectMoveThemes, legalMoves } from './bitboard.js';
import { identifyOpening, getBookTip } from './openings.js';
import { classifyLoss, lossToAccuracy } from './analyzer.js';

// Convert Sensei square index (0 = H8, 63 = A1, row-major) to our bitboard index (0 = A1, 63 = H8)
export function senseiIdxToOurSq(senseiIdx) {
  if (senseiIdx < 0 || senseiIdx > 63) return -1;
  return 63 - senseiIdx;
}

class SenseiEngineService {
  constructor() {
    this._mod = null;
    this._ptr = null;
    this._initPromise = null;
    this._status = 'idle'; // 'idle' | 'loading' | 'ready' | 'error'
    this._error = null;
    this._onUpdate = null;
    this._onSetBoard = null;
    this._params = {
      lower: -63,
      upper: 63,
      max_positions: 2000000n,
      max_time_first_eval: 0.12,
      max_time_next_evals: 0.35,
      max_time_analysis: 0.35,
      max_time_play: 0.5,
      error_play: 20.0,
      max_error_move_play: 6.0,
      n_threads: Math.max(1, Math.min(4, (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 2)),
      delta: 6.0,
      approx: false,
      use_book: true,
      reevaluate_during_analysis: false,
      thor_filters: {
        max_games: 100,
        start_year: 1900,
        end_year: 3000,
      },
      sensei_action: 0,
    };
  }

  get status() {
    return this._status;
  }

  get error() {
    return this._error;
  }

  isSupported() {
    return (
      typeof window !== 'undefined' &&
      typeof WebAssembly !== 'undefined' &&
      window.crossOriginIsolated === true
    );
  }

  async init(onStatus) {
    if (this._status === 'ready' && this._mod && this._ptr) return true;
    if (this._initPromise) return this._initPromise;

    this._initPromise = (async () => {
      if (!this.isSupported()) {
        this._status = 'error';
        this._error =
          'Sensei WASM requires cross-origin isolation (COOP/COEP headers) for multi-threaded SharedArrayBuffer. Reload the page or use HTTPS to activate it.';
        if (onStatus) onStatus({ status: 'error', message: this._error });
        return false;
      }

      this._status = 'loading';
      if (onStatus) onStatus({ status: 'loading', message: 'Loading Othello Sensei WASM engine & pattern weights (one-time cached)…' });

      try {
        // Attach global callbacks expected by Sensei's MAIN_THREAD_EM_ASM bindings
        window.onSetBoard = (data) => {
          if (this._onSetBoard) this._onSetBoard(data);
        };
        window.onUpdateAnnotations = (threadId, finished, move) => {
          if (this._onUpdate) this._onUpdate(threadId, finished, move);
        };
        window.onUpdateTimers = () => {};

        const senseiBase = new URL('./sensei/', window.location.href).href;
        const senseiModule = await import(/* @vite-ignore */ `${senseiBase}sensei_wasm_generated.js`);
        const factory = senseiModule.default || senseiModule;
        this._mod = await factory({
          locateFile: (file) => `${senseiBase}${file}`,
        });

        this._ptr = this._mod.mainInit(
          'assets/pattern_evaluator.dat',
          'assets/book',
          'assets/archive',
          '',
          'assets/xot'
        );

        this._params.sensei_action = this._mod.SenseiAction.Evaluates;
        this._mod.setEvaluateParams(this._ptr, this._params);
        this._mod.newGame(this._ptr);

        this._status = 'ready';
        this._error = null;
        if (onStatus) onStatus({ status: 'ready', message: 'Othello Sensei WASM Ready' });
        return true;
      } catch (err) {
        this._status = 'error';
        this._error = err?.message || 'Failed to load Othello Sensei WASM engine';
        this._initPromise = null;
        if (onStatus) onStatus({ status: 'error', message: this._error });
        return false;
      }
    })();

    return this._initPromise;
  }

  stop() {
    if (this._mod && this._ptr) {
      try {
        this._mod.stop(this._ptr);
      } catch {
        // ignore
      }
    }
  }

  // Evaluate a single position represented by the algebraic move sequence up to that ply
  evaluateSequenceOnce(seqStr, timeSec = 0.25) {
    return new Promise((resolve) => {
      if (!this._mod || !this._ptr) {
        resolve(null);
        return;
      }

      let settled = false;
      let latestChildren = [];
      let timer = null;

      const finish = () => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        this._onUpdate = null;
        try {
          this._mod.stop(this._ptr);
        } catch {
          // ignore
        }
        resolve(latestChildren);
      };

      this._onUpdate = (threadId, finished) => {
        if (settled) return;
        try {
          const children = this._mod.getChildrenEvaluations(this._ptr, threadId);
          if (children && children.length > 0) {
            latestChildren = children;
          }
        } catch {
          // ignore transient reads
        }
        if (finished && latestChildren.length > 0) {
          finish();
        }
      };

      this._params.max_time_first_eval = timeSec;
      this._params.max_time_next_evals = timeSec;
      this._params.sensei_action = this._mod.SenseiAction.Evaluates;
      try {
        this._mod.setEvaluateParams(this._ptr, this._params);
        if (!seqStr) {
          this._mod.newGame(this._ptr);
        } else {
          const ok = this._mod.pasteSequence(this._ptr, seqStr);
          if (!ok) {
            finish();
            return;
          }
        }
        this._mod.evaluate(this._ptr);
      } catch {
        finish();
        return;
      }

      // Hard safety timeout so a single move never stalls full-game analysis
      timer = setTimeout(finish, Math.max(450, Math.round(timeSec * 1000) + 350));
    });
  }

  async analyzeGame(game, options = {}) {
    const { timePerMoveSec = 0.22, onProgress = null, shouldCancel = () => false } = options;

    if (this._status !== 'ready') {
      const ok = await this.init();
      if (!ok) {
        throw new Error(this._error || 'Sensei engine unavailable');
      }
    }

    const states = replayGame(game.moves);
    const opening = identifyOpening(game.moves);
    const playerColor = game.playerColor === 'W' || game.playerColor === WHITE ? WHITE : BLACK;

    const moveEvals = [];
    const evalCurve = [{ ply: 0, blackEval: 0, moveCoord: 'START', isExact: false }];

    const counts = { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
    const oppCounts = { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
    const playerLosses = [];
    const oppLosses = [];
    const puzzles = [];

    // Build cumulative move string (without passes, since Sensei handles passes automatically)
    const playedSeqParts = [];

    for (let i = 1; i < states.length; i++) {
      if (shouldCancel()) {
        throw new Error('Cancelled');
      }

      const prev = states[i - 1];
      const curr = states[i];

      if (onProgress) {
        onProgress({
          current: i,
          total: states.length - 1,
          ply: i,
          moveCoord: curr.moveCoord,
          engine: 'Sensei WASM',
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

      const seqBefore = playedSeqParts.join('');
      const children = await this.evaluateSequenceOnce(seqBefore, timePerMoveSec);
      playedSeqParts.push(curr.moveCoord);

      const candidates = [];
      const curP = curr.mover === BLACK ? prev.black : prev.white;
      const curO = curr.mover === BLACK ? prev.white : prev.black;
      const curLegalBB = legalMoves(curP, curO);

      for (const child of children || []) {
        // Sensei child.eval is from the child's side to move -> negate for current mover
        const moverEval = Math.round(-child.eval * 10) / 10;
        const isExact = child.proof_number_lower === 0n && child.disproof_number_upper === 0n;
        const isBook = child.descendants_book > 0n;
        const numMoves = child.num_moves || (child.moves ? child.moves.length : 0);
        for (let j = 0; j < numMoves; j++) {
          const ourSq = senseiIdxToOurSq(child.moves[j]);
          if (ourSq >= 0 && (curLegalBB & (1n << BigInt(ourSq))) !== 0n) {
            candidates.push({
              sq: ourSq,
              coord: sqToCoord(ourSq),
              discDiff: moverEval,
              depth: child.depth || 0,
              isExact,
              isBook,
            });
          }
        }
      }

      candidates.sort((a, b) => b.discDiff - a.discDiff);

      const mover = curr.mover;
      const top = candidates[0] || {
        sq: curr.moveSq,
        coord: curr.moveCoord,
        discDiff: evalCurve[evalCurve.length - 1].blackEval * (mover === BLACK ? 1 : -1),
        depth: 0,
        isExact: false,
        isBook: false,
      };
      const playedCand = candidates.find((c) => c.sq === curr.moveSq);
      const bestDiff = top.discDiff;
      const playedDiff = playedCand ? playedCand.discDiff : bestDiff;
      const loss = Math.max(0, Math.round((bestDiff - playedDiff) * 2) / 2);

      const blackEvalAfter = mover === BLACK ? playedDiff : -playedDiff;
      const blackBestEval = mover === BLACK ? bestDiff : -bestDiff;
      const tag = classifyLoss(loss);
      const themes = detectMoveThemes(prev.black, prev.white, curr.moveSq, mover, top.sq);
      const isPlayer = mover === playerColor;

      if (isPlayer) {
        counts[tag]++;
        playerLosses.push(loss);
      } else {
        oppCounts[tag]++;
        oppLosses.push(loss);
      }

      moveEvals.push({
        ply: i,
        mover,
        isPlayer,
        moveSq: curr.moveSq,
        moveCoord: curr.moveCoord,
        bestSq: top.sq,
        bestCoord: top.coord,
        playedEval: blackEvalAfter,
        bestEval: blackBestEval,
        playedMoverEval: playedDiff,
        bestMoverEval: bestDiff,
        loss,
        tag,
        isExact: top.isExact,
        isBook: top.isBook,
        depth: top.depth,
        themes,
        empties: prev.empties,
        inBook: top.isBook || i <= opening.bookDepth,
        candidates: candidates.slice(0, 5),
      });

      evalCurve.push({
        ply: i,
        blackEval: blackEvalAfter,
        moveCoord: curr.moveCoord,
        tag,
        isPlayer,
        isExact: top.isExact,
      });

      // Focus drills on winnable/turning-point positions where a positive or close line still exists
      if (
        isPlayer &&
        (tag === 'mistake' || tag === 'blunder') &&
        bestDiff >= -2 &&
        top.sq >= 0 &&
        top.sq !== curr.moveSq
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
          bestSq: top.sq,
          bestCoord: top.coord,
          loss,
          bestMoverEval: bestDiff,
          playedMoverEval: playedDiff,
          themes,
          empties: prev.empties,
          openingName: opening.name,
          isExact: top.isExact,
          source: 'sensei',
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

    const firstDeviation = moveEvals.find(
      (m) => m.isPlayer && !m.inBook && (m.tag === 'inaccuracy' || m.tag === 'mistake' || m.tag === 'blunder')
    );

    return {
      gameId: game.id,
      analyzedAt: Date.now(),
      mode: 'sensei',
      engineName: 'Othello Sensei WASM',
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
}

export const senseiEngine = new SenseiEngineService();
