# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/ahmadalrosid06-arch/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/ahmadalrosid06-arch/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: it scans a frozen snapshot of the DefiLlama protocol universe (758 protocols, snapshot of 2026-11-14) and ranks every protocol that has not issued a token yet by the value that token would carry if the protocol's record held at launch — then shows, for each one, exactly how to farm it before the launch.

**Who is ranked.** A protocol is a launch candidate when it records no token in the snapshot (no market cap, no CoinGecko id, no symbol) and is not a derivative of a token that already trades. The derivative test is the house watchlist's own rule with its $50M size floor removed: no Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking or Restaked BTC category, no version-marker name (a pool of another protocol), no whole word *wrapped*, *staked* or *staking* in the name, no exchange product and no CEX. All 40 watchlist protocols are on the board, and 158 more candidates join them from below the floor — 198 rows in all. Protocols whose token already trades are set aside in a Live view, never mixed into the ranking.

**Implied value.** A launch is worth what comparable tokens trade at, so the base multiple is fitted, not chosen: for each TVL band it is the median market-cap-to-TVL ratio of this snapshot's own live-token protocols in that band (0.75× below $25M TVL, decaying to about 0.03× above $1.5B), interpolated in log-TVL between band anchors so it falls smoothly with size. Onto that base:

```
implied = tvl × band_multiple(tvl)
        × (1 + clamp(change_7d, −50, 100)/100 × 0.5)     growth
        × (0.7 + 0.45 × min(age_days, 1460)/1460)        years run with no token
        × (1 + 0.025 × extra_chains)                     chain breadth
```

A missing seven-day change counts as 0 and a missing listing date as 365 days. One function scores every row; no protocol name is special-cased anywhere in the model, and the dashboard recomputes each row from the same figures and checks it against the board.

**Launch score.** Implied value says what a token might be worth; a separate 0–100 launch score says how strongly the record points at a launch worth farming: size on a log scale (35), years run tokenless (20), a category prior (20), seven-day momentum (15) and chain breadth (10). It badges each row High (60+), Elevated (47+), Watch (32+) or Early, and the dashboard filters by it. Rank stays implied value's.

**Farm plans.** Every row carries a seven-to-eight-step plan derived from its own record — category, chains, TVL and age set the core action, the capital ($50–$250), the gas estimate for its main chain, a second qualifying action a week later, a weekly cadence, a hold window long enough to span more than one snapshot, a claim-safety step, and how to unwind. No plan is hand-written for a named protocol.

**The dashboard** (in `dashboard/`, no framework, no network) shows the ranked board with sortable columns; filters for search, category, chain, launch tier, minimum TVL and the house watchlist; a model sandbox whose three sliders (value scale, growth weight, age weight) re-rank the board live so a reader can see which rows are robust; a detail view per protocol with the implied-value equation step by step, the launch-score breakdown and the farm plan; the fitted calibration table; and the Live view of already-trading protocols whose ratios the model was fitted on.

The program is deterministic: two runs over the same snapshot write byte-identical output. It predicts nothing — the snapshot cannot say whether or when a token comes, and DefiLlama recording no token is not proof that none exists.

## Run it

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
# writes out/board.json, out/data.js, out/dashboard/, out/screenshots/ and out/dossier.json
# then open out/dashboard/index.html in a browser
```

Requires Node.js 22.18 or later (it runs the TypeScript as written; standard library only, nothing to install). `main.ts` reads `/input/snapshot.json` by default inside the grader; `--input` and `--output` override the paths.

---

<sub>Entered on [make.fun](https://make.fun/?ref=7af4w3wg&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
