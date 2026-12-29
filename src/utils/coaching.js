// Tailored coaching analytics: Daily Coaching Brief, Opening Repertoire,
// Positional Theme Breakdown, Day-to-day Trends, and Spaced-Repetition Scheduler.

import { identifyOpening } from '../engine/openings.js';

export const THEME_LABELS = {
  corner: { label: 'Corners', desc: 'Securing corners and building stable anchors', positive: true },
  'x-square': { label: 'X-Squares', desc: 'Playing diagonally next to an empty corner', positive: false },
  'c-square': { label: 'C-Squares', desc: 'Stepping on an edge square next to an empty corner', positive: false },
  mobility: { label: 'Mobility', desc: 'Keeping your legal moves higher than opponent\'s', positive: false },
  frontier: { label: 'Frontier / Loud Moves', desc: 'Flipping too many exposed discs too early', positive: false },
  'quiet-move': { label: 'Quiet Moves', desc: 'Low-frontier flips that preserve tempo', positive: true },
  edge: { label: 'Edge Play', desc: 'Contested edge shaping and balanced walls', positive: true },
  parity: { label: 'Endgame Parity', desc: 'Moving last in odd-empty regions', positive: false },
};

export function filterGamesByTimeControl(games, tc) {
  if (!tc || tc === 'all') return games;
  return games.filter((g) => g.timeControl === tc);
}

export function computeSummaryStats(games, analysisMap) {
  const total = games.length;
  const wins = games.filter((g) => g.result === 'win').length;
  const losses = games.filter((g) => g.result === 'loss').length;
  const draws = games.filter((g) => g.result === 'draw').length;
  const winRate = total > 0 ? Math.round((wins / total) * 100) : 0;

  const margins = games.map((g) => {
    const p = g.playerColor === 'B' ? g.blackScore : g.whiteScore;
    const o = g.playerColor === 'B' ? g.whiteScore : g.blackScore;
    return p - o;
  });
  const avgMargin = total > 0 ? Math.round((margins.reduce((a, b) => a + b, 0) / total) * 10) / 10 : 0;

  // Color bias
  const blackGames = games.filter((g) => g.playerColor === 'B');
  const whiteGames = games.filter((g) => g.playerColor === 'W');
  const blackWinRate = blackGames.length
    ? Math.round((blackGames.filter((g) => g.result === 'win').length / blackGames.length) * 100)
    : 0;
  const whiteWinRate = whiteGames.length
    ? Math.round((whiteGames.filter((g) => g.result === 'win').length / whiteGames.length) * 100)
    : 0;

  // Current streak (sorted newest first)
  const sorted = [...games].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0));
  let streak = 0;
  let streakType = null;
  for (const g of sorted) {
    if (g.result === 'draw') break;
    if (streakType === null) {
      streakType = g.result;
      streak = 1;
    } else if (g.result === streakType) {
      streak++;
    } else {
      break;
    }
  }

  // Average accuracy across analyzed games
  const analyzed = games.map((g) => analysisMap[g.id]).filter(Boolean);
  const avgAccuracy = analyzed.length
    ? Math.round((analyzed.reduce((s, a) => s + a.accuracy, 0) / analyzed.length) * 10) / 10
    : null;
  const avgLoss = analyzed.length
    ? Math.round((analyzed.reduce((s, a) => s + a.avgLoss, 0) / analyzed.length) * 10) / 10
    : null;

  const totalBlunders = analyzed.reduce((s, a) => s + (a.counts?.blunder || 0), 0);
  const totalMistakes = analyzed.reduce((s, a) => s + (a.counts?.mistake || 0), 0);

  // Latest rating
  const rated = sorted.filter((g) => typeof g.rating === 'number');
  const latestRating = rated.length > 0 ? rated[0].rating : null;

  return {
    total,
    wins,
    losses,
    draws,
    winRate,
    avgMargin,
    blackCount: blackGames.length,
    whiteCount: whiteGames.length,
    blackWinRate,
    whiteWinRate,
    streak,
    streakType,
    analyzedCount: analyzed.length,
    avgAccuracy,
    avgLoss,
    totalBlunders,
    totalMistakes,
    latestRating,
  };
}

export function computeOpeningRepertoire(games, analysisMap) {
  const map = new Map();
  for (const g of games) {
    const analysis = analysisMap[g.id];
    const opening = analysis?.opening || identifyOpening(g.moves);
    const key = opening.name;
    if (!map.has(key)) {
      map.set(key, {
        name: opening.name,
        family: opening.family,
        games: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        accSum: 0,
        accCount: 0,
        deviations: [],
      });
    }
    const row = map.get(key);
    row.games++;
    if (g.result === 'win') row.wins++;
    else if (g.result === 'loss') row.losses++;
    else row.draws++;
    if (analysis) {
      row.accSum += analysis.accuracy;
      row.accCount++;
      if (analysis.opening?.firstDeviationPly) {
        row.deviations.push(analysis.opening.firstDeviationPly);
      }
    }
  }

  return Array.from(map.values())
    .map((r) => ({
      ...r,
      winRate: r.games ? Math.round((r.wins / r.games) * 100) : 0,
      avgAccuracy: r.accCount ? Math.round((r.accSum / r.accCount) * 10) / 10 : null,
      avgDevPly: r.deviations.length
        ? Math.round(r.deviations.reduce((a, b) => a + b, 0) / r.deviations.length)
        : null,
    }))
    .sort((a, b) => b.games - a.games || a.winRate - b.winRate);
}

export function computePositionalThemes(games, analysisMap) {
  const stats = {};
  for (const key of Object.keys(THEME_LABELS)) {
    stats[key] = { key, ...THEME_LABELS[key], errors: 0, totalLoss: 0, count: 0 };
  }

  for (const g of games) {
    const a = analysisMap[g.id];
    if (!a?.moveEvals) continue;
    for (const m of a.moveEvals) {
      if (!m.isPlayer || !m.themes) continue;
      for (const t of m.themes) {
        if (!stats[t]) continue;
        stats[t].count++;
        if (m.tag === 'inaccuracy' || m.tag === 'mistake' || m.tag === 'blunder') {
          stats[t].errors++;
          stats[t].totalLoss += m.loss;
        }
      }
    }
  }

  return Object.values(stats)
    .map((s) => ({
      ...s,
      avgLoss: s.errors > 0 ? Math.round((s.totalLoss / s.errors) * 10) / 10 : 0,
      errorRate: s.count > 0 ? Math.round((s.errors / s.count) * 100) : 0,
    }))
    .sort((a, b) => b.totalLoss - a.totalLoss);
}

export function computeDailyTrends(games, analysisMap) {
  const byDay = new Map();
  const sorted = [...games].sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.createdAt || 0) - (b.createdAt || 0));

  for (const g of sorted) {
    const day = g.date || new Date(g.createdAt || Date.now()).toISOString().slice(0, 10);
    if (!byDay.has(day)) {
      byDay.set(day, { date: day, games: 0, wins: 0, rating: null, accSum: 0, accCount: 0 });
    }
    const row = byDay.get(day);
    row.games++;
    if (g.result === 'win') row.wins++;
    if (typeof g.rating === 'number') row.rating = g.rating;
    const a = analysisMap[g.id];
    if (a) {
      row.accSum += a.accuracy;
      row.accCount++;
    }
  }

  return Array.from(byDay.values()).map((d) => ({
    ...d,
    winRate: d.games ? Math.round((d.wins / d.games) * 100) : 0,
    avgAccuracy: d.accCount ? Math.round((d.accSum / d.accCount) * 10) / 10 : null,
  }));
}

export function buildDailyCoachingBrief(games, analysisMap, puzzles) {
  const summary = computeSummaryStats(games, analysisMap);
  const themes = computePositionalThemes(games, analysisMap);
  const openings = computeOpeningRepertoire(games, analysisMap);
  const duePuzzles = puzzles.filter((p) => (p.dueAt || 0) <= Date.now()).length;

  const habits = [];

  // Top costly theme from analyzed games
  const costlyThemes = themes.filter((t) => t.errors > 0 && t.totalLoss >= 2);
  if (costlyThemes.length > 0) {
    const top = costlyThemes[0];
    const adviceMap = {
      'x-square': 'Pause 2 seconds before every X-square move. Only step on it if it creates a forced corner takeback or locks out the diagonal.',
      'c-square': 'Avoid early C-squares when the corner is open — they hand opponents a wedge/edge tempo. Look for an interior quiet move first.',
      mobility: 'Several losses came from letting your legal move count drop below 3. Count opponent replies before making a multi-disc flip.',
      frontier: 'You flipped too many exterior discs in the midgame. Aim for quiet moves that flip 1–2 internal discs and leave zero new frontier.',
      parity: 'Watch odd-empty regions in the final 16 moves. Leaving even parity lets your opponent take the last move in each zone.',
      edge: 'Check whether your edge move creates an unbalanced 3- or 5-disc wing before placing it.',
      corner: 'Verify stable follow-ups after taking a corner — don’t rush to flip back too early if you lose tempo.',
    };
    habits.push({
      title: `Fix ${top.label} (${top.errors} error${top.errors > 1 ? 's' : ''})`,
      body: adviceMap[top.key] || `Cost ${top.totalLoss.toFixed(1)} discs across your analyzed games.`,
      metric: `-${top.totalLoss.toFixed(1)} discs`,
      severity: top.totalLoss >= 12 ? 'high' : 'medium',
    });
  }

  // Opening habit
  const weakOpening = openings.find((o) => o.games >= 1 && o.winRate < 50);
  if (weakOpening && habits.length < 2) {
    habits.push({
      title: `Tighten ${weakOpening.name}`,
      body: weakOpening.avgDevPly
        ? `You leave optimal play around ply ${weakOpening.avgDevPly} in ${weakOpening.name} (${weakOpening.winRate}% win rate). Drill your first 10 moves.`
        : `Your score in ${weakOpening.name} is ${weakOpening.winRate}%. Focus on low disc count and central tempo early.`,
      metric: `${weakOpening.winRate}% WR`,
      severity: 'medium',
    });
  }

  // Color bias habit
  if (habits.length < 2 && summary.blackCount >= 2 && summary.whiteCount >= 2) {
    const gap = Math.abs(summary.blackWinRate - summary.whiteWinRate);
    if (gap >= 25) {
      const weaker = summary.blackWinRate < summary.whiteWinRate ? 'Black' : 'White';
      habits.push({
        title: `Balance your ${weaker} play`,
        body: `You win ${summary.blackWinRate}% as Black vs ${summary.whiteWinRate}% as White. Review your ${weaker} openings today.`,
        metric: `${gap}% gap`,
        severity: 'low',
      });
    }
  }

  if (habits.length === 0) {
    habits.push({
      title: 'Run Deep Review on your latest game',
      body: 'Import or analyze a game with the built-in bitboard engine to unlock personalized habits and blunder puzzles.',
      metric: 'Ready',
      severity: 'low',
    });
  }

  return {
    habits: habits.slice(0, 2),
    duePuzzles,
    summary,
  };
}

// Leitner / SM-2 lite update for blunder puzzles
export function updatePuzzleSchedule(puzzle, solved) {
  const now = Date.now();
  const attempts = (puzzle.attempts || 0) + 1;

  if (solved) {
    const nextBox = Math.min(5, (puzzle.box || 1) + 1);
    const intervalMap = { 1: 0.25, 2: 1, 3: 3, 4: 7, 5: 14 };
    const intervalDays = intervalMap[nextBox] || 1;
    return {
      ...puzzle,
      attempts,
      solvedCount: (puzzle.solvedCount || 0) + 1,
      box: nextBox,
      intervalDays,
      dueAt: now + intervalDays * 24 * 60 * 60 * 1000,
      lastResult: 'solved',
      lastPracticedAt: now,
    };
  } else {
    return {
      ...puzzle,
      attempts,
      box: 1,
      intervalDays: 0,
      dueAt: now + 5 * 60 * 1000, // Retry in 5 min
      lastResult: 'missed',
      lastPracticedAt: now,
    };
  }
}

export function buildTrainingPlan(games, analysisMap, puzzles) {
  const realGames = games.filter((g) => !g.isSample);
  const pool = realGames.length > 0 ? realGames : games;
  const themes = computePositionalThemes(pool, analysisMap);
  const openings = computeOpeningRepertoire(pool, analysisMap);
  const duePuzzles = puzzles.filter((p) => (p.dueAt || 0) <= Date.now()).length;

  const topTheme = themes.find((t) => t.errors > 0) || null;
  const weakOpening = [...openings].sort((a, b) => a.winRate - b.winRate)[0] || null;
  const plan = [];

  if (duePuzzles > 0) {
    plan.push({
      id: 'drills',
      tag: 'Daily · 5 min',
      title: `Clear ${duePuzzles} blunder puzzle${duePuzzles === 1 ? '' : 's'}`,
      detail: 'Replay the exact positions you missed until they hit Leitner Box 4+.',
      action: 'puzzles',
    });
  }

  if (topTheme) {
    plan.push({
      id: 'theme',
      tag: 'Focus Skill',
      title: `Eliminate ${topTheme.label} errors`,
      detail: `Cost -${topTheme.totalLoss.toFixed(1)} discs (${topTheme.errors} errors). Review these moves with the built-in Sensei WASM engine and check top 2 alternatives.`,
      action: 'stats',
    });
  }

  if (weakOpening) {
    plan.push({
      id: 'opening',
      tag: 'Opening Study',
      title: `Review ${weakOpening.name} (${weakOpening.winRate}% WR)`,
      detail: weakOpening.avgDevPly
        ? `Re-run plies 1–${Math.max(10, weakOpening.avgDevPly + 2)} with built-in Sensei WASM book evaluations to lock in your responses.`
        : 'Study the first 10 moves of this line with the built-in Sensei WASM opening book.',
      action: 'review',
    });
  }

  plan.push({
    id: 'endgame',
    tag: '2× / Week · 10 min',
    title: 'Exact Endgame Reading (last 10–14 empties)',
    detail: 'Pause at 12 empties in Review, estimate the final disc count, then verify with built-in Sensei WASM.',
    action: 'review',
  });

  return {
    sourceLabel: realGames.length > 0 ? `Based on ${realGames.length} real game(s)` : `Based on ${games.length} sample game(s)`,
    items: plan.slice(0, 4),
  };
}
