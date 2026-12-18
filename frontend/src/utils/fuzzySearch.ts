import type { LibraryTrack } from "../types/media";

function normalize(str: string): string {
  return str
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  if (Math.abs(m - n) > 3) return Math.abs(m - n);

  const dp = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) dp[j] = j;

  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
}

function scoreTrack(track: LibraryTrack, queryNorm: string, queryTokens: string[]): number {
  const titleNorm = normalize(track.title);
  const artistNorm = normalize(track.artist || "");
  const combined = `${titleNorm} ${artistNorm}`.trim();
  if (!combined) return 0;

  // Exact full-phrase match
  if (titleNorm.includes(queryNorm)) return 1000 - titleNorm.indexOf(queryNorm);
  if (combined.includes(queryNorm)) return 850;

  const targetWords = combined.split(" ").filter(Boolean);
  let totalScore = 0;
  let matchedTokens = 0;

  for (const qt of queryTokens) {
    let bestTokenScore = 0;

    for (const tw of targetWords) {
      if (tw === qt) {
        bestTokenScore = Math.max(bestTokenScore, 120);
      } else if (tw.startsWith(qt)) {
        bestTokenScore = Math.max(bestTokenScore, 95);
      } else if (tw.includes(qt)) {
        bestTokenScore = Math.max(bestTokenScore, 80);
      } else if (qt.length >= 3) {
        const maxDist = qt.length <= 4 ? 1 : 2;
        const dist = editDistance(qt, tw.slice(0, qt.length + maxDist));
        if (dist <= maxDist) {
          bestTokenScore = Math.max(bestTokenScore, 65 - dist * 15);
        } else {
          const fullDist = editDistance(qt, tw);
          if (fullDist <= maxDist) {
            bestTokenScore = Math.max(bestTokenScore, 60 - fullDist * 15);
          }
        }
      }
    }

    if (bestTokenScore > 0) {
      matchedTokens++;
      totalScore += bestTokenScore;
    }
  }

  // Require at least half of query tokens (or 1 token for 1-2 word queries) to match
  const minRequired = queryTokens.length <= 2 ? 1 : Math.ceil(queryTokens.length * 0.6);
  if (matchedTokens < minRequired) return 0;

  return totalScore + matchedTokens * 25;
}

export function fuzzySearchTracks(tracks: LibraryTrack[], rawQuery: string): LibraryTrack[] {
  const queryNorm = normalize(rawQuery);
  if (!queryNorm) return tracks;

  const queryTokens = queryNorm.split(" ").filter(Boolean);
  if (queryTokens.length === 0) return tracks;

  const scored: Array<{ track: LibraryTrack; score: number }> = [];
  for (const track of tracks) {
    const score = scoreTrack(track, queryNorm, queryTokens);
    if (score > 0) {
      scored.push({ track, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.track);
}
