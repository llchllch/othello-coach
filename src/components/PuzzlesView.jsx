import React, { useMemo, useState } from 'react';
import { Target, CheckCircle2, XCircle, Eye, ArrowRight } from 'lucide-react';
import Board from './Board.jsx';
import LessonPanel from './LessonPanel.jsx';
import { BLACK, WHITE, legalMoves, sqToCoord } from '../engine/bitboard.js';

export default function PuzzlesView({ puzzles, onAnswerPuzzle, onNavigate }) {
  const [selectedId, setSelectedId] = useState(null);
  const [feedback, setFeedback] = useState(null); // { solved, playedSq }
  const [reveal, setReveal] = useState(false);

  const duePuzzles = useMemo(
    () =>
      [...puzzles]
        .sort((a, b) => (a.dueAt || 0) - (b.dueAt || 0) || (b.loss || 0) - (a.loss || 0)),
    [puzzles]
  );

  const activePuzzle = useMemo(() => {
    if (selectedId) {
      const found = duePuzzles.find((p) => p.id === selectedId);
      if (found) return found;
    }
    return duePuzzles[0] || null;
  }, [duePuzzles, selectedId]);

  const dueCount = puzzles.filter((p) => (p.dueAt || 0) <= Date.now()).length;

  if (!activePuzzle) {
    return (
      <section className="surface empty-state">
        <Target size={32} color="var(--accent)" style={{ margin: '0 auto' }} />
        <h3>No blunder puzzles yet</h3>
        <p>
          Analyze any game in <strong>Review</strong> and your real mistakes & blunders will automatically become spaced-repetition drills here.
        </p>
        <button type="button" className="btn btn-primary" onClick={() => onNavigate('review')}>
          Go to Game Review
        </button>
      </section>
    );
  }

  const black = BigInt(`0x${activePuzzle.blackHex}`);
  const white = BigInt(`0x${activePuzzle.whiteHex}`);
  const mover = activePuzzle.playerColor === 'B' ? BLACK : WHITE;
  const legBB = legalMoves(mover === BLACK ? black : white, mover === BLACK ? white : black);

  const handleSquareClick = (sq) => {
    if (feedback) return;
    const solved = sq === activePuzzle.bestSq;
    setFeedback({ solved, playedSq: sq });
    onAnswerPuzzle(activePuzzle, solved);
  };

  const handleNext = () => {
    const idx = duePuzzles.findIndex((p) => p.id === activePuzzle.id);
    const next = duePuzzles[(idx + 1) % duePuzzles.length];
    setSelectedId(next ? next.id : null);
    setFeedback(null);
    setReveal(false);
  };

  const wrongHighlight = feedback && !feedback.solved ? feedback.playedSq : reveal ? activePuzzle.wrongSq : -1;
  const bestHighlight = feedback?.solved || reveal ? activePuzzle.bestSq : -1;

  return (
    <>
      <div className="flex-between">
        <div>
          <h1 style={{ fontSize: 19, margin: 0, letterSpacing: '-0.02em' }}>Blunder Drills</h1>
          <p className="section-sub">
            {dueCount} due · {puzzles.length} total from your games
          </p>
        </div>
        <span className="pill pill-muted mono">Box {activePuzzle.box || 1}/5</span>
      </div>

      <section className="surface" style={{ padding: 14 }}>
        <div className="flex-between" style={{ marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className={`disc-badge ${activePuzzle.playerColor}`} />
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                Play as {activePuzzle.playerColor === 'B' ? 'Black' : 'White'}
              </div>
              <div className="section-sub">
                vs {activePuzzle.opponent} · {activePuzzle.openingName} · Ply {activePuzzle.ply}
              </div>
            </div>
          </div>
          <span className="pill pill-blunder mono">-{activePuzzle.loss} discs</span>
        </div>

        <p className="habit-body" style={{ marginBottom: 10 }}>
          In your real game you played <strong className="mono">{activePuzzle.wrongCoord}</strong>. Tap a better move on the board.
          {activePuzzle.themes?.length > 0 && ` Focus: ${activePuzzle.themes.join(', ')}.`}
        </p>

        <Board
          black={black}
          white={white}
          legalBB={legBB}
          bestMoveSq={bestHighlight}
          wrongMoveSq={wrongHighlight}
          showLegal={!feedback}
          onSquareClick={feedback ? null : handleSquareClick}
        />

        {feedback && (
          <div className={`banner ${feedback.solved ? 'success' : 'error'}`} style={{ marginTop: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 600, marginBottom: 3 }}>
              {feedback.solved ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
              {feedback.solved
                ? `Nailed it! ${activePuzzle.bestCoord} is the engine's top move.`
                : `You played ${sqToCoord(feedback.playedSq)}. Best was ${activePuzzle.bestCoord}.`}
            </div>
            <div style={{ fontSize: 12 }}>
              {feedback.solved
                ? `Moved to spaced-repetition Box ${Math.min(5, (activePuzzle.box || 1) + 1)}.`
                : `This puzzle stays in Box 1 so you'll see it again soon.`}
            </div>
          </div>
        )}

                {(feedback || reveal) && (
          <LessonPanel
            key={activePuzzle.id}
            black={black}
            white={white}
            isBlack={mover === BLACK}
            playedSq={activePuzzle.wrongSq}
            bestSq={activePuzzle.bestSq}
          />
        )}
        <div className="gap-sm" style={{ marginTop: 12 }}>
          {!feedback && (
            <button type="button" className="btn" onClick={() => setReveal((r) => !r)}>
              <Eye size={14} /> {reveal ? 'Hide Hint' : 'Reveal Best Move'}
            </button>
          )}
          <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={handleNext}>
            Next Puzzle <ArrowRight size={14} />
          </button>
        </div>
      </section>

      {/* Queue Preview */}
      <section className="surface" style={{ padding: 12 }}>
        <div className="section-head" style={{ marginBottom: 8 }}>
          <h2 className="section-title">Drill Queue</h2>
        </div>
        <div className="game-list">
          {duePuzzles.slice(0, 6).map((p) => (
            <button
              key={p.id}
              type="button"
              className={`game-row ${p.id === activePuzzle.id ? 'selected' : ''}`}
              onClick={() => {
                setSelectedId(p.id);
                setFeedback(null);
                setReveal(false);
              }}
            >
              <div className="game-meta">
                <span className={`disc-badge ${p.playerColor}`} />
                <div>
                  <div className="game-title">
                    {p.openingName} · Ply {p.ply}
                  </div>
                  <div className="game-sub">
                    <span>Missed {p.wrongCoord}</span>
                    <span>·</span>
                    <span>Box {p.box || 1}/5</span>
                  </div>
                </div>
              </div>
              <span className="pill pill-blunder mono">-{p.loss}</span>
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
