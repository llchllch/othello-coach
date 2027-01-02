import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Home, Cpu, Target, BarChart3, Upload, Download } from 'lucide-react';
import TodayView from './components/TodayView.jsx';
import ReviewView from './components/ReviewView.jsx';
import PuzzlesView from './components/PuzzlesView.jsx';
import StatsView from './components/StatsView.jsx';
import ImportView from './components/ImportView.jsx';
import {
  loadAllData,
  saveGame,
  removeGame,
  saveAnalysis,
  savePuzzle,
  saveSetting,
  clearSampleGames,
} from './data/db.js';
import { buildSeedGames } from './data/seedGames.js';
import { updatePuzzleSchedule } from './utils/coaching.js';
import { senseiEngine } from './engine/senseiEngine.js';

function sortGames(list) {
  return [...list].sort((a, b) => {
    const aSample = a.isSample ? 1 : 0;
    const bSample = b.isSample ? 1 : 0;
    if (aSample !== bSample) return aSample - bSample;
    const dateDiff = (b.date || '').localeCompare(a.date || '');
    if (dateDiff !== 0) return dateDiff;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

export default function App() {
  const [tab, setTab] = useState('today');
  const [username, setUsername] = useState('yourboss');
  const [timeControl, setTimeControl] = useState('all');

  const [games, setGames] = useState([]);
  const [analysisMap, setAnalysisMap] = useState({});
  const [puzzles, setPuzzles] = useState([]);
  const [selectedGameId, setSelectedGameId] = useState(null);
  const [loaded, setLoaded] = useState(false);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [progress, setProgress] = useState(null);
  const [engineNotice, setEngineNotice] = useState(null);
  const [shareText, setShareText] = useState('');
  const [installPrompt, setInstallPrompt] = useState(null);

  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    try {
      await installPrompt.userChoice;
    } catch {
      // ignore
    }
    setInstallPrompt(null);
  };

  const workerRef = useRef(null);
  const reqIdRef = useRef(0);
  const activeReqRef = useRef(0);
  const pendingRef = useRef(new Map());

  // Initialize Web Worker (built-in JS fallback & fast offline review)
  useEffect(() => {
    const worker = new Worker(new URL('./engine/engineWorker.js', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (event) => {
      const { type, requestId, payload, error } = event.data;
      if (type === 'PROGRESS') {
        if (requestId === activeReqRef.current) setProgress(payload);
      } else if (type === 'RESULT') {
        const resolver = pendingRef.current.get(requestId);
        if (resolver) {
          resolver.resolve(payload);
          pendingRef.current.delete(requestId);
        }
      } else if (type === 'ERROR') {
        const resolver = pendingRef.current.get(requestId);
        if (resolver) {
          resolver.reject(new Error(error));
          pendingRef.current.delete(requestId);
        }
      }
    };
    workerRef.current = worker;
    return () => worker.terminate();
  }, []);

  // Load persisted data or seed 6 verified sample games on first launch
  useEffect(() => {
    let active = true;
    (async () => {
      const data = await loadAllData();
      if (!active) return;

      const savedUser = data.settings?.username || 'yourboss';
      setUsername(savedUser);

      let initialGames = data.games;
      if (initialGames.length === 0 && !data.settings?.seeded) {
        initialGames = buildSeedGames(savedUser);
        for (const g of initialGames) await saveGame(g);
        await saveSetting('seeded', true);
      }

      const sorted = sortGames(initialGames);
      setGames(sorted);
      setAnalysisMap(data.analysisMap || {});
      setPuzzles(data.puzzles || []);
      if (sorted[0]) setSelectedGameId(sorted[0].id);

      // Handle Android/iOS PWA share_target URL params
      const params = new URLSearchParams(window.location.search);
      const shared = params.get('text') || params.get('url') || params.get('title');
      if (shared) {
        setShareText(shared);
        setTab('import');
      }

      setLoaded(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  const analyzeGame = useCallback(async (game, mode = 'sensei') => {
    if (!game) return;
    const requestId = ++reqIdRef.current;
    activeReqRef.current = requestId;
    senseiEngine.stop();
    setEngineNotice(null);
    setIsAnalyzing(true);
    setProgress({ current: 0, total: game.moves.length, moveCoord: '…', engine: mode === 'sensei' ? 'Sensei WASM' : 'Bitboard' });

    try {
      let result = null;
      if (mode === 'sensei') {
        try {
          if (senseiEngine.status !== 'ready') {
            setEngineNotice({ type: 'info', text: 'Loading built-in Othello Sensei WASM engine (cached after first load)…' });
          }
          result = await senseiEngine.analyzeGame(game, {
            timePerMoveSec: 0.22,
            onProgress: (p) => {
              if (requestId === activeReqRef.current) setProgress(p);
            },
            shouldCancel: () => requestId !== activeReqRef.current,
          });
          if (requestId === activeReqRef.current) {
            setEngineNotice({ type: 'success', text: 'Analyzed with built-in Othello Sensei WASM (pattern eval + opening book).' });
          }
        } catch (err) {
          if (requestId !== activeReqRef.current) return;
          setEngineNotice({
            type: 'info',
            text: `Sensei WASM unavailable (${err?.message || 'error'}). Falling back to built-in JS Deep engine.`,
          });
          mode = 'deep';
        }
      }

      if (!result) {
        if (!workerRef.current) return;
        result = await new Promise((resolve, reject) => {
          pendingRef.current.set(requestId, { resolve, reject });
          workerRef.current.postMessage({
            type: 'ANALYZE_GAME',
            requestId,
            payload: { game, mode },
          });
        });
      }

      // Ignore stale results if user started analyzing a newer game
      if (requestId !== activeReqRef.current) return;

      await saveAnalysis(result);
      setAnalysisMap((prev) => ({ ...prev, [game.id]: result }));
      setPuzzles((prev) => {
        const withoutGame = prev.filter((p) => p.gameId !== game.id);
        return [...withoutGame, ...(result.puzzles || [])];
      });
    } catch (err) {
      if (err?.message !== 'Cancelled') {
        console.error('Analysis failed:', err);
      }
    } finally {
      if (requestId === activeReqRef.current) {
        setIsAnalyzing(false);
        setProgress(null);
      }
    }
  }, []);

  const handleUsernameChange = async (next) => {
    setUsername(next);
    await saveSetting('username', next);
  };

  const handleAddGame = async (game) => {
    await saveGame(game);
    setGames((prev) => sortGames([game, ...prev]));
    setSelectedGameId(game.id);
    setTab('review');
    // Run built-in Othello Sensei WASM automatically on import
    analyzeGame(game, 'sensei');
  };

  const handleSwapColor = async (gameId) => {
    const target = games.find((g) => g.id === gameId);
    if (!target) return;
    const nextColor = target.playerColor === 'B' ? 'W' : 'B';
    const pScore = nextColor === 'B' ? target.blackScore : target.whiteScore;
    const oScore = nextColor === 'B' ? target.whiteScore : target.blackScore;
    const updated = {
      ...target,
      playerColor: nextColor,
      result: pScore > oScore ? 'win' : pScore < oScore ? 'loss' : 'draw',
    };
    await saveGame(updated);
    setGames((prev) => prev.map((g) => (g.id === gameId ? updated : g)));
    setSelectedGameId(gameId);
    analyzeGame(updated, analysisMap[gameId]?.mode || 'sensei');
  };

  const handleDeleteGame = async (gameId) => {
    await removeGame(gameId);
    setGames((prev) => {
      const next = prev.filter((g) => g.id !== gameId);
      if (selectedGameId === gameId) setSelectedGameId(next[0]?.id || null);
      return next;
    });
    setAnalysisMap((prev) => {
      const copy = { ...prev };
      delete copy[gameId];
      return copy;
    });
    setPuzzles((prev) => prev.filter((p) => p.gameId !== gameId));
  };

  const handleClearSamples = async () => {
    await clearSampleGames();
    const data = await loadAllData();
    const sorted = sortGames(data.games);
    setGames(sorted);
    setAnalysisMap(data.analysisMap || {});
    setPuzzles(data.puzzles || []);
    setSelectedGameId(sorted[0]?.id || null);
  };

  const handleAnswerPuzzle = async (puzzle, solved) => {
    const updated = updatePuzzleSchedule(puzzle, solved);
    await savePuzzle(updated);
    setPuzzles((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleOpenGame = (gameId) => {
    setSelectedGameId(gameId);
    setTab('review');
  };

  const handleAnalyzeLatest = () => {
    const latest = games.find((g) => !g.isSample && !analysisMap[g.id]) || games.find((g) => !analysisMap[g.id]) || games[0];
    if (latest) {
      setSelectedGameId(latest.id);
      setTab('review');
      analyzeGame(latest, 'sensei');
    }
  };

  const handleAnalyzeAll = async () => {
    const pending = games.filter((g) => !analysisMap[g.id]);
    if (pending.length === 0 || isAnalyzing) return;
    setTab('review');
    for (const g of pending) {
      setSelectedGameId(g.id);
      await analyzeGame(g, 'sensei');
    }
  };

  const duePuzzlesCount = puzzles.filter((p) => (p.dueAt || 0) <= Date.now()).length;
  const sampleCount = games.filter((g) => g.isSample).length;

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <span className="brand-dot-w" />
            <span className="brand-dot-b" />
            <span className="brand-dot-b" />
            <span className="brand-dot-w" />
          </div>
          <span className="brand-title">OthelloCoach</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {installPrompt && (
            <button type="button" className="btn btn-primary btn-sm" onClick={handleInstallClick}>
              <Download size={13} /> Install
            </button>
          )}
          <div className="player-chip">
            <span>Quest</span>
            <strong>{username || 'Player'}</strong>
          </div>
        </div>
      </header>

      <main className="app-main">
        {!loaded ? (
          <div className="empty-state">Loading your game archive…</div>
        ) : (
          <>
            {tab === 'today' && (
              <TodayView
                games={games}
                analysisMap={analysisMap}
                puzzles={puzzles}
                timeControl={timeControl}
                onTimeControlChange={setTimeControl}
                onOpenGame={handleOpenGame}
                onNavigate={setTab}
                isAnalyzing={isAnalyzing}
                onAnalyzeLatest={handleAnalyzeLatest}
                onAnalyzeAll={handleAnalyzeAll}
              />
            )}
            {tab === 'review' && (
              <ReviewView
                games={games}
                selectedGameId={selectedGameId}
                onSelectGame={setSelectedGameId}
                analysisMap={analysisMap}
                onAnalyzeGame={analyzeGame}
                onSwapColor={handleSwapColor}
                onDeleteGame={handleDeleteGame}
                isAnalyzing={isAnalyzing}
                progress={progress}
                engineNotice={engineNotice}
              />
            )}
            {tab === 'puzzles' && (
              <PuzzlesView
                puzzles={puzzles}
                games={games}
                analysisMap={analysisMap}
                onAnswerPuzzle={handleAnswerPuzzle}
                onNavigate={setTab}
              />
            )}
            {tab === 'stats' && (
              <StatsView
                games={games}
                analysisMap={analysisMap}
                timeControl={timeControl}
                onTimeControlChange={setTimeControl}
              />
            )}
            {tab === 'import' && (
              <ImportView
                username={username}
                onUsernameChange={handleUsernameChange}
                onAddGame={handleAddGame}
                onClearSamples={handleClearSamples}
                sampleCount={sampleCount}
                initialShareText={shareText}
              />
            )}
          </>
        )}
      </main>

      <nav className="bottom-nav" aria-label="Primary navigation">
        {[
          { id: 'today', label: 'Today', Icon: Home },
          { id: 'review', label: 'Review', Icon: Cpu },
          { id: 'puzzles', label: 'Puzzles', Icon: Target, badge: duePuzzlesCount },
          { id: 'stats', label: 'Trends', Icon: BarChart3 },
          { id: 'import', label: 'Import', Icon: Upload },
        ].map(({ id, label, Icon, badge }) => (
          <button
            key={id}
            type="button"
            className={`nav-btn ${tab === id ? 'active' : ''}`}
            onClick={() => setTab(id)}
          >
            <Icon size={19} strokeWidth={tab === id ? 2.4 : 1.9} />
            <span>{label}</span>
            {badge > 0 && <span className="nav-badge">{badge > 99 ? '99+' : badge}</span>}
          </button>
        ))}
      </nav>
    </div>
  );
}
