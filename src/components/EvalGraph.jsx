import React from 'react';

const TAG_COLORS = {
  inaccuracy: '#f59e0b',
  mistake: '#fb923c',
  blunder: '#f43f5e',
};

export default function EvalGraph({ evalCurve = [], currentPly = 0, onSelectPly }) {
  if (!evalCurve || evalCurve.length < 2) {
    return (
      <div className="banner" style={{ textAlign: 'center' }}>
        Run engine analysis to generate the evaluation graph.
      </div>
    );
  }

  const width = 460;
  const height = 96;
  const padX = 8;
  const padY = 10;
  const maxPly = evalCurve[evalCurve.length - 1].ply || 1;
  const clamp = (v) => Math.max(-24, Math.min(24, v));

  const toX = (ply) => padX + (ply / maxPly) * (width - padX * 2);
  const toY = (val) => {
    const c = clamp(val);
    // +24 (Black winning) -> top, -24 (White winning) -> bottom
    return padY + ((24 - c) / 48) * (height - padY * 2);
  };

  const midY = toY(0);
  const linePoints = evalCurve.map((pt) => `${toX(pt.ply).toFixed(1)},${toY(pt.blackEval).toFixed(1)}`).join(' ');
  const areaPoints = `${toX(0).toFixed(1)},${midY.toFixed(1)} ${linePoints} ${toX(maxPly).toFixed(1)},${midY.toFixed(1)}`;

  const handleClick = (e) => {
    if (!onSelectPly) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const targetPly = Math.round(Math.max(0, Math.min(1, relX)) * maxPly);
    onSelectPly(targetPly);
  };

  const curPt = evalCurve.find((p) => p.ply === currentPly) || evalCurve[0];

  return (
    <div style={{ width: '100%' }}>
      <div className="flex-between" style={{ marginBottom: 4, fontSize: 11, color: 'var(--text-muted)' }}>
        <span>Eval (Black ↑ / White ↓)</span>
        <span className="mono">
          Ply {currentPly}:{' '}
          <strong style={{ color: 'var(--text)' }}>
            {curPt.blackEval > 0 ? `+${curPt.blackEval}` : curPt.blackEval}
            {curPt.isExact ? ' (exact)' : ''}
          </strong>
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        onClick={handleClick}
        style={{
          width: '100%',
          height: 92,
          display: 'block',
          background: '#141a17',
          borderRadius: 10,
          border: '1px solid var(--border)',
          cursor: 'pointer',
        }}
        role="img"
        aria-label="Evaluation graph across game moves"
      >
        {/* Zero line */}
        <line x1={padX} y1={midY} x2={width - padX} y2={midY} stroke="rgba(255,255,255,0.16)" strokeDasharray="3 3" />

        {/* Area */}
        <polygon points={areaPoints} fill="rgba(52, 211, 153, 0.16)" />

        {/* Curve */}
        <polyline points={linePoints} fill="none" stroke="#34d399" strokeWidth="2" strokeLinejoin="round" />

        {/* Error markers */}
        {evalCurve
          .filter((pt) => pt.isPlayer && TAG_COLORS[pt.tag])
          .map((pt) => (
            <circle
              key={pt.ply}
              cx={toX(pt.ply)}
              cy={toY(pt.blackEval)}
              r={pt.tag === 'blunder' ? 3.8 : 2.8}
              fill={TAG_COLORS[pt.tag]}
              stroke="#111614"
              strokeWidth="1"
            />
          ))}

        {/* Current ply cursor */}
        <line
          x1={toX(currentPly)}
          y1={padY}
          x2={toX(currentPly)}
          y2={height - padY}
          stroke="#f3f1eb"
          strokeWidth="1.5"
          opacity="0.7"
        />
        <circle
          cx={toX(currentPly)}
          cy={toY(curPt.blackEval)}
          r="4.2"
          fill="#f3f1eb"
          stroke="#111614"
          strokeWidth="1.5"
        />
      </svg>
    </div>
  );
}
