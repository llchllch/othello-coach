// Classic Othello opening recognition with symmetry normalization.
// Canonical orientation: first move mapped to F5 (col 5, row 4).

import { sqToCoord, coordToSq } from './bitboard.js';

function transformSq(sq, sym) {
  let r = sq >> 3;
  let c = sq & 7;
  if (sym & 1) {
    // Transpose across main diagonal (r,c) <-> (c,r)
    const t = r;
    r = c;
    c = t;
  }
  if (sym & 2) r = 7 - r;
  if (sym & 4) c = 7 - c;
  return r * 8 + c;
}

const TARGET_FIRST = coordToSq('F5'); // row 4, col 5

export function normalizeMoveSequence(moves) {
  if (!moves || moves.length === 0) return [];
  const first = moves[0];
  if (first < 0) return [];

  // Find symmetry mapping first move to F5
  let sym = 0;
  for (let s = 0; s < 8; s++) {
    if (transformSq(first, s) === TARGET_FIRST) {
      sym = s;
      break;
    }
  }
  return moves.map((m) => (m < 0 ? -1 : transformSq(m, sym)));
}

// Well-known Othello openings in canonical F5 orientation
const OPENING_BOOK = [
  // Diagonal Family (F5 F6)
  { name: 'Tiger', family: 'Diagonal', line: 'F5D6C3D3C4' },
  { name: 'Rose', family: 'Diagonal', line: 'F5D6C3D3C4F4F6F3' },
  { name: 'Rose (Tamenori)', family: 'Diagonal', line: 'F5D6C3D3C4F4F6G5' },
  { name: 'Buffalo', family: 'Diagonal', line: 'F5D6C3D3C4F4D2' },
  { name: 'Diagonal (Aubrey)', family: 'Diagonal', line: 'F5F6' },
  { name: 'Diagonal (Heath)', family: 'Diagonal', line: 'F5F6E6F4E3' },
  { name: 'Diagonal (Chimney)', family: 'Diagonal', line: 'F5F6E6F4E3D2' },
  { name: 'Diagonal (Raccoon)', family: 'Diagonal', line: 'F5F6E6F4E3C5' },
  { name: 'Diagonal (Inoue)', family: 'Diagonal', line: 'F5F6E6F4E3C4' },
  { name: 'Diagonal (X-Square)', family: 'Diagonal', line: 'F5F6E6G5' },

  // Perpendicular Family (F5 D6)
  { name: 'Perpendicular', family: 'Perpendicular', line: 'F5D6' },
  { name: 'Perpendicular (C3)', family: 'Perpendicular', line: 'F5D6C3' },
  { name: 'Perpendicular (C4)', family: 'Perpendicular', line: 'F5D6C4' },
  { name: 'Perpendicular (C5)', family: 'Perpendicular', line: 'F5D6C5' },
  { name: 'Perpendicular (E6)', family: 'Perpendicular', line: 'F5D6E6' },
  { name: 'Perpendicular (F6)', family: 'Perpendicular', line: 'F5D6F6' },

  // Parallel Family (F5 F4)
  { name: 'Parallel', family: 'Parallel', line: 'F5F4' },
  { name: 'Parallel (Leader)', family: 'Parallel', line: 'F5F4E3' },
  { name: 'Parallel (Cow)', family: 'Parallel', line: 'F5F4C3' },
  { name: 'Parallel (Snake)', family: 'Parallel', line: 'F5F4D3' },
  { name: 'Parallel (Boat)', family: 'Parallel', line: 'F5F4G5' },
  { name: 'Parallel (Bat)', family: 'Parallel', line: 'F5F4F6' },
  { name: 'Parallel (Iwasaki)', family: 'Parallel', line: 'F5F4E3F6D3' },

  // Fallback canonical lines
  { name: 'Tiger Opening', family: 'Diagonal', line: 'F5D6C3D3C4' },
  { name: 'Buffalo Opening', family: 'Diagonal', line: 'F5D6C3D3C4F4D2' },
  { name: 'Brightwell', family: 'Perpendicular', line: 'F5D6C3D3C4F4F6G5E6' },
  { name: 'Mini-Tiger', family: 'Diagonal', line: 'F5D6C3D3' },
  { name: 'Classic Diagonal', family: 'Diagonal', line: 'F5F6' },
  { name: 'Classic Parallel', family: 'Parallel', line: 'F5F4' },
  { name: 'Classic Perpendicular', family: 'Perpendicular', line: 'F5D6' },
];

// Better canonical mapping: F5 D6 -> Perpendicular, F5 F6 -> Diagonal, F5 F4 -> Parallel
const NORMALIZED_BOOK = OPENING_BOOK.map((entry) => {
  const coords = entry.line.match(/.{2}/g) || [];
  const sqs = coords.map(coordToSq);
  const norm = normalizeMoveSequence(sqs);
  return {
    ...entry,
    key: norm.map(sqToCoord).join(''),
    length: norm.length,
  };
}).sort((a, b) => b.length - a.length);

export function identifyOpening(moves) {
  if (!moves || moves.length === 0) {
    return { name: 'Standard Start', family: 'Unknown', bookDepth: 0 };
  }
  const norm = normalizeMoveSequence(moves.slice(0, 14));
  const normStr = norm.map(sqToCoord).join('');

  for (const entry of NORMALIZED_BOOK) {
    if (normStr.startsWith(entry.key)) {
      return {
        name: entry.name,
        family: entry.family,
        bookDepth: entry.length,
      };
    }
  }

  // Fallback classification based on 2nd move relative to F5
  if (norm.length >= 2) {
    const m2 = sqToCoord(norm[1]);
    if (m2 === 'D6') return { name: 'Perpendicular', family: 'Perpendicular', bookDepth: 2 };
    if (m2 === 'F6' || m2 === 'D4' || m2 === 'E3') return { name: 'Diagonal', family: 'Diagonal', bookDepth: 2 };
    if (m2 === 'F4' || m2 === 'E6') return { name: 'Parallel', family: 'Parallel', bookDepth: 2 };
  }

  return { name: 'Unusual Opening', family: 'Custom', bookDepth: 1 };
}

export function getBookTip(family) {
  const tips = {
    Diagonal: 'Focus on keeping your disc count low early and fighting for central tempo around E3/F4/D3.',
    Perpendicular: 'Avoid creating early outside walls; steer toward quiet center flips before contesting edges.',
    Parallel: 'Watch edge traps closely — Parallel lines turn sharp fast if you take a C-square too early.',
    Custom: 'Stick to quiet center responses and preserve at least 5+ legal moves during the first 12 plies.',
  };
  return tips[family] || tips.Custom;
}
