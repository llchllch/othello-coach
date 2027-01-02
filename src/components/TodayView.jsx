import React from 'react';
import { ChevronRight, Zap, Target, Upload, Sparkles } from 'lucide-react';
import { buildDailyCoachingBrief, buildTrainingPlan, filterGamesByTimeControl } from '../utils/coaching.js';
import { identifyOpening } from '../engine/openings.js';

export default function TodayView({
  games,
  analysisMap,
  puzzles,
  timeControl,
  onTimeControlChange,
  onOpenGame,
  onNavigate,
  isAnalyzing,
  onAnalyzeLatest,
  onAnalyzeAll,
}) {
  const filteredGames = filterGamesByTimeControl(games, timeControl);
  const brief = buildDailyCoachingBrief(filteredGames, analysisMap, puzzles);
  const trainingPlan = buildTrainingPlan(filteredGames, analysisMap, puzzles);
  const { summary, habits, duePuzzles } = brief;

  const recentGames = [...filteredGames]
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 6);

  const unanalyzedCount = games.filter((g) => !analysisMap[g.id]).length;
  const hasUnanalyzed = unanalyzedCount > 0;
  const sampleCount = games.filter((g) => g.isSample).length;

  return (
    <>
      <div className="flex-between">
        <div>
          <h1 style={{ fontSize: 20, margin: 0, letterSpacing: '-0.02em' }}>Daily Coaching</h1>
          <p className="section-sub">Tailored to your actual Othello Quest games</p>
        </div>
        <div className="segmented" role="tablist" aria-label="Time control filter">
          {[
            { id: 'all', label: 'All' },
            { id: 'blitz', label: 'Blitz' },
            { id: 'standard', label: 'Std' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`seg-btn ${timeControl === opt.id ? 'active' : ''}`}
              onClick={() => onTimeControlChange(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {sampleCount > 0 && (
        <div className="banner info flex-between">
          <span>
            Showing <strong>{sampleCount} sample games</strong> so you can explore coaching immediately. Clear anytime in <strong>Import</strong>.
          </span>
        </div>
      )}

      {/* Key Metrics Strip */}
      <div className="stat-strip">
        <div className="stat-cell">
          <div className="stat-label">Win Rate</div>
          <div className="stat-value mono">{summary.total ? `${summary.winRate}%` : '—'}</div>
          <div className="stat-hint">
            {summary.wins}W · {summary.losses}L{summary.draws ? ` · ${summary.draws}D` : ''}
          </div>
        </div>
        <div className="stat-cell">
          <div className="stat-label">Accuracy</div>
          <div className="stat-value mono" style={{ color: summary.avgAccuracy ? 'var(--accent)' : 'var(--text-dim)' }}>
            {summary.avgAccuracy !== null ? `${summary.avgAccuracy}%` : '—'}
          </div>
          <div className="stat-hint">
            {summary.analyzedCount}/{summary.total} reviewed
          </div>
        </div>
        <div className="stat-cell">
          <div className="stat-label">Rating</div>
          <div className="stat-value mono">{summary.latestRating ?? '—'}</div>
          <div className="stat-hint">
            {summary.streak > 0
              ? `${summary.streak}${summary.streakType === 'win' ? 'W' : 'L'} streak`
              : `${summary.avgMargin >= 0 ? '+' : ''}${summary.avgMargin} avg disc`}
          </div>
        </div>
      </div>

      {/* Daily Coaching Brief */}
      <section className="surface">
        <div className="section-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Sparkles size={16} color="var(--accent)" />
            <h2 className="section-title">Today’s Focus</h2>
          </div>
          {hasUnanalyzed && (
            <div style={{ display: 'flex', gap: 6 }}>
              {unanalyzedCount > 1 && onAnalyzeAll && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={onAnalyzeAll}
                  disabled={isAnalyzing}
                >
                  <Zap size={13} /> {isAnalyzing ? 'Analyzing…' : `Analyze All (${unanalyzedCount})`}
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={onAnalyzeLatest}
                disabled={isAnalyzing}
              >
                {isAnalyzing ? '…' : 'Review Latest'}
              </button>
            </div>
          )}
        </div>
        <div className="habit-list">
          {habits.map((h, i) => (
            <div key={i} className="habit-item">
              <div className="habit-head">
                <h3 className="habit-title">{h.title}</h3>
                <span className={`pill pill-${h.severity === 'high' ? 'blunder' : h.severity === 'medium' ? 'inaccuracy' : 'muted'}`}>
                  {h.metric}
                </span>
              </div>
              <p className="habit-body">{h.body}</p>
            </div>
          ))}
        </div>

        <div className="gap-sm" style={{ marginTop: 12 }}>
          <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={() => onNavigate('puzzles')}>
            <Target size={15} /> Drill Blunders {duePuzzles > 0 ? `(${duePuzzles})` : ''}
          </button>
          <button type="button" className="btn" onClick={() => onNavigate('import')}>
            <Upload size={15} /> Log Game
          </button>
        </div>
      </section>

      {/* Personalized Training Plan */}
      <section className="surface">
        <div className="section-head">
          <h2 className="section-title">Personalized Training Plan</h2>
          <span className="section-sub">{trainingPlan.sourceLabel}</span>
        </div>
        <div className="habit-list">
          {trainingPlan.items.map((item) => (
            <button
              key={item.id}
              type="button"
              className="habit-item"
              style={{ textAlign: 'left', cursor: 'pointer', width: '100%' }}
              onClick={() => onNavigate(item.action)}
            >
              <div className="habit-head">
                <h3 className="habit-title">{item.title}</h3>
                <span className="pill pill-muted">{item.tag}</span>
              </div>
              <p className="habit-body">{item.detail}</p>
            </button>
          ))}
        </div>
      </section>

      {/* Recent Games */}
      <section className="surface">
        <div className="section-head">
          <h2 className="section-title">Recent Games</h2>
          <span className="section-sub">{filteredGames.length} total</span>
        </div>
        {recentGames.length === 0 ? (
          <div className="empty-state">
            <p>No games logged for this filter yet.</p>
            <button type="button" className="btn btn-primary" onClick={() => onNavigate('import')}>
              Import Othello Quest Game
            </button>
          </div>
        ) : (
          <div className="game-list">
            {recentGames.map((g) => {
              const analysis = analysisMap[g.id];
              const opening = analysis?.opening || identifyOpening(g.moves);
              const pScore = g.playerColor === 'B' ? g.blackScore : g.whiteScore;
              const oScore = g.playerColor === 'B' ? g.whiteScore : g.blackScore;
              return (
                <button key={g.id} type="button" className="game-row" onClick={() => onOpenGame(g.id)}>
                  <div className="game-meta">
                    <span className={`disc-badge ${g.playerColor}`} title={`Played as ${g.playerColor === 'B' ? 'Black' : 'White'}`} />
                    <div style={{ minWidth: 0 }}>
                      <div className="game-title">vs {g.opponent || 'Opponent'}</div>
                      <div className="game-sub">
                        <span>{opening.name}</span>
                        <span>·</span>
                        <span style={{ textTransform: 'capitalize' }}>{g.timeControl}</span>
                        <span>·</span>
                        <span>{g.date}</span>
                      </div>
                    </div>
                  </div>
                  <div className="game-score-col">
                    <div className={`mono result-${g.result}`} style={{ fontSize: 13.5, fontWeight: 700 }}>
                      {pScore}–{oScore}
                    </div>
                    <div className="game-sub" style={{ justifyContent: 'flex-end' }}>
                      {analysis ? (
                        <span style={{ color: 'var(--accent)' }}>{analysis.accuracy}%</span>
                      ) : (
                        <span>Not reviewed</span>
                      )}
                      <ChevronRight size={13} />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
