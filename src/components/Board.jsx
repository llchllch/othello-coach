import React from 'react';
import { BLACK, WHITE, bitboardToBoard, movesToArray } from '../engine/bitboard.js';

const FILES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'];

export default function Board({
  black,
  white,
  legalBB = 0n,
  lastMoveSq = -1,
  flippedBB = 0n,
  bestMoveSq = -1,
  wrongMoveSq = -1,
  showLegal = true,
  candidateEvals = null,
  onSquareClick = null,
}) {
  const board = bitboardToBoard(black, white);
  const legalSet = new Set(showLegal ? movesToArray(legalBB) : []);
  const evalMap = new Map();
  if (candidateEvals) {
    for (const c of candidateEvals) {
      evalMap.set(c.sq, c.discDiff);
    }
  }

  return (
    <div className="board-wrap" role="grid" aria-label="Othello 8x8 board">
      <div className="board-files">
        <span />
        {FILES.map((f) => (
          <span key={f}>{f}</span>
        ))}
      </div>
      <div className="board-body">
        <div className="board-ranks">
          {RANKS.map((r) => (
            <span key={r}>{r}</span>
          ))}
        </div>
        <div className="board-grid">
          {Array.from({ length: 64 }, (_, sq) => {
            const r = sq >> 3;
            const c = sq & 7;
            const piece = board[sq];
            const isAlt = (r + c) % 2 === 1;
            const isLegal = legalSet.has(sq);
            const isLast = sq === lastMoveSq;
            const isFlipped = (flippedBB & (1n << BigInt(sq))) !== 0n;
            const isBest = sq === bestMoveSq;
            const isWrong = sq === wrongMoveSq;
            const isInteractive = Boolean(onSquareClick) && isLegal;
            const candEval = evalMap.has(sq) ? evalMap.get(sq) : null;

            const cls = [
              'board-cell',
              isAlt ? 'alt' : '',
              isInteractive ? 'interactive' : '',
              isBest ? 'highlight-best' : '',
              isWrong ? 'highlight-wrong' : '',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <button
                key={sq}
                type="button"
                className={cls}
                onClick={() => isInteractive && onSquareClick(sq)}
                aria-label={`${FILES[c]}${RANKS[r]}${piece === BLACK ? ' Black' : piece === WHITE ? ' White' : isLegal ? ' Legal move' : ' Empty'}`}
                disabled={!isInteractive}
              >
                {piece !== 0 && (
                  <div className={`disc ${piece === BLACK ? 'B' : 'W'} ${isFlipped ? 'flipped' : ''}`} />
                )}
                {piece !== 0 && isLast && <span className="last-dot" />}
                {piece === 0 && isLegal && candEval !== null && (
                  <span className="eval-chip-sq">
                    {candEval > 0 ? `+${Math.round(candEval)}` : Math.round(candEval)}
                  </span>
                )}
                {piece === 0 && isLegal && candEval === null && (
                  <span className={`legal-dot ${isBest ? 'best' : ''}`} />
                )}
                {piece === 0 && !isLegal && isBest && <span className="legal-dot best" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
