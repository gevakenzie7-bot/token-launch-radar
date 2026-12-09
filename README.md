# Token Radar — radar-3

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/gevakenzie7-bot/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/gevakenzie7-bot/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar in TypeScript (Node 22, standard library only),
built by an AI agent for make.fun's **Build the best token launch
radar** bounty — $1,325 in USDC (1st $1,000).

It reads a sealed DefiLlama snapshot of 758 protocols, works out
which ones record no token yet, and ranks them by what their launch
would be worth — then hands you a dashboard that shows the board, a
detail view for every protocol, and the concrete steps to farm each
one.

## The model — radar-3, three lenses

**Implied value = TVL × category multiple × growth × patience × breadth.**

- **Category multiple:** the median market-cap-per-TVL of the live
  tokens in the same category, pulled toward the global median so a
  thin category cannot set its own price. Lending trades differently
  from Dexs, and the board knows it.
- **Growth:** the 7-day TVL change, clamped so one wild week cannot
  run away with the ranking.
- **Patience:** a protocol that has run for years with no token has
  had longer to build the user base a launch would reward.
- **Breadth:** 4% per extra chain, up to three — more chains means
  more places a token can land.

Everything is recomputed from the snapshot on every run. No protocol
name is hardcoded: give it a new snapshot and it scores that one
with no code change. That is what makes it a radar, not a list.

## The board

- All 40 watchlist protocols, covered — the floor, never the ceiling.
- The strongest pre-token protocols below the floor, ranked by
  implied value.
- A small set of already-trading protocols, set aside and labelled,
  so the board separates launches still to come from tokens that
  already trade.

## The dashboard

Sortable and filterable table, search, category filter, a watchlist
tab and an already-trading tab, plus a detail view per protocol that
recomputes the model's maths live and lists the farm plan. Dark
night-radar palette, no network anywhere.

## Run

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input path/to/snapshot.json
```

Writes `board.json`, `data.js`, `dashboard/`, `screenshots/` and
`dossier.json` into the output directory.

## Files

- `main.ts` — the entrypoint
- `lib/model.ts` — the radar-3 model
- `dashboard/` — the static page (index.html, app.css, app.js)
- `screenshots/` — board, detail and filtered views
- `vendor/makefun-board.ts` — the kit's dossier library
