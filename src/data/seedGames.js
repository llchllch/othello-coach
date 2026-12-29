// 6 verified, 100% legal sample Othello Quest games for `yourboss` so every
// feature (Review, Eval Graph, Daily Brief, Openings, Puzzles, Trends) works immediately.
// Clearly marked `isSample: true` and removable in 1 tap from the Import tab.

import { extractMoveTokens } from './parser.js';

function daysAgo(n) {
  const d = new Date(Date.now() - n * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

const RAW_SAMPLES = [
  {
    id: 'sample-1',
    date: daysAgo(5),
    opponent: 'kento_88',
    playerColor: 'B',
    timeControl: 'standard',
    rating: 1582,
    moveString: 'F5D6C3D3C4F3F4F6G3H3F2E3D2F1G6C5E2G5G1H1D7E1E6C8G4C6H2D1F7H6G2B5A5A6B4A4B3B6C7H5H4B7A8A2A3A7A1B2D8E7B8E8F8G8H8G7C2C1H7B1',
    blackScore: 38,
    whiteScore: 26,
  },
  {
    id: 'sample-2',
    date: daysAgo(4),
    opponent: 'disc_tempo',
    playerColor: 'B',
    timeControl: 'blitz',
    rating: 1568,
    moveString: 'F5F6E6F4E3F2E2C5G1D3G4G5C4E1H5G6F7C6F3B5D2H4D6H6H3H2G3D1E7D7C1D8F1C2B3F8E8B4A5A4A3A2H7H8A1B1C3H1G2B6G8G7B7A8B8C8C7A6A7B2',
    blackScore: 17,
    whiteScore: 47,
  },
  {
    id: 'sample-3',
    date: daysAgo(3),
    opponent: 'reversi_my',
    playerColor: 'W',
    timeControl: 'blitz',
    rating: 1554,
    moveString: 'F5F4E3F2E2D6C5B6F3G3B5C6E6F6G2H1G5C4B4G1C7B8F1G4A7D1H4E1D7H2F7F8G6H6G8C3E8D8E7H8C8H5C2A3A8D2H3B7H7C1B3A2G7A5A6PAD3A4A1PAB2',
    blackScore: 43,
    whiteScore: 20,
  },
  {
    id: 'sample-4',
    date: daysAgo(2),
    opponent: 'quiet_edge',
    playerColor: 'W',
    timeControl: 'standard',
    rating: 1571,
    moveString: 'D3C5F6D2C2F5E6F4E3D6C3G6C6C4D1B1D7E2E1C7C8D8G7B4B6B7E8F2F3F7H6B5A3E7G4A4B2A1A8H5G3G5B8G8A7A2H4C1H8F1F8A6G2H1H2G1B3H3A5H7',
    blackScore: 27,
    whiteScore: 37,
  },
  {
    id: 'sample-5',
    date: daysAgo(1),
    opponent: 'corner_fox',
    playerColor: 'W',
    timeControl: 'blitz',
    rating: 1589,
    moveString: 'C4C3D3C5B4D2C2C1E6F5E1D7F6B3D6E7A2G5B2C6F7A1B1A4H5A3D8D1F3E8A5C8E3A6C7F1G1H1PAF8B6B5B7G8G7H8H7E2F4H6G6F2H4A7A8B8G3H2G2G4PAH3',
    blackScore: 5,
    whiteScore: 59,
  },
  {
    id: 'sample-6',
    date: daysAgo(0),
    opponent: 'tiger_line',
    playerColor: 'B',
    timeControl: 'standard',
    rating: 1574,
    moveString: 'E6F4C3C4D3C2B2B3B4A1B1C1F3A2G3A5E3D2D1F5E2E1F1A3A4E7G5G1A6A7F2C5D7G4B5C6H3H4H5G6E8D6H7F6B6H6F7H8B7H2G2G8F8C8A8D8C7B8PAH1PAG7',
    blackScore: 4,
    whiteScore: 60,
  },
];

export function buildSeedGames(username = 'yourboss') {
  return RAW_SAMPLES.map((s, idx) => {
    const pScore = s.playerColor === 'B' ? s.blackScore : s.whiteScore;
    const oScore = s.playerColor === 'B' ? s.whiteScore : s.blackScore;
    const result = pScore > oScore ? 'win' : pScore < oScore ? 'loss' : 'draw';
    return {
      ...s,
      source: 'sample',
      player: username,
      result,
      moves: extractMoveTokens(s.moveString),
      createdAt: Date.now() - (RAW_SAMPLES.length - idx) * 3600 * 1000,
      isSample: true,
    };
  });
}
