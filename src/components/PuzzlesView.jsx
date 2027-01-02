import React, { useMemo, useState, useEffect } from 'react';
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
  Sparkles,
} from 'lucide-react';
import Board from './Board.jsx';
import CoachLessonCard from './CoachLessonCard.jsx';
import { BLACK, WHITE, legalMoves, sqToCoord } from '../engine/bitboard.js';
import {
  explainMoveComparison,
  computeAllMoveEvalsAndLine,
  formatSignedDiff,
} from '../engine/coachExplain.js';
import { computePositionalThemes } from '../utils/coaching.js';

const THEME_FILTERS = [
  { id: 'recommended', label: 'For You' },
  { id: 'all', label: 'All' },
  { id: 'mobility', label: 'Mobility' },
  { id: 'x-square', label: 'X-Squares' },
  { id: 'c-square', label: 'C-Squares' },
  { id: 'corner', label: 'Corners' },
  { id: 'frontier', label: 'Frontier' },
  { id: 'quiet-move', label: 'Quiet' },
  { id: 'edge', label: 'Edge' },
  { id: 'parity', label: 'Parity' },
];

export default function PuzzlesView({
  puzzles,
  games = [],
  analysisMap = {},
  onAnswerPuzzle,
  onNavigate,
}) {
  const [source, setSource] = useState('mine'); // 'mine' | 'bank'
  const [winnableOnly, setWinnableOnly] = useState(true);
  const [themeFilter, setThemeFilter] = useState('recommended');

  const [bankPuzzles, setBankPuzzles] = useState([]);
  const [bankStatus, setBankStatus] = useState('idle'); // 'idle' | 'loading' | 'ready' | 'error'
  const [bankSolvedIds, setBankSolvedIds] = useState(() => {
    try {
      const raw = localStorage.getItem('othellocoach_bank_progress');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const [selectedId, setSelectedId] = useState(null);
  const [feedback, setFeedback] = useState(null); // { solved, playedSq }
  const [reveal, setReveal] = useState(false);
  const [boardView, setBoardView] = useState('start'); // 'start' | 'wrong' | 'best'
  const [lineStep, setLineStep] = useState(0);

  // Lazy-load the 1,000-puzzle bank only when user opens "1,000 Drills"
  useEffect(() => {
    if (source !== 'bank' || bankStatus !== 'idle') return;
    let active = true;
    setBankStatus('loading');
    const url = new URL('./puzzles/bank.json', window.location.href).href;
    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        setBankPuzzles(Array.isArray(data) ? data : []);
        setBankStatus('ready');
      })
      .catch(() => {
        if (!active) return;
        setBankStatus('error');
      });
    return () => {
      active = false;
    };
  }, [source, bankStatus]);

  // Identify user's weakest blunder themes from their real analyzed games
  const weakThemes = useMemo(() => {
    const stats = computePositionalThemes(games, analysisMap);
    const ranked = stats.filter((s) => s.errors > 0).map((s) => s.key);
    return ranked.length > 0 ? ranked.slice(0, 3) : ['mobility', 'x-square', 'parity'];
  }, [games, analysisMap]);

  // Filter & order active queue
  const queue = useMemo(() => {
    if (source === 'mine') {
      const base = winnableOnly
        ? puzzles.filter((p) => typeof p.bestMoverEval !== 'number' || p.bestMoverEval >= -2)
        : puzzles;
      return [...base].sort((a, b) => (a.dueAt || 0) - (b.dueAt || 0) || (b.loss || 0) - (a.loss || 0));
    }

    let list = bankPuzzles;
    if (themeFilter === 'recommended') {
      const set = new Set(weakThemes);
      const matched = list.filter((p) => p.themes?.some((t) => set.has(t)));
      list = matched.length > 0 ? matched : list;
    } else if (themeFilter !== 'all') {
      list = list.filter((p) => p.themes?.includes(themeFilter));
    }
    return list;
  }, [source, puzzles, winnableOnly, bankPuzzles, themeFilter, weakThemes]);

  const activePuzzle = useMemo(() => {
    if (selectedId) {
      const found = queue.find((p) => p.id === selectedId);
      if (found) return found;
    }
    if (source === 'bank') {
      // First unsolved puzzle in filtered bank
      return queue.find((p) => !bankSolvedIds[p.id]) || queue[0] || null;
    }
    return queue[0] || null;
  }, [queue, selectedId, source, bankSolvedIds]);

  const dueCount = puzzles.filter(
    (p) => (p.dueAt || 0) <= Date.now() && (!winnableOnly || typeof p.bestMoverEval !== 'number' || p.bestMoverEval >= -2)
  ).length;
  const hiddenNegativeCount = puzzles.filter(
    (p) => typeof p.bestMoverEval === 'number' && p.bestMoverEval < -2
  ).length;
  const bankSolvedCount = Object.values(bankSolvedIds).filter(Boolean).length;

  const showLesson = Boolean(feedback) || reveal;

  // Validate activePuzzle.bestSq against actual legal moves so old saved Sensei-transposed puzzles never become impossible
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

  const evalPack = useMemo(() => {
    if (!activePuzzle || !showLesson || validatedBest.sq < 0) return null;
    const black = BigInt(`0x${activePuzzle.blackHex}`);
    const white = BigInt(`0x${activePuzzle.whiteHex}`);
    const mover = activePuzzle.playerColor === 'B' ? BLACK : WHITE;
    const compareWrongSq = feedback && !feedback.solved ? feedback.playedSq : activePuzzle.wrongSq;
    return computeAllMoveEvalsAndLine(black, white, mover, compareWrongSq, validatedBest.sq);
  }, [activePuzzle, showLesson, feedback, validatedBest.sq]);

  const switchSource = (next) => {
    setSource(next);
    setSelectedId(null);
    setFeedback(null);
    setReveal(false);
    setBoardView('start');
    setLineStep(0);
  };

  const resetForPuzzle = (id) => {
    setSelectedId(id);
    setFeedback(null);
    setReveal(false);
    setBoardView('start');
    setLineStep(0);
  };

  const handleRetry = () => {
    if (!activePuzzle) return;
    setSelectedId(activePuzzle.id);
    setFeedback(null);
    setReveal(false);
    setBoardView('start');
    setLineStep(0);
  };

  const handlePrev = () => {
    if (!activePuzzle || queue.length === 0) return;
    const idx = queue.findIndex((p) => p.id === activePuzzle.id);
    const prev = queue[(idx - 1 + queue.length) % queue.length];
    resetForPuzzle(prev ? prev.id : null);
  };

  const handleNext = () => {
    if (!activePuzzle || queue.length === 0) return;
    const idx = queue.findIndex((p) => p.id === activePuzzle.id);
    const next = queue[(idx + 1) % queue.length];
    resetForPuzzle(next ? next.id : null);
  };

  const handleSquareClick = (sq) => {
    if (feedback || !activePuzzle) return;
    const solved = sq === validatedBest.sq;
    setSelectedId(activePuzzle.id);
    setFeedback({ solved, playedSq: sq });
    setBoardView('start');
    setLineStep(0);
    if (source === 'mine') {
      onAnswerPuzzle(activePuzzle, solved);
    } else if (solved) {
      const next = { ...bankSolvedIds, [activePuzzle.id]: true };
      setBankSolvedIds(next);
      try {
        localStorage.setItem('othellocoach_bank_progress', JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
    }
  };

  const headerControls = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="flex-between">
        <div>
          <h1 style={{ fontSize: 19, margin: 0, letterSpacing: '-0.02em' }}>Coaching Drills</h1>
          <p className="section-sub">
            {source === 'mine'
              ? `${dueCount} due · ${queue.length} shown${winnableOnly && hiddenNegativeCount > 0 ? ` (${hiddenNegativeCount} hopeless skipped)` : ''}`
              : bankStatus === 'ready'
                ? `${bankSolvedCount}/${bankPuzzles.length} solved · ${queue.length} matching theme`
                : '1,000 themed winnable puzzles'}
          </p>
        </div>
        <div className="segmented" role="tablist" aria-label="Puzzle source">
          <button
            type="button"
            className={`seg-btn ${source === 'mine' ? 'active' : ''}`}
            onClick={() => switchSource('mine')}
          >
            My Games
          </button>
          <button
            type="button"
            className={`seg-btn ${source === 'bank' ? 'active' : ''}`}
            onClick={() => switchSource('bank')}
          >
            1,000 Drills
          </button>
        </div>
      </div>

      {source === 'mine' && (
        <div className="flex-between" style={{ fontSize: 12 }}>
          <span style={{ color: 'var(--text-muted)' }}>
            Focus only on positions with a winning/even line
          </span>
          <button
            type="button"
            className={`btn btn-sm ${winnableOnly ? 'btn-primary' : ''}`}
            onClick={() => {
              setWinnableOnly((v) => !v);
              setSelectedId(null);
              setFeedback(null);
              setReveal(false);
            }}
          >
            {winnableOnly ? 'Winnable Only: ON' : 'Showing All'}
          </button>
        </div>
      )}

      {source === 'bank' && (
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
          {THEME_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`seg-btn ${themeFilter === f.id ? 'active' : ''}`}
              style={{
                border: '1px solid var(--border)',
                whiteSpace: 'nowrap',
                background: themeFilter === f.id ? 'var(--accent-soft)' : 'var(--bg-elev)',
                color: themeFilter === f.id ? 'var(--accent)' : 'var(--text-muted)',
              }}
              onClick={() => {
                setThemeFilter(f.id);
                setSelectedId(null);
                setFeedback(null);
                setReveal(false);
                setBoardView('start');
                setLineStep(0);
              }}
            >
              {f.id === 'recommended' ? '★ For You' : f.label}
            </button>
          ))}
        </div>
      )}

      {source === 'bank' && themeFilter === 'recommended' && bankStatus === 'ready' && (
        <div className="banner info" style={{ padding: '7px 10px', fontSize: 11.5, display: 'flex', gap: 6, alignItems: 'center' }}>
          <Sparkles size={13} />
          <span>
            Matched to your top blunder themes: <strong>{weakThemes.join(', ')}</strong>
          </span>
        </div>
      )}
    </div>
  );

  if (source === 'bank' && bankStatus === 'loading') {
    return (
      <>
        {headerControls}
        <section className="surface empty-state">
          <h3>Loading 1,000 themed puzzles…</h3>
          <p>All verified winnable positions matching your blunder themes.</p>
        </section>
      </>
    );
  }

  if (source === 'bank' && bankStatus === 'error') {
    return (
      <>
        {headerControls}
        <section className="surface empty-state">
          <h3>Could not load puzzle bank</h3>
          <p>Check your connection and tap retry.</p>
          <button type="button" className="btn btn-primary" onClick={() => setBankStatus('idle')}>
            Retry Load
          </button>
        </section>
      </>
    );
  }

  if (!activePuzzle) {
    return (
      <>
        {headerControls}
        <section className="surface empty-state">
          <Target size={32} color="var(--accent)" style={{ margin: '0 auto' }} />
          <h3>
            {source === 'mine' && winnableOnly && puzzles.length > 0
              ? 'No winnable game blunders yet'
              : 'No blunder puzzles yet'}
          </h3>
          <p>
            {source === 'mine' && winnableOnly && puzzles.length > 0
              ? `Your ${puzzles.length} saved game puzzle(s) were all in already-lost negative positions. Try our 1,000 winnable themed drills or turn off "Winnable Only".`
              : 'Analyze any game in Review, or jump straight into the 1,000 winnable themed drills matched to your game.'}
          </p>
          <div className="gap-sm" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn btn-primary" onClick={() => switchSource('bank')}>
              Practice 1,000 Drills
            </button>
            {source === 'mine' && (
              <button type="button" className="btn" onClick={() => onNavigate('review')}>
                Go to Review
              </button>
            )}
          </div>
        </section>
      </>
    );
  }

  const black = BigInt(`0x${activePuzzle.blackHex}`);
  const white = BigInt(`0x${activePuzzle.whiteHex}`);
  const mover = activePuzzle.playerColor === 'B' ? BLACK : WHITE;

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

  const activeIndex = queue.findIndex((p) => p.id === activePuzzle.id);

  return (
    <>
      {headerControls}

      <section className="surface" style={{ padding: 14 }}>
        <div className="flex-between" style={{ marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className={`disc-badge ${activePuzzle.playerColor}`} />
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                Play as {activePuzzle.playerColor === 'B' ? 'Black' : 'White'}
                {source === 'bank' && (
                  <span style={{ color: 'var(--text-dim)', fontWeight: 500, fontSize: 12 }}>
                    {' '}· #{activeIndex + 1}/{queue.length}
                  </span>
                )}
              </div>
              <div className="section-sub">
                {source === 'bank' ? 'Training Bank' : `vs ${activePuzzle.opponent}`} · {activePuzzle.openingName} · Ply {activePuzzle.ply}
              </div>
            </div>
          </div>
          <span className="pill pill-best mono">
            Best {formatSignedDiff(activePuzzle.bestMoverEval ?? 0)}
          </span>
        </div>

        <p className="habit-body" style={{ marginBottom: 10 }}>
          {source === 'bank' ? (
            <>Find the winning/best move (avoid the trap <strong className="mono">{activePuzzle.wrongCoord}</strong>, which drops -{activePuzzle.loss}).</>
          ) : (
            <>In your real game you played <strong className="mono">{activePuzzle.wrongCoord}</strong>. Tap a better move to win/hold — then inspect <strong>+/- scores</strong> and follow-up lines.</>
          )}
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

        {showLesson && boardView !== 'start' && activeLine.length > 0 && stepObj && (
          <div className="banner" style={{ marginTop: 10 }}>
            <div className="flex-between" style={{ marginBottom: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>
                {boardView === 'best' ? 'Best Continuation' : 'After Trap/Mistake'} · Step {clampedStep + 1}/{activeLine.length}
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
                ? source === 'mine'
                  ? `Moved to Box ${Math.min(5, (activePuzzle.box || 1) + 1)}. Tap "Best Line (${validatedBest.coord})" to see how it develops.`
                  : `Solved! Tap "Best Line (${validatedBest.coord})" to step through the continuation, or hit Next.`
                : `Compare both lines and read the Coach Breakdown below, or tap Reset & Retry.`}
            </div>
          </div>
        )}

        <div className="gap-sm" style={{ marginTop: 12 }}>
          <button
            type="button"
            className="btn btn-icon"
            onClick={handlePrev}
            disabled={queue.length <= 1}
            aria-label="Previous puzzle"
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
          <button type="button" className="btn btn-primary" onClick={handleNext} disabled={queue.length <= 1}>
            Next <ArrowRight size={14} />
          </button>
        </div>
      </section>

      {showLesson && lesson && (
        <CoachLessonCard
          lesson={lesson}
          loss={activePuzzle.loss}
          allOptions={evalPack?.allOptions || null}
          bestLine={evalPack?.bestLine || null}
          wrongLine={evalPack?.wrongLine || null}
          onSelectLineStep={(which, idx) => {
            setBoardView(which);
            setLineStep(idx);
          }}
        />
      )}

      {/* Queue Preview */}
      <section className="surface" style={{ padding: 12 }}>
        <div className="section-head" style={{ marginBottom: 8 }}>
          <h2 className="section-title">
            {source === 'mine' ? 'Your Winnable Blunders' : `Drill Queue (${queue.length})`}
          </h2>
        </div>
        <div className="game-list">
          {queue.slice(0, 6).map((p) => (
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
                    {source === 'bank' && bankSolvedIds[p.id] ? ' ✓' : ''}
                  </div>
                  <div className="game-sub">
                    <span>{p.themes?.slice(0, 2).join(', ')}</span>
                    <span>·</span>
                    <span>Trap {p.wrongCoord}</span>
                  </div>
                </div>
              </div>
              <span className="pill pill-best mono">{formatSignedDiff(p.bestMoverEval ?? 0)}</span>
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
