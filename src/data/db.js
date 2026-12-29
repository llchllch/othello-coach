// IndexedDB storage wrapper for OthelloCoach with localStorage fallback.
const DB_NAME = 'othellocoach_db';
const DB_VERSION = 1;
const STORE_GAMES = 'games';
const STORE_ANALYSES = 'analyses';
const STORE_PUZZLES = 'puzzles';
const STORE_SETTINGS = 'settings';

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_GAMES)) {
        db.createObjectStore(STORE_GAMES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_ANALYSES)) {
        db.createObjectStore(STORE_ANALYSES, { keyPath: 'gameId' });
      }
      if (!db.objectStoreNames.contains(STORE_PUZZLES)) {
        db.createObjectStore(STORE_PUZZLES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function getAll(storeName) {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      const raw = localStorage.getItem(`${DB_NAME}_${storeName}`);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }
}

async function putItem(storeName, item) {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.put(item);
      req.onsuccess = () => resolve(item);
      req.onerror = () => reject(req.error);
    });
  } catch {
    const list = await getAll(storeName);
    const keyField = storeName === STORE_ANALYSES ? 'gameId' : storeName === STORE_SETTINGS ? 'key' : 'id';
    const idx = list.findIndex((x) => x[keyField] === item[keyField]);
    if (idx >= 0) list[idx] = item;
    else list.push(item);
    localStorage.setItem(`${DB_NAME}_${storeName}`, JSON.stringify(list));
    return item;
  }
}

async function deleteItem(storeName, key) {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    const list = await getAll(storeName);
    const keyField = storeName === STORE_ANALYSES ? 'gameId' : storeName === STORE_SETTINGS ? 'key' : 'id';
    const next = list.filter((x) => x[keyField] !== key);
    localStorage.setItem(`${DB_NAME}_${storeName}`, JSON.stringify(next));
  }
}

export async function loadAllData() {
  const [games, analyses, puzzles, settingsList] = await Promise.all([
    getAll(STORE_GAMES),
    getAll(STORE_ANALYSES),
    getAll(STORE_PUZZLES),
    getAll(STORE_SETTINGS),
  ]);
  const settings = {};
  for (const s of settingsList) settings[s.key] = s.value;

  const analysisMap = {};
  for (const a of analyses) analysisMap[a.gameId] = a;

  return { games, analysisMap, puzzles, settings };
}

export async function saveGame(game) {
  return putItem(STORE_GAMES, game);
}

export async function removeGame(gameId) {
  await deleteItem(STORE_GAMES, gameId);
  await deleteItem(STORE_ANALYSES, gameId);
  const puzzles = await getAll(STORE_PUZZLES);
  await Promise.all(puzzles.filter((p) => p.gameId === gameId).map((p) => deleteItem(STORE_PUZZLES, p.id)));
}

export async function saveAnalysis(analysis) {
  await putItem(STORE_ANALYSES, analysis);
  if (analysis.puzzles && analysis.puzzles.length > 0) {
    const existing = await getAll(STORE_PUZZLES);
    const existingIds = new Set(existing.map((p) => p.id));
    await Promise.all(
      analysis.puzzles
        .filter((p) => !existingIds.has(p.id))
        .map((p) => putItem(STORE_PUZZLES, p))
    );
  }
  return analysis;
}

export async function savePuzzle(puzzle) {
  return putItem(STORE_PUZZLES, puzzle);
}

export async function saveSetting(key, value) {
  return putItem(STORE_SETTINGS, { key, value });
}

export async function clearSampleGames() {
  const games = await getAll(STORE_GAMES);
  const samples = games.filter((g) => g.isSample);
  await Promise.all(samples.map((g) => removeGame(g.id)));
  return samples.length;
}

export async function exportBackup() {
  const data = await loadAllData();
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      version: 1,
      ...data,
    },
    null,
    2
  );
}
