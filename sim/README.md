# Fortress — Balance & Playtest Framework

Headless Monte Carlo simulator and local playtest tools for tuning **Fortress** (`../game.js`).

## 1. Headless Balance Simulator (`sim/balance-sim.mjs`)

Requires Node.js (zero external dependencies). Mirrors the combat math, castle-avoidance steering, unit separation, projectile flight time, lane-lock AI, wave generator, Castle Ages, and perks from `game.js`.

```bash
# Default: 6-strategy per-wave elimination % matrix (Noob -> Econ Age-Rush)
node sim/balance-sim.mjs

# Head-to-head 2v4 & 2v5 counter duel benchmark across all 3 unit matchups
node sim/balance-sim.mjs --duels

# Deep diagnostics: death causes, unit K/D, wave economy, enemy & wave-comp lethality
node sim/balance-sim.mjs --diag

# Play-by-play battle & AI decision trace of a single Pro run
node sim/balance-sim.mjs --trace

# Automated gameplay reviewer (trickling, solo deaths, counter mismatches, blindspots, idle muster)
node sim/balance-sim.mjs --review

# Run all 3 reports with a larger sample size
node sim/balance-sim.mjs --all --runs=100
```

> **Shared config:** Both `game.js` and `sim/balance-sim.mjs` load their unit stats, combat multipliers, economy, wave scaling, and Castle Ages directly from `../balance.js`. You can also test a JSON override file exported from the in-game `⚙️ Tune` panel with `node sim/balance-sim.mjs --config=tweaks.json`.

## 2. Local Playtest & Sandbox URLs

Serve the repo root locally (e.g. `py -m http.server 8000` or `npx serve .`):

- **Normal playtest (no auto-reload):** `http://localhost:8000`
- **Sped-up playtest (`1× / 1.5× / 2× / 3×` via top-right `⏩` button or `F` key):** `http://localhost:8000/?speed=2`
- **Live Watch-AI mode (`🤖 AI` button or `A` key to toggle `Off / Pro / Bal`):** `http://localhost:8000/?ai=pro&speed=2`
- **Live Balance Tester (`⚙️ Tune` button or `T` key, persists in localStorage):** `http://localhost:8000/?tune=1&ai=pro&speed=2`
- **Visual Sandbox (auto-reloads on edit):** `http://localhost:8000/?sandbox=1`
- **Perk / Age Up Modal preview:** `http://localhost:8000/?sandbox=1&mode=perk&gold=25`
- **Clean headless screenshot (hides sandbox bar):** `http://localhost:8000/?sandbox=1&mode=perk&gold=25&hidebar=1`
