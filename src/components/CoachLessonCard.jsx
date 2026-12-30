import React from 'react';
import { GraduationCap, AlertTriangle, CheckCircle2, Compass, Lightbulb, ListOrdered, GitBranch } from 'lucide-react';
import { formatSignedDiff } from '../engine/coachExplain.js';

function fmtDelta(n) {
  if (n > 0) return `+${n}`;
  return `${n}`;
}

export default function CoachLessonCard({
  lesson,
  loss = null,
  allOptions = null,
  bestLine = null,
  wrongLine = null,
  onSelectLineStep = null,
}) {
  if (!lesson) return null;
  const { phase, empties, wrong, best, wrongPoints, bestPoints, bigPicture, takeaway } = lesson;

  return (
    <div
      className="surface"
      style={{
        padding: 14,
        background: 'var(--bg-elev)',
        border: '1px solid var(--border-strong)',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      <div className="flex-between">
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <GraduationCap size={17} color="var(--accent)" />
          <h3 className="section-title">Coach Breakdown</h3>
        </div>
        <span className="pill pill-muted mono">
          {phase} · {empties} left{loss ? ` · -${loss} discs` : ''}
        </span>
      </div>

      {/* +/- Score for ALL legal options */}
      {allOptions && allOptions.length > 0 && (
        <div className="habit-item">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <ListOrdered size={14} color="var(--accent)" />
            <strong style={{ fontSize: 12.5 }}>All Legal Options (+/- Disc Score)</strong>
          </div>
          <div className="gap-sm">
            {allOptions.map((opt) => (
              <span
                key={opt.sq}
                className={`pill pill-${opt.tag} mono`}
                style={{
                  padding: '4px 8px',
                  fontSize: 11.5,
                  outline: opt.isPlayed ? '1.5px solid var(--tag-blunder)' : opt.isBest ? '1.5px solid var(--accent)' : 'none',
                }}
              >
                {opt.coord}: {formatSignedDiff(opt.discDiff)}
                {opt.isExact ? '*' : ''}
                {opt.isPlayed ? ' (yours)' : opt.isBest ? ' ★' : ''}
              </span>
            ))}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 6 }}>
            Scores are from your perspective (* = exact endgame solve). Green ★ is best; outlined red is your move.
          </div>
        </div>
      )}

      {/* Continuation / How steps develop */}
      {((bestLine && bestLine.length > 0) || (wrongLine && wrongLine.length > 0)) && (
        <div className="habit-item">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <GitBranch size={14} color="var(--accent)" />
            <strong style={{ fontSize: 12.5 }}>How the Position Develops Next</strong>
          </div>

          {bestLine && bestLine.length > 0 && (
            <div style={{ marginBottom: wrongLine?.length ? 8 : 0 }}>
              <div style={{ fontSize: 11, color: 'var(--accent)', fontWeight: 600, marginBottom: 4 }}>
                Best Line ({best.coord}…):
              </div>
              <div className="gap-sm">
                {bestLine.map((s, idx) => (
                  <button
                    key={s.step}
                    type="button"
                    className="move-chip"
                    onClick={() => onSelectLineStep && onSelectLineStep('best', idx)}
                    style={{
                      cursor: onSelectLineStep ? 'pointer' : 'default',
                      borderColor: idx === 0 ? 'rgba(52,211,153,0.45)' : 'var(--border)',
                    }}
                  >
                    <span style={{ opacity: 0.6 }}>{s.step}.</span>
                    <span style={{ fontWeight: 700 }}>{s.coord}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {wrongLine && wrongLine.length > 0 && (
            <div>
              <div style={{ fontSize: 11, color: 'var(--tag-blunder)', fontWeight: 600, marginBottom: 4 }}>
                If you played {wrong.coord}…:
              </div>
              <div className="gap-sm">
                {wrongLine.map((s, idx) => (
                  <button
                    key={s.step}
                    type="button"
                    className="move-chip"
                    onClick={() => onSelectLineStep && onSelectLineStep('wrong', idx)}
                    style={{
                      cursor: onSelectLineStep ? 'pointer' : 'default',
                      borderColor: idx === 0 ? 'rgba(244,63,94,0.45)' : 'var(--border)',
                    }}
                  >
                    <span style={{ opacity: 0.6 }}>{s.step}.</span>
                    <span style={{ fontWeight: 700 }}>{s.coord}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Side-by-side real board metrics */}
      <table className="data-table" style={{ fontSize: 12 }}>
        <thead>
          <tr>
            <th>Metric</th>
            <th style={{ color: 'var(--tag-blunder)' }}>Yours ({wrong.coord})</th>
            <th style={{ color: 'var(--accent)' }}>Best ({best.coord})</th>
          </tr>
        </thead>
        <tbody className="mono">
          <tr>
            <td style={{ fontFamily: 'Inter, sans-serif', color: 'var(--text-muted)' }}>Discs flipped</td>
            <td>{wrong.flips}</td>
            <td>{best.flips}</td>
          </tr>
          <tr>
            <td style={{ fontFamily: 'Inter, sans-serif', color: 'var(--text-muted)' }}>Opponent moves</td>
            <td style={{ color: wrong.oppMob > best.oppMob ? 'var(--tag-mistake)' : 'var(--text)' }}>
              {wrong.oppMob}
            </td>
            <td style={{ color: best.oppMob < wrong.oppMob ? 'var(--accent)' : 'var(--text)' }}>
              {best.oppMob}
            </td>
          </tr>
          <tr>
            <td style={{ fontFamily: 'Inter, sans-serif', color: 'var(--text-muted)' }}>Frontier discs</td>
            <td style={{ color: wrong.frontDelta > best.frontDelta ? 'var(--tag-mistake)' : 'var(--text)' }}>
              {fmtDelta(wrong.frontDelta)}
            </td>
            <td style={{ color: best.frontDelta < wrong.frontDelta ? 'var(--accent)' : 'var(--text)' }}>
              {fmtDelta(best.frontDelta)}
            </td>
          </tr>
          <tr>
            <td style={{ fontFamily: 'Inter, sans-serif', color: 'var(--text-muted)' }}>Stable gained</td>
            <td>{fmtDelta(wrong.stableDelta)}</td>
            <td style={{ color: best.stableDelta > wrong.stableDelta ? 'var(--accent)' : 'var(--text)' }}>
              {fmtDelta(best.stableDelta)}
            </td>
          </tr>
          <tr>
            <td style={{ fontFamily: 'Inter, sans-serif', color: 'var(--text-muted)' }}>Likely reply</td>
            <td style={{ color: wrong.givesCornerName ? 'var(--tag-blunder)' : 'var(--text)' }}>
              {wrong.oppReplyCoord}
              {wrong.givesCornerName ? ' (corner!)' : ''}
            </td>
            <td>{best.oppReplyCoord}</td>
          </tr>
        </tbody>
      </table>

      {/* Why your move hurt */}
      <div className="habit-item" style={{ borderLeft: '3px solid var(--tag-blunder)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
          <AlertTriangle size={14} color="var(--tag-blunder)" />
          <strong style={{ fontSize: 12.5 }}>Why {wrong.coord} hurt your game</strong>
        </div>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {wrongPoints.map((pt, i) => (
            <li key={i}>{pt}</li>
          ))}
        </ul>
      </div>

      {/* Why best move was stronger */}
      <div className="habit-item" style={{ borderLeft: '3px solid var(--accent)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
          <CheckCircle2 size={14} color="var(--accent)" />
          <strong style={{ fontSize: 12.5 }}>Why {best.coord} is stronger</strong>
        </div>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {bestPoints.map((pt, i) => (
            <li key={i}>{pt}</li>
          ))}
        </ul>
      </div>

      {/* Overall strategic picture */}
      <div className="habit-item">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
          <Compass size={14} color="var(--tag-inaccuracy)" />
          <strong style={{ fontSize: 12.5 }}>How this fits the bigger picture ({phase})</strong>
        </div>
        <p className="habit-body">{bigPicture}</p>
      </div>

      {/* Future rule of thumb */}
      <div className="banner success" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <Lightbulb size={15} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong style={{ fontSize: 12 }}>Takeaway for future games:</strong>
          <div style={{ fontSize: 12.5, marginTop: 2 }}>{takeaway}</div>
        </div>
      </div>
    </div>
  );
}
