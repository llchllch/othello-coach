import React, { useState } from 'react';
import { RefreshCw, ClipboardPaste, Download, Trash2, PlaySquare } from 'lucide-react';
import Board from './Board.jsx';
import { parseOthelloQuestText } from '../data/parser.js';
import { attemptOthelloQuestSync } from '../data/sync.js';
import { exportBackup } from '../data/db.js';
import { BLACK, replayGame, sqToCoord } from '../engine/bitboard.js';

export default function ImportView({
  username,
  onUsernameChange,
  onAddGame,
  onClearSamples,
  sampleCount,
  initialShareText = '',
}) {
  const [syncStatus, setSyncStatus] = useState(null);
  const [syncing, setSyncing] = useState(false);

  const [pasteText, setPasteText] = useState(initialShareText);
  const [overrideColor, setOverrideColor] = useState(''); // '' = pick required if not detected
  const [overrideTC, setOverrideTC] = useState('blitz');
  const [overrideOpp, setOverrideOpp] = useState('');
  const [overrideRating, setOverrideRating] = useState('');
  const [importMsg, setImportMsg] = useState(null);

  const livePreview = pasteText.trim() ? parseOthelloQuestText(pasteText, username) : null;
  const effectiveColor =
    overrideColor === 'B' || overrideColor === 'W'
      ? overrideColor
      : livePreview?.colorDetected
        ? livePreview.game.playerColor
        : null;

  // Interactive quick board logger
  const [manualOpen, setManualOpen] = useState(false);
  const [manualMoves, setManualMoves] = useState([]);
  const manualStates = replayGame(manualMoves);
  const manualCurr = manualStates[manualStates.length - 1];
  const manualLegal = manualCurr.turn === BLACK ? manualCurr.legalBlack : manualCurr.legalWhite;

  const handleSync = async () => {
    setSyncing(true);
    setSyncStatus(null);
    const res = await attemptOthelloQuestSync(username);
    setSyncStatus(res);
    setSyncing(false);

    if (res.ok && res.games.length > 0) {
      for (const raw of res.games) {
        const moveStr = typeof raw === 'string' ? raw : raw.moves || raw.transcript || '';
        const parsed = parseOthelloQuestText(moveStr, username);
        if (parsed.ok) {
          await onAddGame({ ...parsed.game, source: 'sync' });
        }
      }
    }
  };

  const handlePasteImport = async () => {
    setImportMsg(null);
    const res = parseOthelloQuestText(pasteText, username);
    if (!res.ok) {
      setImportMsg({ type: 'error', text: res.error });
      return;
    }

    const chosenColor = overrideColor === 'B' || overrideColor === 'W'
      ? overrideColor
      : res.colorDetected
        ? res.game.playerColor
        : null;

    if (!chosenColor) {
      setImportMsg({
        type: 'error',
        text: `No player names found in this move string (Black ${res.game.blackScore} – White ${res.game.whiteScore}). Tap "I played Black" or "I played White" above first.`,
      });
      return;
    }

    const g = { ...res.game };
    g.playerColor = chosenColor;
    g.timeControl = overrideTC === 'standard' ? 'standard' : 'blitz';
    if (overrideOpp.trim()) g.opponent = overrideOpp.trim();
    if (overrideRating.trim() && !isNaN(parseInt(overrideRating, 10))) {
      g.rating = parseInt(overrideRating, 10);
    }
    const pScore = g.playerColor === 'B' ? g.blackScore : g.whiteScore;
    const oScore = g.playerColor === 'B' ? g.whiteScore : g.blackScore;
    g.result = pScore > oScore ? 'win' : pScore < oScore ? 'loss' : 'draw';

    await onAddGame(g);
    setPasteText('');
    setOverrideColor('');
    setImportMsg({
      type: 'success',
      text: `Imported as ${g.playerColor === 'B' ? 'Black' : 'White'} (${pScore}–${oScore}, ${g.result.toUpperCase()}). Opening Review…`,
    });
  };

  const handleSaveManual = async () => {
    if (manualMoves.length < 4) {
      setImportMsg({ type: 'error', text: 'Play at least 4 moves before saving.' });
      return;
    }
    if (overrideColor !== 'B' && overrideColor !== 'W') {
      setImportMsg({ type: 'error', text: 'Select whether you played Black or White first.' });
      return;
    }
    const moveString = manualMoves.map(sqToCoord).join('');
    const res = parseOthelloQuestText(moveString, username);
    if (!res.ok) {
      setImportMsg({ type: 'error', text: res.error });
      return;
    }
    const g = {
      ...res.game,
      source: 'manual',
      playerColor: overrideColor,
      timeControl: overrideTC === 'standard' ? 'standard' : 'blitz',
      opponent: overrideOpp.trim() || 'Opponent',
      rating: overrideRating ? parseInt(overrideRating, 10) : null,
    };
    const pScore = g.playerColor === 'B' ? g.blackScore : g.whiteScore;
    const oScore = g.playerColor === 'B' ? g.whiteScore : g.blackScore;
    g.result = pScore > oScore ? 'win' : pScore < oScore ? 'loss' : 'draw';
    await onAddGame(g);
    setManualMoves([]);
    setManualOpen(false);
  };

  const handleExport = async () => {
    const json = await exportBackup();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `othellocoach-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div>
        <h1 style={{ fontSize: 19, margin: 0, letterSpacing: '-0.02em' }}>Import & Sync</h1>
        <p className="section-sub">Othello Quest share-text paste & manual logger — analyzed in-app by Sensei WASM</p>
      </div>

      {/* Othello Quest Sync */}
      <section className="surface">
        <div className="section-head" style={{ marginBottom: 8 }}>
          <h2 className="section-title">Othello Quest Account</h2>
          <span className="pill pill-muted">Profile</span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            type="text"
            className="input"
            value={username}
            onChange={(e) => onUsernameChange(e.target.value)}
            placeholder="Othello Quest username"
            aria-label="Othello Quest username"
          />
          <button type="button" className="btn btn-primary" onClick={handleSync} disabled={syncing}>
            <RefreshCw size={15} className={syncing ? 'spin' : ''} /> {syncing ? 'Syncing…' : 'Sync'}
          </button>
        </div>
        {syncStatus && (
          <div className={`banner ${syncStatus.ok ? 'success' : 'info'}`} style={{ marginTop: 10 }}>
            {syncStatus.message}
          </div>
        )}
      </section>

      {/* Paste / Share-Sheet Import */}
      <section className="surface">
        <div className="section-head" style={{ marginBottom: 8 }}>
          <h2 className="section-title">Paste Move String / Share Text</h2>
          <ClipboardPaste size={15} color="var(--accent)" />
        </div>
        <label className="field-label" htmlFor="oq-paste">
          In Othello Quest: open a finished game → Share / Copy record → paste below
        </label>
        <textarea
          id="oq-paste"
          className="textarea"
          value={pasteText}
          onChange={(e) => setPasteText(e.target.value)}
          placeholder="Example: E6F4E3D6C5... or full share text with player names"
        />

        {livePreview?.ok && (
          <div className={`banner ${effectiveColor ? 'success' : 'info'}`} style={{ marginTop: 10 }}>
            <div className="flex-between" style={{ marginBottom: 4 }}>
              <strong>
                Final Score: Black {livePreview.game.blackScore} – White {livePreview.game.whiteScore}
              </strong>
              <span className="mono">{livePreview.game.moves.length} moves</span>
            </div>
            {!livePreview.colorDetected && !overrideColor && (
              <div style={{ fontSize: 12 }}>
                Raw move string has no player names — pick whether you played <strong>Black</strong> or <strong>White</strong> below.
              </div>
            )}
          </div>
        )}

        <div style={{ marginTop: 10 }}>
          <label className="field-label">Which side did you play?</label>
          <div className="gap-sm">
            <button
              type="button"
              className={`btn ${effectiveColor === 'B' ? 'btn-primary' : ''}`}
              style={{ flex: 1 }}
              onClick={() => setOverrideColor('B')}
            >
              I played Black{livePreview?.ok ? ` (${livePreview.game.blackScore})` : ''}
            </button>
            <button
              type="button"
              className={`btn ${effectiveColor === 'W' ? 'btn-primary' : ''}`}
              style={{ flex: 1 }}
              onClick={() => setOverrideColor('W')}
            >
              I played White{livePreview?.ok ? ` (${livePreview.game.whiteScore})` : ''}
            </button>
          </div>
        </div>

        <div className="form-grid" style={{ marginTop: 10 }}>
          <div>
            <label className="field-label" htmlFor="imp-tc">Time Control</label>
            <select id="imp-tc" className="select" value={overrideTC} onChange={(e) => setOverrideTC(e.target.value)}>
              <option value="blitz">Blitz (1m/2m)</option>
              <option value="standard">Standard (5m+)</option>
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="imp-opp">Opponent (optional)</label>
            <input id="imp-opp" className="input" value={overrideOpp} onChange={(e) => setOverrideOpp(e.target.value)} placeholder="e.g. rival_99" />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label className="field-label" htmlFor="imp-rating">Your Rating (optional)</label>
            <input id="imp-rating" className="input mono" inputMode="numeric" value={overrideRating} onChange={(e) => setOverrideRating(e.target.value)} placeholder="e.g. 1620" />
          </div>
        </div>

        {importMsg && (
          <div className={`banner ${importMsg.type}`} style={{ marginTop: 10 }}>
            {importMsg.text}
          </div>
        )}

        <button type="button" className="btn btn-primary" style={{ width: '100%', marginTop: 12 }} onClick={handlePasteImport}>
          Import & Review Game
        </button>
      </section>

      {/* Interactive Manual Logger */}
      <section className="surface">
        <div className="flex-between">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <PlaySquare size={15} color="var(--accent)" />
            <h2 className="section-title">Tap-Board Logger</h2>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => setManualOpen((o) => !o)}>
            {manualOpen ? 'Hide' : 'Open'}
          </button>
        </div>

        {manualOpen && (
          <div style={{ marginTop: 12 }}>
            <Board
              black={manualCurr.black}
              white={manualCurr.white}
              legalBB={manualLegal}
              lastMoveSq={manualCurr.moveSq}
              flippedBB={manualCurr.flipped}
              showLegal={true}
              onSquareClick={(sq) => setManualMoves((m) => [...m, sq])}
            />
            <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 8, wordBreak: 'break-all' }}>
              {manualMoves.length ? manualMoves.map(sqToCoord).join('') : 'Tap legal moves to record game…'}
            </div>
            <div className="gap-sm" style={{ marginTop: 10 }}>
              <button type="button" className="btn btn-sm" onClick={() => setManualMoves((m) => m.slice(0, -1))} disabled={!manualMoves.length}>
                Undo
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setManualMoves([])} disabled={!manualMoves.length}>
                Reset
              </button>
              <button type="button" className="btn btn-primary btn-sm" style={{ marginLeft: 'auto' }} onClick={handleSaveManual}>
                Save Game
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Data Management */}
      <section className="surface">
        <h2 className="section-title" style={{ marginBottom: 10 }}>Data & Backup</h2>
        <div className="gap-sm">
          <button type="button" className="btn" onClick={handleExport}>
            <Download size={14} /> Export JSON Backup
          </button>
          {sampleCount > 0 && (
            <button type="button" className="btn btn-danger" onClick={onClearSamples}>
              <Trash2 size={14} /> Clear {sampleCount} Sample Games
            </button>
          )}
        </div>
      </section>
    </>
  );
}
