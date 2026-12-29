import React, { useMemo, useState } from 'react';
import Board from './Board.jsx';
import { buildLesson } from '../utils/lesson.js';

export default function LessonPanel({ black, white, isBlack, playedSq, bestSq }) {
  const lesson = useMemo(() => buildLesson(black, white, isBlack, playedSq, bestSq), [black, white, isBlack, playedSq, bestSq]);
  const [which, setWhich] = useState('bestLine');
  const [i, setI] = useState(0);
  const line = lesson[which];
  const step = line[Math.min(i, line.length - 1)];

  return (
    <div style={{ marginTop: 12 }}>
      <h2 className="section-title">Why</h2>
      {lesson.points.map((p) => <p key={p} className="habit-body">{p}</p>)}

      <div className="gap-sm" style={{ margin: '10px 0' }}>
        {[['bestLine', 'Better move'], ['playedLine', 'Your game']].map(([key, label]) => (
          <button key={key} type="button" className={`btn ${which === key ? 'btn-primary' : ''}`} onClick={() => { setWhich(key); setI(0); }}>
            {label}
          </button>
        ))}
      </div>

      <p className="section-sub">
        Step {i + 1}/{line.length}: {step.mine ? 'you play' : 'opponent replies'} {step.coord}
      </p>
      <Board black={isBlack ? step.me : step.opp} white={isBlack ? step.opp : step.me} legalBB={0n} bestMoveSq={step.sq} wrongMoveSq={-1} showLegal={false} onSquareClick={null} />
      <div className="gap-sm" style={{ marginTop: 8 }}>
        <button type="button" className="btn" disabled={i === 0} onClick={() => setI(i - 1)}>Back</button>
        <button type="button" className="btn" disabled={i >= line.length - 1} onClick={() => setI(i + 1)}>Next step</button>
      </div>

      <p className="habit-body" style={{ marginTop: 10 }}><strong>Take into your next game:</strong> {lesson.habit}</p>
    </div>
  );
}
