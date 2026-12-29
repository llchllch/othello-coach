import React from 'react';
import {
  filterGamesByTimeControl,
  computeSummaryStats,
  computeOpeningRepertoire,
  computePositionalThemes,
  computeDailyTrends,
} from '../utils/coaching.js';

function MiniTrendChart({ data, valueKey, color = '#34d399', label }) {
  const valid = data.filter((d) => typeof d[valueKey] === 'number');
  if (valid.length < 2) {
    return (
      <div className="banner" style={{ textAlign: 'center', fontSize: 12 }}>
        Play/import at least 2 days to graph {label}.
      </div>
    );
  }
  const vals = valid.map((d) => d[valueKey]);
  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  const range = Math.max(1, maxV - minV);
  const width = 420;
  const height = 84;
  const padX = 14;
  const padY = 14;
  const toX = (i) => padX + (i / (valid.length - 1)) * (width - padX * 2);
  const toY = (v) => padY + ((maxV - v) / range) * (height - padY * 2);
  const pts = valid.map((d, i) => `${toX(i).toFixed(1)},${toY(d[valueKey]).toFixed(1)}`).join(' ');

  return (
    <div>
      <div className="flex-between" style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
        <span>{label}</span>
        <span className="mono">
          {minV} → <strong style={{ color: 'var(--text)' }}>{vals[vals.length - 1]}</strong>
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{
          width: '100%',
          height: 84,
          background: '#141a17',
          borderRadius: 10,
          border: '1px solid var(--border)',
          display: 'block',
        }}
      >
        <polyline points={pts} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" />
        {valid.map((d, i) => (
          <circle key={d.date} cx={toX(i)} cy={toY(d[valueKey])} r="3.4" fill={color} stroke="#111614" strokeWidth="1.2" />
        ))}
      </svg>
      <div className="flex-between mono" style={{ fontSize: 10, color: 'var(--text-dim)', marginTop: 3 }}>
        <span>{valid[0].date.slice(5)}</span>
        <span>{valid[valid.length - 1].date.slice(5)}</span>
      </div>
    </div>
  );
}

export default function StatsView({ games, analysisMap, timeControl, onTimeControlChange }) {
  const filtered = filterGamesByTimeControl(games, timeControl);
  const summary = computeSummaryStats(filtered, analysisMap);
  const openings = computeOpeningRepertoire(filtered, analysisMap);
  const themes = computePositionalThemes(filtered, analysisMap);
  const trends = computeDailyTrends(filtered, analysisMap);
  const maxThemeLoss = Math.max(1, ...themes.map((t) => t.totalLoss));

  return (
    <>
      <div className="flex-between">
        <div>
          <h1 style={{ fontSize: 19, margin: 0, letterSpacing: '-0.02em' }}>Trends & Coaching</h1>
          <p className="section-sub">Openings, positional leaks & day-to-day form</p>
        </div>
        <div className="segmented">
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

      {/* Day-to-day Trend Charts */}
      <section className="surface" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <h2 className="section-title">Day-to-Day Progression</h2>
        <MiniTrendChart data={trends} valueKey="rating" label="Othello Quest Rating" color="#34d399" />
        <MiniTrendChart data={trends} valueKey="winRate" label="Daily Win Rate (%)" color="#f59e0b" />
      </section>

      {/* Color Bias */}
      <section className="surface">
        <div className="section-head" style={{ marginBottom: 8 }}>
          <h2 className="section-title">Color Performance</h2>
          <span className="section-sub">Black vs White</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div className="stat-cell">
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 4 }}>
              <span className="disc-badge B" style={{ width: 14, height: 14 }} />
              <span className="stat-label" style={{ margin: 0 }}>Black</span>
            </div>
            <div className="stat-value mono">{summary.blackWinRate}%</div>
            <div className="stat-hint">{summary.blackCount} games</div>
          </div>
          <div className="stat-cell">
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 4 }}>
              <span className="disc-badge W" style={{ width: 14, height: 14 }} />
              <span className="stat-label" style={{ margin: 0 }}>White</span>
            </div>
            <div className="stat-value mono">{summary.whiteWinRate}%</div>
            <div className="stat-hint">{summary.whiteCount} games</div>
          </div>
        </div>
      </section>

      {/* Opening Repertoire */}
      <section className="surface">
        <div className="section-head" style={{ marginBottom: 6 }}>
          <h2 className="section-title">Opening Repertoire</h2>
          <span className="section-sub">Symmetry-normalized</span>
        </div>
        {openings.length === 0 ? (
          <p className="section-sub">No games yet.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Opening</th>
                <th>Record</th>
                <th>Win %</th>
                <th>Acc</th>
              </tr>
            </thead>
            <tbody>
              {openings.map((o) => (
                <tr key={o.name}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{o.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                      {o.family}
                      {o.avgDevPly ? ` · leaves ~ply ${o.avgDevPly}` : ''}
                    </div>
                  </td>
                  <td className="mono">
                    {o.wins}-{o.losses}
                    {o.draws ? `-${o.draws}` : ''}
                  </td>
                  <td className="mono" style={{ color: o.winRate >= 50 ? 'var(--win)' : 'var(--loss)' }}>
                    {o.winRate}%
                  </td>
                  <td className="mono">{o.avgAccuracy !== null ? `${o.avgAccuracy}%` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* Positional Themes */}
      <section className="surface">
        <div className="section-head" style={{ marginBottom: 8 }}>
          <h2 className="section-title">Positional Leaks</h2>
          <span className="section-sub">Total discs lost</span>
        </div>
        {summary.analyzedCount === 0 ? (
          <p className="section-sub">Analyze a game in Review to see X-square, C-square, mobility, frontier & parity stats.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {themes
              .filter((t) => t.count > 0 || t.errors > 0)
              .map((t) => (
                <div key={t.key}>
                  <div className="flex-between" style={{ fontSize: 12.5, marginBottom: 4 }}>
                    <span>
                      <strong>{t.label}</strong>{' '}
                      <span style={{ color: 'var(--text-dim)', fontSize: 11 }}>
                        ({t.errors} err / {t.count} moves)
                      </span>
                    </span>
                    <span className="mono" style={{ color: t.totalLoss > 0 ? 'var(--tag-mistake)' : 'var(--accent)' }}>
                      {t.totalLoss > 0 ? `-${t.totalLoss.toFixed(1)}` : '0.0'}
                    </span>
                  </div>
                  <div className="progress-track">
                    <div
                      className="progress-fill"
                      style={{
                        width: `${Math.min(100, Math.round((t.totalLoss / maxThemeLoss) * 100))}%`,
                        background: t.totalLoss >= 10 ? 'var(--tag-blunder)' : t.totalLoss > 0 ? 'var(--tag-inaccuracy)' : 'var(--accent)',
                      }}
                    />
                  </div>
                </div>
              ))}
          </div>
        )}
      </section>
    </>
  );
}
