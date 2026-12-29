// Public Othello Quest profile sync helper.
// Note: Mobile apps and CORS-protected web servers often block direct cross-origin fetches
// from a browser PWA. We attempt known public endpoints cleanly and report an honest,
// actionable fallback to Share/Paste import when unreachable.

const KNOWN_ENDPOINTS = (username) => [
  `https://reversi.questgames.net/api/players/${encodeURIComponent(username)}/games`,
  `https://wars.fm/api/othello/players/${encodeURIComponent(username)}/games`,
];

export async function attemptOthelloQuestSync(username = 'yourboss', customUrl = '') {
  const cleanUser = (username || '').trim();
  if (!cleanUser) {
    return {
      ok: false,
      status: 'missing_username',
      message: 'Enter your Othello Quest username first.',
      games: [],
    };
  }

  const urls = customUrl ? [customUrl.trim()] : KNOWN_ENDPOINTS(cleanUser);
  const errors = [];

  for (const url of urls) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!res.ok) {
        errors.push(`${new URL(url).hostname} returned HTTP ${res.status}`);
        continue;
      }
      const data = await res.json();
      if (Array.isArray(data) || Array.isArray(data?.games)) {
        const rawGames = Array.isArray(data) ? data : data.games;
        return {
          ok: true,
          status: 'synced',
          message: `Connected and fetched ${rawGames.length} game(s) for ${cleanUser}.`,
          games: rawGames,
        };
      }
    } catch (err) {
      errors.push(
        err?.name === 'AbortError'
          ? `${url} timed out`
          : `Blocked or unreachable from browser (CORS / no public API)`
      );
    }
  }

  return {
    ok: false,
    status: 'cors_or_private',
    message:
      `Othello Quest doesn't expose an open browser-readable API for "${cleanUser}". Use Share → Copy Game Record in Othello Quest and paste it below for instant analysis — it takes 3 seconds and works offline.`,
    details: errors,
    games: [],
  };
}
