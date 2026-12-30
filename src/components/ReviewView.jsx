import React, { useMemo, useState, useEffect } from 'react';
import {
  SkipBack,
  ChevronLeft,
  ChevronRight,
  SkipForward,
  Cpu,
  Trash2,
  Eye,
} from 'lucide-react';
import Board from './Board.jsx';
import EvalGraph from './EvalGraph.jsx';
import CoachLessonCard from './CoachLessonCard.jsx';
import { BLACK, replayGame, sqToCoord } from '../engine/bitboard.js';
import { identifyOpening } from '../engine/openings.js';
import { explainMoveComparison } from '../engine/coachExplain.js';

const TAG_META = {
  best: { label: 'Best', color: 'var(--tag-best)' },
  good: { label: 'Good', color: 'var(--tag-good)' },
  inaccuracy: { label: 'Inaccuracy', color: 'var(--tag-inaccuracy)' },
  mistake: { label: 'Mistake', color: 'var(--tag-mistake)' },
  blunder: { label: 'Blunder', color: 'var(--tag-blunder)' },
};

export default function ReviewView({
  games,
  selectedGameId,
  onSelectGame,
  analysisMap,
  onAnalyzeGame,
  onSwapColor,
  onDeleteGame,
  isAnalyzing,
  progress,
  engineNotice,
}) {
  const game = useMemo(
    () => games.find((g) => g.id === selectedGameId) || games[0] || null,
    [games, selectedGameId]
  );

  const states = useMemo(() => (game ? replayGame(game.moves) : []), [game]);
  const [ply, setPly] = useState(0);
  const [showCandidates, setShowCandidates] = useState(true);
  const [engineMode, setEngineMode] = useState('sensei');

  useEffect(() => {
    setPly(0);
  }, [game?.id]);

  // Keyboard arrows for fast desktop/tablet review
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (e.key === 'ArrowLeft') setPly((p) => Math.max(0, p - 1));
      if (e.key === 'ArrowRight') setPly((p) => Math.min(states.length - 1, p + 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [states.length]);

  if (!game) {
    return (
      <section className="surface empty-state">
        <h3>No game selected</h3>
        <p>Import an Othello Quest game to review it move-by-move with the built-in bitboard engine.</p>
      </section>
    );
  }

  const analysis = analysisMap[game.id] || null;
  const opening = analysis?.opening || identifyOpening(game.moves);
  const state = states[Math.min(ply, states.length - 1)] || states[0];
  const moveEval = analysis?.moveEvals?.find((m) => m.ply === ply) || null;
  const legalBB = state.turn === BLACK ? state.legalBlack : state.legalWhite;

  const keyMoments = (analysis?.moveEvals || [])
    .filter((m) => m.isPlayer && (m.tag === 'blunder' || m.tag === 'mistake' || m.tag === 'inaccuracy'))
    .sort((a, b) => b.loss - a.loss)
    .slice(0, 4);

  const nextEval = analysis?.moveEvals?.find((m) => m.ply === ply + 1) || null;
  const bestHintSq = showCandidates && nextEval && nextEval.isPlayer && nextEval.tag !== 'best' ? nextEval.bestSq : -1;
  const candidateEvals = showCandidates && nextEval ? nextEval.candidates : null;

  return (
    <>
      <div className="flex-between" style={{ alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: 19, margin: 0, letterSpacing: '-0.02em' }}>Game Review</h1>
          <p className="section-sub">
            {opening.name} · {game.timeControl === 'standard' ? 'Standard' : 'Blitz'} · {game.date}
          </p>
        </div>
        <select
          className="select"
          style={{ width: 'auto', maxWidth: 185, padding: '6px 10px', fontSize: 12 }}
          value={game.id}
          onChange={(e) => onSelectGame(e.target.value)}
          aria-label="Select game to review"
        >
          {games.map((g, idx) => (
            <option key={g.id} value={g.id}>
              {idx === 0 && !g.isSample ? 'Latest · ' : ''}
              {g.isSample ? '[Sample] ' : ''}
              vs {g.opponent} ({g.playerColor === 'B' ? g.blackScore : g.whiteScore}-{g.playerColor === 'B' ? g.whiteScore : g.blackScore})
            </option>
          ))}
        </select>
      </div>

      {/* Engine Control Bar */}
      <div className="surface" style={{ padding: 12 }}>
        <div className="flex-between" style={{ flexWrap: 'wrap', gap: 8 }}>
          <div className="segmented">
            <button
              type="button"
              className={`seg-btn ${engineMode === 'sensei' ? 'active' : ''}`}
              onClick={() => setEngineMode('sensei')}
            >
              Sensei WASM
            </button>
            <button
              type="button"
              className={`seg-btn ${engineMode === 'deep' ? 'active' : ''}`}
              onClick={() => setEngineMode('deep')}
            >
              Deep
            </button>
            <button
              type="button"
              className={`seg-btn ${engineMode === 'fast' ? 'active' : ''}`}
              onClick={() => setEngineMode('fast')}
            >
              Fast
            </button>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {onSwapColor && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onSwapColor(game.id)}
                disabled={isAnalyzing}
                title="Switch which color you played and re-score"
              >
                You: {game.playerColor === 'B' ? 'Black' : 'White'} ⇄
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onAnalyzeGame(game, engineMode)}
              disabled={isAnalyzing}
            >
              <Cpu size={14} /> {isAnalyzing ? 'Analyzing…' : analysis ? 'Re-Analyze' : 'Analyze'}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-icon"
              onClick={() => onDeleteGame(game.id)}
              title="Delete game"
              aria-label="Delete game"
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>

        {engineNotice && (
          <div className={`banner ${engineNotice.type}`} style={{ marginTop: 10 }}>
            {engineNotice.text}
          </div>
        )}

        {isAnalyzing && progress && (
          <div style={{ marginTop: 10 }}>
            <div className="flex-between" style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
              <span>
                {progress.engine ? `${progress.engine}: ` : ''}Analyzing move {progress.current}/{progress.total} ({progress.moveCoord})…
              </span>
              <span className="mono">{Math.round((progress.current / Math.max(1, progress.total)) * 100)}%</span>
            </div>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{ width: `${Math.round((progress.current / Math.max(1, progress.total)) * 100)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Board & Score */}
      <section className="surface" style={{ padding: 12 }}>
        <div className="score-bar">
          <div className="score-side">
            <span className="disc-badge B" />
            <span>{game.playerColor === 'B' ? `${game.player} (You)` : game.opponent}</span>
            <span className="score-num">{state.blackCount}</span>
          </div>
          <span className="pill pill-muted mono">{state.empties} left</span>
          <div className="score-side">
            <span className="score-num">{state.whiteCount}</span>
            <span>{game.playerColor === 'W' ? `${game.player} (You)` : game.opponent}</span>
            <span className="disc-badge W" />
          </div>
        </div>

        <Board
          black={state.black}
          white={state.white}
          legalBB={legalBB}
          lastMoveSq={state.moveSq}
          flippedBB={state.flipped}
          bestMoveSq={bestHintSq}
          candidateEvals={candidateEvals}
          showLegal={true}
        />

        <div className="transport-row">
          <button type="button" className="btn btn-icon" onClick={() => setPly(0)} disabled={ply === 0} aria-label="First move">
            <SkipBack size={16} />
          </button>
          <button type="button" className="btn btn-icon" onClick={() => setPly((p) => Math.max(0, p - 1))} disabled={ply === 0} aria-label="Previous move">
            <ChevronLeft size={18} />
          </button>
          <span className="mono" style={{ fontSize: 12.5, minWidth: 68, textAlign: 'center', color: 'var(--text-muted)' }}>
            {ply} / {states.length - 1}
          </span>
          <button type="button" className="btn btn-icon" onClick={() => setPly((p) => Math.min(states.length - 1, p + 1))} disabled={ply >= states.length - 1} aria-label="Next move">
            <ChevronRight size={18} />
          </button>
          <button type="button" className="btn btn-icon" onClick={() => setPly(states.length - 1)} disabled={ply >= states.length - 1} aria-label="Last move">
            <SkipForward size={16} />
          </button>
          <button
            type="button"
            className={`btn btn-icon ${showCandidates ? 'btn-primary' : ''}`}
            onClick={() => setShowCandidates((s) => !s)}
            title="Toggle engine eval hints on board"
            aria-label="Toggle engine hints"
          >
            <Eye size={16} />
          </button>
        </div>
      </section>

      {/* Move Callout + Coach Breakdown */}
      {moveEval && (
        <>
          <section className="surface" style={{ padding: 12 }}>
            <div className="flex-between">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className={`pill pill-${moveEval.tag}`}>{TAG_META[moveEval.tag]?.label}</span>
                <strong className="mono" style={{ fontSize: 14 }}>
                  {moveEval.ply}. {moveEval.moveCoord}
                </strong>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {moveEval.mover === BLACK ? 'Black' : 'White'}
                  {moveEval.isPlayer ? ' (You)' : ''}
                </span>
              </div>
              <span className="mono" style={{ fontSize: 12.5, color: moveEval.loss > 0 ? TAG_META[moveEval.tag]?.color : 'var(--accent)' }}>
                {moveEval.loss > 0 ? `-${moveEval.loss} discs` : 'Optimal'}
              </span>
            </div>
            {moveEval.bestSq >= 0 && moveEval.bestSq !== moveEval.moveSq && (
              <p className="habit-body" style={{ marginTop: 6 }}>
                Engine preferred <strong className="mono" style={{ color: 'var(--accent)' }}>{moveEval.bestCoord}</strong> ({moveEval.bestMoverEval > 0 ? `+${moveEval.bestMoverEval}` : moveEval.bestMoverEval}
                {moveEval.isExact ? ' exact' : ` d${moveEval.depth}`}).
              </p>
            )}
          </section>

          {ply > 0 &&
            moveEval.bestSq >= 0 &&
            moveEval.bestSq !== moveEval.moveSq &&
            moveEval.loss >= 2 && (() => {
              const lesson = explainMoveComparison(
                states[ply - 1].black,
                states[ply - 1].white,
                moveEval.mover,
                moveEval.moveSq,
                moveEval.bestSq
              );
              const bestScore = moveEval.candidates?.[0]?.discDiff ?? moveEval.bestMoverEval ?? 0;
              const opts = (moveEval.candidates || []).map((c, idx) => {
                const dd = Math.round(c.discDiff * 2) / 2;
                const loss = Math.max(0, Math.round((bestScore - dd) * 2) / 2);
                const tag = loss <= 0.5 ? 'best' : loss <= 2.5 ? 'good' : loss <= 5.5 ? 'inaccuracy' : loss <= 10 ? 'mistake' : 'blunder';
                return {
                  rank: idx + 1,
                  sq: c.sq,
                  coord: c.coord,
                  discDiff: dd,
                  loss,
                  tag,
                  isExact: Boolean(c.isExact || moveEval.isExact),
                  isBest: c.sq === moveEval.bestSq || idx === 0,
                  isPlayed: c.sq === moveEval.moveSq,
                };
              });
              return (
                <CoachLessonCard
                  lesson={lesson}
                  loss={moveEval.loss}
                  allOptions={opts.length ? opts : null}
                />
              );
            })()}
        </>
      )}

      {/* Eval Graph & Summary */}
      <section className="surface">
        <EvalGraph evalCurve={analysis?.evalCurve || []} currentPly={ply} onSelectPly={setPly} />
        {analysis && (
          <>
            <div className="stat-strip" style={{ marginTop: 12 }}>
              <div className="stat-cell" style={{ padding: 10 }}>
                <div className="stat-label">Your Acc</div>
                <div className="stat-value mono" style={{ color: 'var(--accent)', fontSize: 18 }}>
                  {analysis.accuracy}%
                </div>
                <div className="stat-hint">Avg -{analysis.avgLoss} discs</div>
              </div>
              <div className="stat-cell" style={{ padding: 10 }}>
                <div className="stat-label">Opp Acc</div>
                <div className="stat-value mono" style={{ fontSize: 18 }}>
                  {analysis.oppAccuracy}%
                </div>
                <div className="stat-hint">
                  {analysis.mode === 'sensei'
                    ? 'Sensei WASM'
                    : analysis.mode === 'deep'
                      ? 'Deep d6/11e'
                      : 'Fast d5/10e'}
                </div>
              </div>
              <div className="stat-cell" style={{ padding: 10 }}>
                <div className="stat-label">Errors</div>
                <div className="stat-value mono" style={{ fontSize: 18, color: analysis.counts.blunder > 0 ? 'var(--tag-blunder)' : 'var(--text)' }}>
                  {analysis.counts.mistake + analysis.counts.blunder}
                </div>
                <div className="stat-hint">
                  {analysis.counts.blunder} bl · {analysis.counts.mistake} mi
                </div>
              </div>
            </div>

            <div className="gap-sm" style={{ marginTop: 10 }}>
              <span className="pill pill-best">Best {analysis.counts.best}</span>
              <span className="pill pill-good">Good {analysis.counts.good}</span>
              <span className="pill pill-inaccuracy">Inacc {analysis.counts.inaccuracy}</span>
              <span className="pill pill-mistake">Mistake {analysis.counts.mistake}</span>
              <span className="pill pill-blunder">Blunder {analysis.counts.blunder}</span>
            </div>

            {keyMoments.length > 0 && (
              <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                <div className="stat-label" style={{ marginBottom: 6 }}>Key Moments (tap to jump)</div>
                <div className="gap-sm">
                  {keyMoments.map((m) => (
                    <button
                      key={m.ply}
                      type="button"
                      className={`pill pill-${m.tag} mono`}
                      style={{ border: 'none', cursor: 'pointer', padding: '4px 9px' }}
                      onClick={() => setPly(m.ply)}
                    >
                      #{m.ply} {m.moveCoord} (-{m.loss}) → {m.bestCoord}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* Move List */}
      <section className="surface" style={{ padding: 12 }}>
        <div className="section-head" style={{ marginBottom: 8 }}>
          <h2 className="section-title">Moves</h2>
          <span className="section-sub">Tap any move to jump</span>
        </div>
        <div className="move-chips">
          {states.slice(1).map((st) => {
            const me = analysis?.moveEvals?.find((m) => m.ply === st.ply);
            const dotColor = me && me.isPlayer && me.tag !== 'good' && me.tag !== 'best' ? TAG_META[me.tag]?.color : null;
            return (
              <button
                key={st.ply}
                type="button"
                className={`move-chip ${ply === st.ply ? 'active' : ''}`}
                onClick={() => setPly(st.ply)}
              >
                {dotColor && <span className="move-dot" style={{ background: dotColor }} />}
                <span style={{ opacity: 0.6 }}>{st.ply}.</span>
                {st.moveCoord}
              </button>
            );
          })}
        </div>
      </section>
    </>
  );
}
