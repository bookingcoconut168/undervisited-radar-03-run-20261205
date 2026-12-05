// undervisited-radar v3 (rebuild)
// Rank Roblox games under 25k visits most likely to pass 100k in 30 days.
//
// Idea: first read the platform's mood for the week (median drift across all
// games), then project each eligible game forward 30 days with a spike-cut
// log-growth fit, weight it by quality signals, and only trust projections
// that reach 60k. In viral weeks a separate track boosts the freshest
// launches. Everything is deterministic; no network, no clock, no randomness.

import { readFileSync, writeFileSync, readdirSync } from "node:fs";

const ELIGIBLE_MAX_VISITS = 25000;
const PROJECTION_DAYS = 30;
const PICK_FLOOR = 60000;
const WINDOW_DAYS = 12;
const SPIKE_CUT = 2.4; // drop days above 2.4x the window median (one-off spikes)
const GROWTH_CAP = 0.09; // max +9%/day, 18.5% in viral weeks
const VIRAL_GROWTH_CAP = 0.185;
const DECLINE_FLOOR = -0.1; // max -10%/day
const VIRAL_SATURATION = 200000; // viral projections saturate here
const PICK_CAPS = { none: 0, quiet: 2, normal: 6, viral: 10 };

// ---- small numeric helpers ------------------------------------------------

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function meanLast3(days) {
  const tail = days.slice(-3);
  return (tail[0] + tail[1] + tail[2]) / 3;
}

// Least-squares slope of log(daily visits) over the kept points.
function logGrowthSlope(points) {
  if (points.length < 3) return 0;
  let sumX = 0;
  let sumY = 0;
  for (const [x, y] of points) {
    sumX += x;
    sumY += y;
  }
  const meanX = sumX / points.length;
  const meanY = sumY / points.length;
  let num = 0;
  let den = 0;
  for (const [x, y] of points) {
    num += (x - meanX) * (y - meanY);
    den += (x - meanX) ** 2;
  }
  return den > 0 ? num / den : 0;
}

// ---- week mood ------------------------------------------------------------

// Median over all games of mean(last 3 days) / mean(first 3 days).
function weekMood(games) {
  const ratios = [];
  for (const game of games) {
    const days = game.daily_visits || [];
    if (days.length < 6) continue;
    const first3 = (days[0] + days[1] + days[2]) / 3;
    if (first3 > 0) ratios.push(meanLast3(days) / first3);
  }
  const drift = median(ratios);
  const kind = drift < 0.85 ? "none" : drift < 1.0 ? "quiet" : drift < 1.2 ? "normal" : "viral";
  return { drift, kind, viral: kind === "viral", cap: PICK_CAPS[kind] };
}

// ---- per-game projection --------------------------------------------------

function projectGame(game, viral) {
  const days = game.daily_visits || [];
  const positive = days.filter((v) => v > 0);
  if (!positive.length) return null;

  const window = days.slice(-WINDOW_DAYS);
  const windowMedian = median(window.filter((v) => v > 0));

  // Keep only non-spike days, as (index, log visits) points.
  const points = [];
  for (let i = 0; i < window.length; i++) {
    const v = window[i];
    if (v > 0 && v <= SPIKE_CUT * windowMedian) points.push([i, Math.log(v)]);
  }
  const keptVisits = points.map(([i]) => window[i]);

  // Starting level: mean of the last 3 kept days (or all kept, or last day).
  let level;
  if (keptVisits.length >= 3) {
    level = (keptVisits[keptVisits.length - 3] + keptVisits[keptVisits.length - 2] + keptVisits[keptVisits.length - 1]) / 3;
  } else if (keptVisits.length) {
    level = keptVisits.reduce((a, b) => a + b, 0) / keptVisits.length;
  } else {
    level = Math.max(days[days.length - 1], 1);
  }

  const growthCap = viral ? VIRAL_GROWTH_CAP : GROWTH_CAP;
  const slope = Math.min(growthCap, Math.max(DECLINE_FLOOR, logGrowthSlope(points)));

  let projected = game.visits;
  let daily = level;
  for (let t = 0; t < PROJECTION_DAYS; t++) {
    projected += daily;
    daily *= 1 + slope;
  }

  // Fading penalty: last 3 days falling fast means the run is cooling off.
  const last3 = days.slice(-3);
  const fade = last3[0] > 0 && last3[2] > 0 ? Math.log(last3[2] / last3[0]) / 2 : 0;
  let confidence = 1;
  if (fade < -0.1) confidence *= 0.7;
  if (fade < -0.25) confidence *= 0.7;

  // Quality weight: favorites ratio and session length.
  const favoriteRate = game.favorites / Math.max(game.visits, 1);
  confidence *= 0.85 + 0.3 * Math.min(favoriteRate / 0.1, 1);
  confidence *= 0.9 + 0.2 * Math.min(game.avg_session_min / 20, 1);

  const value = (viral ? Math.min(projected, VIRAL_SATURATION) : projected) * confidence;

  // Young-launch score (viral weeks only): visits/day weighted by quality.
  let youngScore = 0;
  if (viral && game.days_since_release <= 4) {
    const quality = Math.min(favoriteRate / 0.05, 2) * Math.min(game.avg_session_min / 14, 1.6);
    youngScore = (game.visits / Math.max(game.days_since_release, 1)) * quality;
  }

  return { id: game.id, value, projected, youngScore };
}

// ---- io -------------------------------------------------------------------

function resolvePaths() {
  if (process.argv[2]) {
    const out = process.argv[3] || process.argv[2].replace(/\.in$/, ".out");
    return [process.argv[2], out];
  }
  const files = readdirSync("/input").filter((x) => x.endsWith(".in")).sort();
  if (!files.length) throw new Error("no .in file found under /input");
  const file = files[0];
  return ["/input/" + file, "/output/" + file.replace(/\.in$/, ".out")];
}

const [inputPath, outputPath] = resolvePaths();
const snapshot = JSON.parse(readFileSync(inputPath, "utf8"));
const games = snapshot.games || [];

const mood = weekMood(games);

const scored = [];
const youngLaunches = [];
for (const game of games) {
  if (game.visits >= ELIGIBLE_MAX_VISITS) continue;
  const row = projectGame(game, mood.viral);
  if (!row) continue;
  scored.push(row);
  if (row.youngScore > 0) youngLaunches.push(row);
}

scored.sort((a, b) => b.value - a.value);
let picks = scored
  .filter((row) => row.projected >= PICK_FLOOR)
  .slice(0, mood.cap)
  .map((row) => row.id);

// Viral weeks: reserve room for the top 3 young launches.
if (mood.viral) {
  youngLaunches.sort((a, b) => b.youngScore - a.youngScore);
  const chosen = new Set(picks);
  for (const launch of youngLaunches.filter((row) => !chosen.has(row.id)).slice(0, 3)) {
    if (picks.length >= mood.cap) picks.pop();
    picks.push(launch.id);
    chosen.add(launch.id);
  }
}

writeFileSync(outputPath, JSON.stringify({ ranked: picks }));
