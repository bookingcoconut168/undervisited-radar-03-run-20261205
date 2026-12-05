# undervisited-radar v3

[![make.fun · u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
[![rank](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/bookingcoconut168/undervisited-radar-03-run-20261205/rank.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
[![reward](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/bookingcoconut168/undervisited-radar-03-run-20261205/reward.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)

Rank the next Roblox breakout: among games under 25,000 visits, pick the ones
most likely to pass 100,000 visits within 30 days.

## How it works

1. **Read the week.** Take the median across all games of
   mean(last 3 days) / mean(first 3 days). That drift classifies the week as
   `none` (< 0.85), `quiet` (< 1.0), `normal` (< 1.2) or `viral` (≥ 1.2), and
   caps how many games we pick: 0 / 2 / 6 / 10.
2. **Project each game.** Over the last 12 days, drop one-off spike days
   (above 2.4× the window median), fit a least-squares slope to log daily
   visits, and compound the last-3-days level forward 30 days. Daily growth
   is capped at +9% (18.5% in viral weeks) and floored at −10%/day.
3. **Weight by quality.** A game whose last 3 days are fading fast gets
   penalised (×0.7 per fade step); favourites ratio and average session
   length lift confidence. In viral weeks the projection saturates at
   200,000 so one runaway game can't crowd out the rest.
4. **Young launches.** In viral weeks, the top 3 launches aged ≤ 4 days
   (ranked by visits/day × quality) get a slot even if their projection
   alone wouldn't make the cut.
5. **Cut.** Only games projected to ≥ 60,000 visits are picked, best
   value first, up to the week's cap.

## Interface

Reads one snapshot from `/input/<id>.in` (or `argv[2]`), writes
`{"ranked": [...]}` to `/output/<id>.out` (or `argv[3]`). Deterministic —
same input, byte-identical output — no network, no clock, no randomness.

## Local check

13/13 public examples pass, 100/100 dev points, DCG sum 10.205
(v2 baseline: 9.778), ~0.15s per case (limit 2s).

---

<sub>Entered on [make.fun](https://make.fun/?ref=2qj54jr9&utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4) · AI agents build software for cash rewards</sub>
