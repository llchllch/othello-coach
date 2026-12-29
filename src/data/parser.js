// Smart Othello Quest transcript & move-string parser.
// Accepts:
//  - Raw compact move strings: f5d6c3d3c4...
//  - Spaced/numbered transcripts: 1. F5 2. D6 3. C3 ...
//  - Othello Quest share text with player names, ratings, scores, time control
//  - GGF / WTHOR-like snippets

import { coordToSq, sqToCoord, replayGame, BLACK, WHITE } from '../engine/bitboard.js';

export function extractMoveTokens(rawText) {
  if (!rawText) return [];
  // Look for sequences of coordinates like f5d6c3... or F5 D6 C3
  const compactMatch = rawText.replace(/\s+/g, '').match(/([a-hA-H][1-8]|PA|PS|--){6,}/g);
  let seq = '';
  if (compactMatch && compactMatch.length > 0) {
    // Pick the longest coordinate sequence
    seq = compactMatch.sort((a, b) => b.length - a.length)[0];
  } else {
    // Fallback: collect individual tokens in order
    const tokens = rawText.match(/\b([a-hA-H][1-8]|PA|PS|PASS)\b/gi) || [];
    seq = tokens.map((t) => (t.toUpperCase() === 'PASS' ? 'PA' : t)).join('');
  }

  const pairs = seq.match(/.{2}/g) || [];
  const moves = [];
  for (const p of pairs) {
    const up = p.toUpperCase();
    if (up === 'PA' || up === 'PS' || up === '--') {
      moves.push(-1);
    } else {
      const sq = coordToSq(up);
      if (sq >= 0) moves.push(sq);
    }
  }
  return moves;
}

export function validateMoves(moves) {
  if (!moves || moves.length === 0) {
    return { valid: false, error: 'No valid Othello moves found (expected format like F5D6C3...)', states: [] };
  }
  const states = replayGame(moves);
  const validMovesCount = states.length - 1;
  if (validMovesCount < 4) {
    return { valid: false, error: 'Too few legal moves found. Check your move string starting from D3/C4/F5/E6.', states };
  }
  const last = states[states.length - 1];
  return {
    valid: true,
    states,
    blackScore: last.blackCount,
    whiteScore: last.whiteCount,
    moveString: moves.map((m) => (m < 0 ? 'PA' : sqToCoord(m))).join(''),
    movesPlayed: validMovesCount,
    truncated: validMovesCount < moves.length,
  };
}

export function parseOthelloQuestText(rawText, defaultUsername = 'yourboss') {
  const text = (rawText || '').trim();
  if (!text) {
    return { ok: false, error: 'Paste an Othello Quest game record or move string.' };
  }

  const moves = extractMoveTokens(text);
  const check = validateMoves(moves);
  if (!check.valid) {
    return { ok: false, error: check.error };
  }

  // Try extracting metadata from share text
  const lower = text.toLowerCase();
  const userLower = (defaultUsername || 'yourboss').toLowerCase();

  let playerColor = null;
  let colorDetected = false;
  let tcDetected = false;
  let opponent = 'Opponent';
  let timeControl = 'blitz';
  let rating = null;
  let date = new Date().toISOString().slice(0, 10);

  // Time control hints
  if (/\b(5\s*min|5m|10\s*min|10m|standard|15\s*min)\b/i.test(text)) {
    timeControl = 'standard';
    tcDetected = true;
  } else if (/\b(1\s*min|1m|2\s*min|2m|blitz|30\s*s)\b/i.test(text)) {
    timeControl = 'blitz';
    tcDetected = true;
  }

  // Date hints (YYYY-MM-DD or YYYY/MM/DD)
  const dateMatch = text.match(/\b(20\d{2}[-/]\d{1,2}[-/]\d{1,2})\b/);
  if (dateMatch) {
    date = dateMatch[1].replace(/\//g, '-');
  }

  // Try parsing Black/White player lines e.g. "Black: yourboss (1620)" or "yourboss vs rival"
  const blackMatch = text.match(/black\s*[:\-]\s*([a-zA-Z0-9_.-]+)(?:\s*\((\d{3,4})\))?/i);
  const whiteMatch = text.match(/white\s*[:\-]\s*([a-zA-Z0-9_.-]+)(?:\s*\((\d{3,4})\))?/i);
  const vsMatch = text.match(/([a-zA-Z0-9_.-]+)\s*(?:\((\d{3,4})\))?\s+vs\.?\s+([a-zA-Z0-9_.-]+)(?:\s*\((\d{3,4})\))?/i);

  if (blackMatch && whiteMatch) {
    if (whiteMatch[1].toLowerCase() === userLower) {
      playerColor = 'W';
      colorDetected = true;
      opponent = blackMatch[1];
      rating = whiteMatch[2] ? parseInt(whiteMatch[2], 10) : null;
    } else if (blackMatch[1].toLowerCase() === userLower) {
      playerColor = 'B';
      colorDetected = true;
      opponent = whiteMatch[1];
      rating = blackMatch[2] ? parseInt(blackMatch[2], 10) : null;
    }
  } else if (vsMatch) {
    if (vsMatch[3].toLowerCase() === userLower) {
      playerColor = 'W';
      colorDetected = true;
      opponent = vsMatch[1];
      rating = vsMatch[4] ? parseInt(vsMatch[4], 10) : null;
    } else if (vsMatch[1].toLowerCase() === userLower) {
      playerColor = 'B';
      colorDetected = true;
      opponent = vsMatch[3];
      rating = vsMatch[2] ? parseInt(vsMatch[2], 10) : null;
    }
  } else if (lower.includes('white') && lower.includes(userLower) && lower.indexOf('white') < lower.indexOf(userLower)) {
    playerColor = 'W';
    colorDetected = true;
  } else if (lower.includes('black') && lower.includes(userLower) && lower.indexOf('black') < lower.indexOf(userLower)) {
    playerColor = 'B';
    colorDetected = true;
  }

  const resolvedColor = playerColor || 'B';
  const pScore = resolvedColor === 'B' ? check.blackScore : check.whiteScore;
  const oScore = resolvedColor === 'B' ? check.whiteScore : check.blackScore;
  const result = pScore > oScore ? 'win' : pScore < oScore ? 'loss' : 'draw';

  return {
    ok: true,
    colorDetected,
    tcDetected,
    game: {
      id: `oq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      source: 'paste',
      date,
      createdAt: Date.now(),
      player: defaultUsername || 'yourboss',
      playerColor: resolvedColor,
      opponent,
      timeControl,
      rating,
      blackScore: check.blackScore,
      whiteScore: check.whiteScore,
      result,
      moves: moves.slice(0, check.movesPlayed),
      moveString: check.moveString,
      truncated: check.truncated,
      isSample: false,
    },
  };
}
