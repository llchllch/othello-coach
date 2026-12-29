// Web Worker running Othello bitboard engine off the main UI thread.
import { OthelloEngine } from './engine.js';
import { analyzeGameWithEngine } from './analyzer.js';

const engine = new OthelloEngine();

self.onmessage = (event) => {
  const { type, payload, requestId } = event.data;

  try {
    if (type === 'ANALYZE_GAME') {
      const { game, mode } = payload;
      const result = analyzeGameWithEngine(game, engine, mode || 'fast', (progress) => {
        self.postMessage({
          type: 'PROGRESS',
          requestId,
          payload: progress,
        });
      });
      self.postMessage({
        type: 'RESULT',
        requestId,
        payload: result,
      });
    } else if (type === 'ANALYZE_POSITION') {
      const { blackHex, whiteHex, mover, mode } = payload;
      const black = BigInt(`0x${blackHex}`);
      const white = BigInt(`0x${whiteHex}`);
      const p = mover === 1 ? black : white;
      const o = mover === 1 ? white : black;
      const opts =
        mode === 'deep'
          ? { midDepth: 6, exactThreshold: 14, timeLimitMs: 600 }
          : { midDepth: 4, exactThreshold: 10, timeLimitMs: 180 };
      const res = engine.analyzePosition(p, o, opts);
      self.postMessage({
        type: 'RESULT',
        requestId,
        payload: res,
      });
    }
  } catch (err) {
    self.postMessage({
      type: 'ERROR',
      requestId,
      error: err?.message || 'Engine error',
    });
  }
};
