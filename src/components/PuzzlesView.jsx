import React, { useMemo, useState } from 'react';
import {
  Target,
  CheckCircle2,
  XCircle,
  Eye,
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
} from 'lucide-react';
import Board from './Board.jsx';
import CoachLessonCard from './CoachLessonCard.jsx';
import { BLACK, WHITE, legalMoves, sqToCoord } from '../engine/bitboard.js';
import {
  explainMoveComparison,
  computeAllMoveEvalsAndLine,
} from '../engine/coachExplain.js';

export default function PuzzlesView({ puzzles, onAnswerPuzzle, onNavigate }) {
  const [selectedId, setSelectedId] = useState(null);
  const [feedback, setFeedback] = useState(null); // { solved, playedSq }
  const [reveal, setReveal] = useState(false);
  const [boardView, setBoardView] = useState('start'); // 'start' | 'wrong' | 'best'
  const [lineStep, setLineStep] = useState(0);

  const duePuzzles = useMemo(
    () =>
      [...puzzles].sort((a, b) => (a.dueAt || 0) - (b.dueAt || 0) || (b.loss || 0) - (a.loss || 0)),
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
  const showLesson = Boolean(feedback) || reveal;

  // Validate activePuzzle.bestSq against actual legal moves so old saved Sensei-transposed puzzles never become impossible!
  const validatedBest = useMemo(() => {
    if (!activePuzzle) return { sq: -1, coord: '', repaired: false };
    const black = BigInt(`0x${activePuzzle.blackHex}`);
    const white = BigInt(`0x${activePuzzle.whiteHex}`);
    const mover = activePuzzle.playerColor === 'B' ? BLACK : WHITE;
    const legBB = legalMoves(mover === BLACK ? black : white, mover === BLACK ? white : black);
    const savedLegal =
      activePuzzle.bestSq >= 0 && (legBB & (1n << BigInt(activePuzzle.bestSq))) !== 0n;
    if (savedLegal) {
      return { sq: activePuzzle.bestSq, coord: sqToCoord(activePuzzle.bestSq), repaired: false };
    }
    // Auto-repair using bitboard engine
    const pack = computeAllMoveEvalsAndLine(black, white, mover, activePuzzle.wrongSq, -1);
    const top = pack.allOptions[0];
    if (top) {
      return { sq: top.sq, coord: top.coord, repaired: true };
    }
    return { sq: -1, coord: '', repaired: false };
  }, [activePuzzle]);

  const lesson = useMemo(() => {
    if (!activePuzzle || validatedBest.sq < 0) return null;
    const black = BigInt(`0x${activePuzzle.blackHex}`);
    const white = BigInt(`0x${activePuzzle.whiteHex}`);
    const mover = activePuzzle.playerColor === 'B' ? BLACK : WHITE;
    const compareWrongSq = feedback && !feedback.solved ? feedback.playedSq : activePuzzle.wrongSq;
    return explainMoveComparison(black, white, mover, compareWrongSq, validatedBest.sq);
  }, [activePuzzle, feedback, validatedBest.sq]);

  // Compute +/- scores for ALL legal options + playable follow-up lines when lesson is shown
  const evalPack = useMemo(() => {
    if (!activePuzzle || !showLesson || validatedBest.sq < 0) return null;
    const black = BigInt(`0x${activePuzzle.blackHex}`);
    const white = BigInt(`0x${activePuzzle.whiteHex}`);
    const mover = activePuzzle.playerColor === 'B' ? BLACK : WHITE;
    const compareWrongSq = feedback && !feedback.solved ? feedback.playedSq : activePuzzle.wrongSq;
    return computeAllMoveEvalsAndLine(black, white, mover, compareWrongSq, validatedBest.sq);
  }, [activePuzzle, showLesson, feedback, validatedBest.sq]);

  if (!activePuzzle) {
    return (
      <section className="surface empty-state">
        <Target size={32} color="var(--accent)" style={{ margin: '0 auto' }} />
        <h3>No blunder puzzles yet</h3>
        <p>
          Analyze any game in <strong>Review</strong> and your real mistakes & blunders will automatically become spaced-repetition drills with full teacher explanations here.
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

  // Choose which board state to display
  const activeLine =
    boardView === 'best'
      ? evalPack?.bestLine || []
      : boardView === 'wrong'
        ? evalPack?.wrongLine || []
        : [];
  const clampedStep = Math.max(0, Math.min(activeLine.length - 1, lineStep));
  const stepObj = activeLine[clampedStep] || null;

  let displayBlack = black;
  let displayWhite = white;
  let displayLegal = legalMoves(mover === BLACK ? black : white, mover === BLACK ? white : black);
  let displayLast = -1;
  let displayFlipped = 0n;
  let bestHighlight = -1;
  let wrongHighlight = -1;
  let candidateEvals = null;

  if (showLesson && boardView !== 'start' && stepObj) {
    displayBlack = stepObj.black;
    displayWhite = stepObj.white;
    const nextMover = -stepObj.mover;
    displayLegal = legalMoves(
      nextMover === BLACK ? displayBlack : displayWhite,
      nextMover === BLACK ? displayWhite : displayBlack
    );
    displayLast = stepObj.sq;
    displayFlipped = stepObj.flippedBB;
    if (clampedStep === 0) {
      if (boardView === 'best') bestHighlight = stepObj.sq;
      else wrongHighlight = stepObj.sq;
    }
  } else {
    wrongHighlight = feedback && !feedback.solved ? feedback.playedSq : reveal ? activePuzzle.wrongSq : -1;
    bestHighlight = showLesson ? validatedBest.sq : -1;
    if (showLesson && evalPack?.allOptions) {
      candidateEvals = evalPack.allOptions.map((o) => ({ sq: o.sq, discDiff: o.discDiff }));
    }
  }

  const handleSquareClick = (sq) => {
    if (feedback || !activePuzzle) return;
    const solved = sq === validatedBest.sq;
    // Pin this puzzle so re-sorting duePuzzles after updating dueAt never jumps to the next puzzle
    setSelectedId(activePuzzle.id);
    setFeedback({ solved, playedSq: sq });
    setBoardView('start');
    setLineStep(0);
    onAnswerPuzzle(activePuzzle, solved);
  };

  const resetForPuzzle = (id) => {
    setSelectedId(id);
    setFeedback(null);
    setReveal(false);
    setBoardView('start');
    setLineStep(0);
  };

  const handleRetry = () => {
    setSelectedId(activePuzzle.id);
    setFeedback(null);
    setReveal(false);
    setBoardView('start');
    setLineStep(0);
  };

  const handlePrev = () => {
    const idx = duePuzzles.findIndex((p) => p.id === activePuzzle.id);
    const prev = duePuzzles[(idx - 1 + duePuzzles.length) % duePuzzles.length];
    resetForPuzzle(prev ? prev.id : null);
  };

  const handleNext = () => {
    const idx = duePuzzles.findIndex((p) => p.id === activePuzzle.id);
    const next = duePuzzles[(idx + 1) % duePuzzles.length];
    resetForPuzzle(next ? next.id : null);
  };

  const handleSelectLineStep = (which, idx) => {
    setBoardView(which);
    setLineStep(idx);
  };

  return (
    <>
      <div className="flex-between">
        <div>
          <h1 style={{ fontSize: 19, margin: 0, letterSpacing: '-0.02em' }}>Coaching Drills</h1>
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
          In your real game you played <strong className="mono">{activePuzzle.wrongCoord}</strong>. Tap a better move — then view <strong>+/- scores for every option</strong> and step through how both lines develop.
        </p>

        {showLesson && (
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 10 }}>
            <div className="segmented" role="tablist" aria-label="Compare board positions">
              <button
                type="button"
                className={`seg-btn ${boardView === 'start' ? 'active' : ''}`}
                onClick={() => {
                  setBoardView('start');
                  setLineStep(0);
                }}
              >
                All +/-
              </button>
              <button
                type="button"
                className={`seg-btn ${boardView === 'best' ? 'active' : ''}`}
                onClick={() => {
                  setBoardView('best');
                  setLineStep(0);
                }}
              >
                Best Line ({validatedBest.coord})
              </button>
              <button
                type="button"
                className={`seg-btn ${boardView === 'wrong' ? 'active' : ''}`}
                onClick={() => {
                  setBoardView('wrong');
                  setLineStep(0);
                }}
              >
                After {lesson?.wrong?.coord || activePuzzle.wrongCoord}
              </button>
            </div>
          </div>
        )}

        <Board
          black={displayBlack}
          white={displayWhite}
          legalBB={displayLegal}
          lastMoveSq={displayLast}
          flippedBB={displayFlipped}
          bestMoveSq={bestHighlight}
          wrongMoveSq={wrongHighlight}
          candidateEvals={candidateEvals}
          showLegal={true}
          onSquareClick={feedback || boardView !== 'start' ? null : handleSquareClick}
        />

        {/* Interactive follow-up line stepper */}
        {showLesson && boardView !== 'start' && activeLine.length > 0 && stepObj && (
          <div className="banner" style={{ marginTop: 10 }}>
            <div className="flex-between" style={{ marginBottom: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>
                {boardView === 'best' ? 'Best Continuation' : 'After Your Move'} · Step {clampedStep + 1}/{activeLine.length}
              </span>
              <span className="mono" style={{ fontSize: 12, color: boardView === 'best' ? 'var(--accent)' : 'var(--tag-blunder)' }}>
                {stepObj.mover === BLACK ? 'Black' : 'White'}: {stepObj.coord}
              </span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>{stepObj.note}</div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setLineStep(0)}
                disabled={clampedStep === 0}
                aria-label="Reset line"
              >
                <RotateCcw size={13} />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setLineStep((s) => Math.max(0, s - 1))}
                disabled={clampedStep === 0}
              >
                <ChevronLeft size={14} /> Prev
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => setLineStep((s) => Math.min(activeLine.length - 1, s + 1))}
                disabled={clampedStep >= activeLine.length - 1}
              >
                Next Move <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}

        {feedback && (
          <div className={`banner ${feedback.solved ? 'success' : 'error'}`} style={{ marginTop: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 600, marginBottom: 3 }}>
              {feedback.solved ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
              {feedback.solved
                ? `Nailed it! ${validatedBest.coord} is the top move.`
                : `You tried ${sqToCoord(feedback.playedSq)}. Best was ${validatedBest.coord}.`}
            </div>
            <div style={{ fontSize: 12 }}>
              {feedback.solved
                ? `Moved to Box ${Math.min(5, (activePuzzle.box || 1) + 1)}. Tap "Best Line (${validatedBest.coord})" above to step through how it develops.`
                : `Kept in Box 1 so you'll practice it again soon. Compare both lines and read the Coach Breakdown below, or tap Reset to retry.`}
            </div>
          </div>
        )}

        <div className="gap-sm" style={{ marginTop: 12 }}>
          <button
            type="button"
            className="btn btn-icon"
            onClick={handlePrev}
            disabled={duePuzzles.length <= 1}
            aria-label="Previous puzzle"
            title="Previous puzzle"
          >
            <ArrowLeft size={15} />
          </button>
          {feedback ? (
            <button type="button" className="btn" onClick={handleRetry} style={{ flex: 1 }}>
              <RotateCcw size={14} /> Reset & Retry
            </button>
          ) : (
            <button
              type="button"
              className="btn"
              style={{ flex: 1 }}
              onClick={() => {
                setSelectedId(activePuzzle.id);
                setReveal((r) => !r);
                setBoardView('start');
                setLineStep(0);
              }}
            >
              <Eye size={14} /> {reveal ? 'Hide Lesson' : 'Show +/- & Explain'}
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={handleNext} disabled={duePuzzles.length <= 1}>
            Next <ArrowRight size={14} />
          </button>
        </div>
      </section>

      {/* Full Teacher-Style Coaching Breakdown */}
      {showLesson && lesson && (
        <CoachLessonCard
          lesson={lesson}
          loss={activePuzzle.loss}
          allOptions={evalPack?.allOptions || null}
          bestLine={evalPack?.bestLine || null}
          wrongLine={evalPack?.wrongLine || null}
          onSelectLineStep={handleSelectLineStep}
        />
      )}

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
              onClick={() => resetForPuzzle(p.id)}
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
