#!/usr/bin/env node
// Fortress — Headless Monte Carlo Balance Simulator
// Mirrors C:\Users\hazzi\fortress\game.js physics, combat, waves, Ages, and perks.
//
// Usage:
//   node sim/balance-sim.mjs              # 6-strategy per-wave elimination % matrix (default)
//   node sim/balance-sim.mjs --duels      # Head-to-head 2v4 & 2v5 counter duel benchmark
//   node sim/balance-sim.mjs --diag       # Deep death causes, unit K/D, economy, & composition lethality
//   node sim/balance-sim.mjs --trace      # Play-by-play decision & combat trace of 1 Pro run
//   node sim/balance-sim.mjs --review     # Automated gameplay reviewer (trickling, solo deaths, idle muster, blindspots)
//   node sim/balance-sim.mjs --all        # Run all reports
//   node sim/balance-sim.mjs --runs=100   # Override Monte Carlo run count (default: 60)

import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const { BALANCE } = require(path.join(__dirname, '..', 'balance.js'));

// Optional JSON override file: node sim/balance-sim.mjs --config=my-tweaks.json
const configArg = process.argv.slice(2).find((a) => a.startsWith('--config='));
if (configArg) {
  const cfgPath = path.resolve(configArg.split('=')[1]);
  const overrides = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  const deepMerge = (target, src) => {
    for (const [k, v] of Object.entries(src || {})) {
      if (v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object') {
        deepMerge(target[k], v);
      } else {
        target[k] = v;
      }
    }
  };
  deepMerge(BALANCE, overrides);
}

// ============================================================================
// GAME CONSTANTS (loaded directly from ../balance.js)
// ============================================================================
const UNIT_TYPES = {
  melee:   { id: 'melee',   ...BALANCE.units.melee },
  ranged:  { id: 'ranged',  ...BALANCE.units.ranged },
  cavalry: { id: 'cavalry', ...BALANCE.units.cavalry },
};
const UNIT_KEYS = ['melee', 'ranged', 'cavalry'];
const BASE_COUNTER_MULT = BALANCE.combat.baseCounterMult;
const DISADVANTAGE_MULT = BALANCE.combat.disadvantageMult;
const ARROW_SPEED = BALANCE.combat.arrowSpeed;
const ARCHER_CASTLE_RANGE = BALANCE.combat.archerCastleRange;
const MELEE_CASTLE_RANGE = BALANCE.combat.meleeCastleRange;
const BOSS_HP_MULT = BALANCE.combat.bossHpMult;
const BOSS_DMG_MULT = BALANCE.combat.bossDmgMult;
const BOSS_SPEED_MULT = BALANCE.combat.bossSpeedMult;
const BOSS_BOUNTY_MULT = BALANCE.combat.bossBountyMult;
const EARLY_WARNING_LEAD = BALANCE.economy.earlyWarningLead;
const MAX_WAVES = BALANCE.economy.maxWaves;
const STARTING_GOLD = BALANCE.economy.startingGold;
const PERK_REROLL_COST = BALANCE.economy.perkRerollCost;
const CASTLE_RADIUS = BALANCE.economy.castleRadius;
const CASTLE_MAX_HP = BALANCE.economy.castleMaxHp;
const WAVE_REGEN_PCT = BALANCE.economy.waveRegenPct;
const MAX_CONCURRENT_MUSTERS = BALANCE.economy.maxConcurrentMusters;
const WORLD_W = 1100;
const WORLD_H = 720;
const CX = WORLD_W / 2;
const CY = WORLD_H / 2;
const COMBAT_RING = Math.min(WORLD_W, WORLD_H) / 2 - 22;

const AGES = BALANCE.ages;

const P = BALANCE.perks;
const PERK_POOL = [
  { id: 'melee_power',     apply: (m) => { m.meleeDmg *= P.melee_power.dmgMult; m.meleeHpMult *= P.melee_power.hpMult; } },
  { id: 'archer_power',    apply: (m) => { m.rangedDmg *= P.archer_power.dmgMult; m.rangedHpMult *= P.archer_power.hpMult; m.rangedRangeMult *= P.archer_power.rangeMult; } },
  { id: 'cavalry_power',   apply: (m) => { m.cavalryDmg *= P.cavalry_power.dmgMult; m.cavalryHpMult *= P.cavalry_power.hpMult; } },
  { id: 'counter_mastery', apply: (m) => { m.counterBonus += P.counter_mastery.counterBonus; } },
  { id: 'forged_armor',    apply: (m) => { m.globalHpMult *= P.forged_armor.globalHpMult; } },
  { id: 'swift_muster',    apply: (m) => { m.buildTimeMult *= P.swift_muster.buildTimeMult; } },
  { id: 'war_drums',       apply: (m) => { m.speedMult *= P.war_drums.speedMult; m.attackCooldownMult *= P.war_drums.attackCooldownMult; } },
  { id: 'volley_drills',   apply: (m) => { m.attackCooldownMult *= P.volley_drills.attackCooldownMult; } },
  { id: 'castle_repair',   apply: (m, c) => { const prev = c.maxHp; c.maxHp = Math.round(c.maxHp * P.castle_repair.castleHpMult); c.hp = Math.min(c.maxHp, c.hp + (c.maxHp - prev) + Math.round(c.maxHp * (P.castle_repair.healPct || 0.3))); m.towerStacks = (m.towerStacks || 0) + 1; } },
  { id: 'tax_collectors',  apply: (m) => { m.bountyMult *= P.tax_collectors.bountyMult; } },
  { id: 'quartermaster',   apply: (m) => { m.refundRate = Math.min(1.0, m.refundRate + P.quartermaster.refundBonus); } },
];

function getBossCountForWave(w) {
  if (w === MAX_WAVES) return 8;
  if (w === MAX_WAVES - 1) return 5;
  if (w >= 7) return 3;
  if (w >= 5) return 2;
  if (w >= 4) return 1;
  return 0;
}

function getEdgePoint(angle) {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const halfW = WORLD_W / 2 - 32, halfH = WORLD_H / 2 - 32;
  const sx = dx !== 0 ? Math.abs(halfW / dx) : Infinity;
  const sy = dy !== 0 ? Math.abs(halfH / dy) : Infinity;
  const t = Math.min(sx, sy);
  return { x: CX + dx * t, y: CY + dy * t };
}

function angleDeltaAbs(a, b) {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

// ============================================================================
// CORE FULL-GAME SIMULATION
// ============================================================================
function runGame(profile, diag = null, trace = false, rev = null) {
  const castle = { hp: CASTLE_MAX_HP, maxHp: CASTLE_MAX_HP };
  const deg = (a) => `${String(Math.round((((a * 180) / Math.PI) % 360 + 360) % 360)).padStart(3)}°`;
  const logT = (w, t, msg) => { if (trace) console.log(`  [W${w} t=${t.toFixed(1).padStart(4)}s] ${msg}`); };
  let gold = STARTING_GOLD;
  let castleAge = 1;
  let enemyBountyBank = 0;
  let age2Wave = null, age3Wave = null;
  let nextUnitId = 1;

  const mods = {
    meleeDmg: 1, meleeHpMult: 1, rangedDmg: 1, rangedHpMult: 1, rangedRangeMult: 1,
    cavalryDmg: 1, cavalryHpMult: 1, globalHpMult: 1, ageDmgMult: 1,
    counterBonus: 0, buildTimeMult: 1, speedMult: 1, attackCooldownMult: 1,
    bountyMult: 1, refundRate: 0, towerStacks: 0,
  };

  const perkCounts = {};
  const createUnit = (team, type, x, y, marchAngle, hpOverride, dmgOverride, isBoss = false) => {
    const spec = UNIT_TYPES[type];
    let hp = hpOverride ?? spec.hp;
    let dmg = dmgOverride ?? spec.damage;
    let speed = spec.speed * (isBoss ? BOSS_SPEED_MULT : 1);
    let range = spec.range;
    let cd = spec.attackCooldown;
    if (team === 'player') {
      if (type === 'melee') { hp *= mods.meleeHpMult; dmg *= mods.meleeDmg; }
      else if (type === 'ranged') { hp *= mods.rangedHpMult; dmg *= mods.rangedDmg; range *= mods.rangedRangeMult; }
      else { hp *= mods.cavalryHpMult; dmg *= mods.cavalryDmg; }
      hp *= mods.globalHpMult;
      dmg *= mods.ageDmgMult;
      speed *= mods.speedMult;
      cd *= mods.attackCooldownMult;
      if (diag) diag.friendlySpawned[type]++;
    }
    return {
      id: nextUnitId++, team, type, x, y, hp, maxHp: hp, damage: dmg, speed, range,
      attackCooldown: cd, attackTimer: Math.random() * 0.25,
      radius: spec.radius * (isBoss ? 1.48 : 1),
      marchAngle, age: 0, isBoss,
      guardDist: CASTLE_RADIUS + 26 + (Math.random() - 0.5) * 12,
      targetId: null, retargetTimer: 0, inAttackStance: false, isGuarding: false,
      dealtDmg: 0, kills: 0, spawnTime: 0, firstHitTime: null,
    };
  };

  for (let wave = 1; wave <= MAX_WAVES; wave++) {
    const units = [];
    const pendingSpawns = [];
    const projectiles = [];
    let pendingMuster = null;
    let coinsOnGround = 0;
    let waveEarned = 0, waveSpent = 0, waveEnemies = 0;
    let lastHitter = null;
    const hpStart = castle.hp;

    const squadCount = Math.min(2 + Math.floor(wave * 0.95), 12);
    const enemyCountScale =
      (1 + Math.pow(Math.max(0, wave - 3) / (MAX_WAVES - 3), BALANCE.waves.countScalePower) * BALANCE.waves.countScaleMult) *
      (wave === MAX_WAVES ? BALANCE.waves.finalWaveMult : 1);
    const bossCount = getBossCountForWave(wave);
    const baseAngle = Math.random() * Math.PI * 2;
    const squadCounts = { melee: 0, ranged: 0, cavalry: 0 };

    for (let i = 0; i < squadCount; i++) {
      const angle = baseAngle + (i / squadCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.42;
      let type;
      if (wave === 1) type = 'cavalry';
      else if (wave === 2) type = i === 0 ? 'melee' : i % 2 === 0 ? 'melee' : 'cavalry';
      else if (wave === 3) type = i === 0 ? 'ranged' : UNIT_KEYS[i % 3];
      else type = UNIT_KEYS[Math.floor(Math.random() * 3)];
      const baseSize = type === 'melee' ? 2.4 : 2.0;
      const count = wave === 1 ? 3 : Math.round((baseSize + wave * 0.62 + Math.random() * 1.1) * enemyCountScale);
      const stagger = Math.max(BALANCE.waves.staggerMin, BALANCE.waves.staggerBase - wave * BALANCE.waves.staggerDecay);
      const isBoss = i >= squadCount - bossCount;
      squadCounts[type]++;
      waveEnemies += count + (isBoss ? 1 : 0);
      pendingSpawns.push({ angle, type, count, timer: EARLY_WARNING_LEAD + i * stagger, isBoss });
    }

    if (trace) {
      const comp = pendingSpawns.map((sp, idx) => `#${idx}:${sp.type}${sp.isBoss ? '+BOSS' : ''}×${sp.count}@${deg(sp.angle)}(${sp.timer.toFixed(1)}s)`).join(', ');
      console.log(`\n--- WAVE ${wave} | Keep ${castle.hp}/${castle.maxHp} | Gold ${Math.floor(gold)}g | Age ${castleAge} | BT ${(1.1 * mods.buildTimeMult).toFixed(2)}s ---`);
      console.log(`  Spawns: ${comp}`);
    }

    const dt = 0.08;
    let simTime = 0, aiCooldown = 0, castleTowerTimer = 0;
    let lastQueueAngle = null, lastQueueType = null, lastQueueIncomplete = false, lastQueueBurst = 0, lastQueueTarget = 2;
    const waveQueueTimes = [];
    const playerPowerFactor = Math.sqrt(mods.globalHpMult * mods.ageDmgMult * (1 / mods.attackCooldownMult));

    while (simTime < 200) {
      simTime += dt;

      // Spawn enemies (zero hidden wave stat scaling; Bosses are 3.5x HP / 1.8x DMG)
      for (let i = pendingSpawns.length - 1; i >= 0; i--) {
        const sp = pendingSpawns[i];
        sp.timer -= dt;
        if (sp.timer <= 0) {
          const spec = UNIT_TYPES[sp.type];
          const anchor = getEdgePoint(sp.angle);
          const tx = -Math.sin(sp.angle), ty = Math.cos(sp.angle);
          for (let k = 0; k < sp.count; k++) {
            const off = (k - (sp.count - 1) / 2) * 16 + (Math.random() - 0.5) * 8;
            const inward = Math.random() * 18;
            const x = Math.max(20, Math.min(WORLD_W - 20, anchor.x + tx * off - Math.cos(sp.angle) * inward));
            const y = Math.max(20, Math.min(WORLD_H - 20, anchor.y + ty * off - Math.sin(sp.angle) * inward));
            units.push(createUnit('enemy', sp.type, x, y, Math.atan2(CY - y, CX - x), spec.hp, spec.damage, false));
            if (diag && wave >= 4) diag.enemySpawned[sp.type]++;
          }
          if (sp.isBoss) {
            units.push(createUnit('enemy', sp.type, anchor.x, anchor.y, Math.atan2(CY - anchor.y, CX - anchor.x), spec.hp * BOSS_HP_MULT, spec.damage * BOSS_DMG_MULT, true));
            if (diag && wave >= 4) diag.bossSpawned[sp.type]++;
          }
          pendingSpawns.splice(i, 1);
        }
      }

      // Coin hover pickup
      if (coinsOnGround > 0 && Math.random() < profile.coinPickupRate * dt * 2.5) {
        gold += coinsOnGround;
        waveEarned += coinsOnGround;
        coinsOnGround = 0;
      }

      // Pending troop muster (1 at a time)
      if (pendingMuster) {
        pendingMuster.timer -= dt;
        if (pendingMuster.timer <= 0) {
          const a = pendingMuster.angle;
          const nu = createUnit('player', pendingMuster.type, CX + Math.cos(a) * (CASTLE_RADIUS + 18), CY + Math.sin(a) * (CASTLE_RADIUS + 18), a);
          nu.spawnTime = simTime;
          units.push(nu);
          pendingMuster = null;
        }
      }

      // Player AI deployment decision
      aiCooldown -= dt;
      if (!pendingMuster && gold >= 1 && aiCooldown <= 0) {
        let threatAngle = null, threatType = null;
        const enemies = units.filter((u) => u.team === 'enemy');
        const players = units.filter((u) => u.team === 'player');
        // Wave-end cleanup cutoff: once all squads have spawned, stop buying if our standing army already overwhelms the remaining enemies!
        const allSpawned = pendingSpawns.length === 0;
        const hasLiveBoss = enemies.some((e) => e.isBoss);
        const totalEnemyWeight = enemies.reduce((acc, e) => acc + (e.isBoss ? 3.5 * (0.2 + 0.8 * (e.hp / e.maxHp)) : 0.25 + 0.75 * (e.hp / e.maxHp)), 0);
        const healthyPlayers = players.filter((p) => p.hp >= p.maxHp * 0.25).length;
        const uncontestedKeepThreat = allSpawned && enemies.some((e) => {
          const d = Math.hypot(e.x - CX, e.y - CY);
          const reach = CASTLE_RADIUS + e.radius + (e.type === 'ranged' ? ARCHER_CASTLE_RANGE : MELEE_CASTLE_RANGE);
          const ttch = Math.max(0, d - reach) / Math.max(10, e.speed);
          return ttch < 2.2 && !players.some((p) => Math.hypot(p.x - e.x, p.y - e.y) < 150);
        });
        const waveAlreadyWon =
          profile.proV2 &&
          allSpawned &&
          !uncontestedKeepThreat &&
          castle.hp / castle.maxHp > 0.35 &&
          ((!hasLiveBoss && healthyPlayers >= totalEnemyWeight * (wave === MAX_WAVES ? 0.62 : wave === MAX_WAVES - 1 ? 0.52 : 0.44)) ||
            (hasLiveBoss && healthyPlayers >= totalEnemyWeight * (wave === MAX_WAVES ? 1.22 : 1.10)) ||
            (wave <= 4 && !hasLiveBoss && castle.hp / castle.maxHp > 0.45 && healthyPlayers >= totalEnemyWeight * 0.38 && totalEnemyWeight <= 8));
        if (waveAlreadyWon) {
          // Save gold! Standing army cleans up the wave for free.
        } else {
        const powerDiv = Math.pow(playerPowerFactor, profile.proV2 ? 0.42 : 0.72);
        const emergencySpend =
          profile.proV2 &&
          ((wave >= 5 && castle.hp / castle.maxHp < (castleAge === 1 ? 0.85 : 0.72)) || (wave >= 8 && castleAge < 3 && gold >= 16 && gold < 48));
        const spendBoost = emergencySpend ? 1.32 : 1.0;
        const qmBoost = profile.proV2 && mods.refundRate >= 0.2 && wave >= 5 && wave <= 7 && gold >= 12 ? 1.1 : 1.0;
        const typeRatios = {
          cavalry: Math.max(0.26, (wave <= 4 ? 0.28 : wave >= 9 ? 0.40 : 0.37) / powerDiv) * spendBoost * qmBoost,
          melee:   Math.max(0.30, (wave <= 4 ? 0.31 : wave >= 9 ? 0.45 : 0.43) / powerDiv) * spendBoost * qmBoost,
          ranged:  Math.max(0.35, (wave <= 4 ? 0.38 : wave >= 8 ? 0.50 : 0.47) / powerDiv) * spendBoost * qmBoost,
        };
        const baseRatio = profile.reuseTroops
          ? (castleAge >= 3 || wave === MAX_WAVES ? 0.55 : profile.overbuildRatio / Math.pow(playerPowerFactor, 0.72))
          : profile.overbuildRatio;

        // Estimate expected leftover counter troops from other flanks (free troops + winning-duel surplus)
        const getExpectedHelpers = (counterType, targetAngle) => {
          let helpers = 0;
          const busyCounters = [];
          for (const p of players) {
            if (p.type !== counterType || p.hp < p.maxHp * 0.35) continue;
            const pa = Math.atan2(p.y - CY, p.x - CX);
            if (angleDeltaAbs(pa, targetAngle) < 0.95) continue; // already counted in-arc
            const nearEnemy = enemies.some((en) => {
              const enA = Math.atan2(en.y - CY, en.x - CX);
              return angleDeltaAbs(enA, targetAngle) >= 0.7 && Math.hypot(en.x - p.x, en.y - p.y) < 185;
            });
            if (p.isGuarding || !nearEnemy) {
              helpers += 0.95;
            } else {
              busyCounters.push(p);
            }
          }
          // Count expected survivors from favorable fights on other flanks (e.g. 2 Pikemen beating 3 Cavalry -> ~1 leftover)
          if (busyCounters.length > 0) {
            const otherEnemies = enemies.filter((en) => {
              const enA = Math.atan2(en.y - CY, en.x - CX);
              return angleDeltaAbs(enA, targetAngle) >= 0.7;
            });
            let enemyThreat = 0;
            for (const en of otherEnemies) {
              if (UNIT_TYPES[counterType].beats === en.type) enemyThreat += en.isBoss ? 1.5 : 0.32;
              else if (UNIT_TYPES[counterType].losesTo === en.type) enemyThreat += en.isBoss ? 4.0 : 1.3;
              else enemyThreat += en.isBoss ? 2.8 : 0.8;
            }
            const surplus = busyCounters.length - enemyThreat;
            if (surplus > 0.3) helpers += surplus;
          }
          return helpers;
        };

        // True Lanchester Deathball Pooling (Waves 1-5): if a same-type follow-up squad spawns within 5.5s AFTER this squad
        // and within ~125°, pool their combined counter budget onto Squad 1 (e.g. 4-5 to #1, 0 to #2)!
        const getFollowupSameTypeWeight = (enemyType, flankAngle, refTimer = 0) => {
          if (!profile.proV2 || wave > 5 || gold < 3) return 0;
          let extra = 0;
          for (const sp of pendingSpawns) {
            const deltaT = sp.timer - refTimer;
            if (
              sp.type === enemyType &&
              deltaT > 0.5 &&
              deltaT <= 5.5 &&
              angleDeltaAbs(sp.angle, flankAngle) > 0.5 &&
              angleDeltaAbs(sp.angle, flankAngle) < 2.2
            ) {
              extra += sp.count + (sp.isBoss ? 3 : 0);
            }
          }
          return extra;
        };

        // HARD FULL-SQUAD COMMIT LOCK: once we start deploying a counter squad (especially Archers or Cavalry),
        // finish committing the full needed burst together (max DPS from second 0, zero 1-at-a-time hesitation or solo deaths!).
        if (profile.proV2 && lastQueueAngle !== null && lastQueueType) {
          const targetEnemyType = UNIT_TYPES[lastQueueType].beats;
          const sameFlankEnemies = enemies.filter(
            (e) => e.type === targetEnemyType && angleDeltaAbs(Math.atan2(e.y - CY, e.x - CX), lastQueueAngle) < 0.9
          );
          const sameFlankPending = pendingSpawns.some(
            (sp) => sp.type === targetEnemyType && sp.timer <= EARLY_WARNING_LEAD + 1.0 && angleDeltaAbs(sp.angle, lastQueueAngle) < 0.9
          );
          const stillActive = sameFlankEnemies.length > 0 || sameFlankPending;
          const nowCount = players.filter((p) => p.type === lastQueueType && angleDeltaAbs(Math.atan2(p.y - CY, p.x - CX), lastQueueAngle) < 1.05).length;
          const commitCap = wave >= 8 ? 4 : 3;
          const liveCap = sameFlankPending ? commitCap : Math.min(commitCap, Math.max(2, Math.ceil(sameFlankEnemies.length * 0.55)));
          const commitGoal = Math.min(liveCap, Math.max(2, lastQueueTarget));
          const needFullCommit =
            (wave >= 4 || players.length <= 2) &&
            (lastQueueType === 'ranged' || lastQueueType === 'cavalry' || sameFlankPending || wave >= 5) &&
            nowCount < commitGoal &&
            lastQueueBurst < commitGoal;
          if (stillActive && ((lastQueueIncomplete && nowCount < 2) || needFullCommit)) {
            threatAngle = lastQueueAngle;
            threatType = targetEnemyType;
          }
        }

        let bestUrgency = -Infinity, threatNeeded = 2;
        if (threatType === null) for (const e of enemies) {
          const d = Math.hypot(e.x - CX, e.y - CY);
          const ea = Math.atan2(e.y - CY, e.x - CX);
          const counterType = UNIT_TYPES[e.type].losesTo;
          const sectorWidth = profile.proV2 ? 1.05 : profile.reuseTroops ? 1.15 : 0.7;
          const inArcFriendlies = players.reduce((acc, p) => {
            const pa = Math.atan2(p.y - CY, p.x - CX);
            if (angleDeltaAbs(pa, ea) >= sectorWidth) return acc;
            if (profile.proV2) {
              // Discount nearly-dead troops only if there's still a real fight (don't panic-spawn for 1 dying straggler)
              const hpW = p.hp < p.maxHp * 0.25 ? 0.45 : 1.0;
              return acc + (p.type === counterType ? 1.0 : p.type === e.type ? 0.35 : 0.05) * hpW;
            }
            if (profile.reuseTroops) return acc + (p.type === counterType ? 1.0 : p.type === e.type ? 0.45 : 0.15);
            return acc + 1;
          }, 0);
          const helpers = profile.reuseTroops ? getExpectedHelpers(counterType, ea) : 0;
          const helperWeight = profile.proV2
            ? (wave <= 3 ? 1.0 : (d > CASTLE_RADIUS + 170 ? 0.65 : 0.3))
            : (d > CASTLE_RADIUS + 145 ? 1.0 : 0.65);
          const sectorFriendlies = inArcFriendlies + helpers * helperWeight;

          const sectorEnemies = enemies.reduce((acc, o) => {
            if (profile.proV2 && o.type !== e.type) return acc;
            const oa = Math.atan2(o.y - CY, o.x - CX);
            if (angleDeltaAbs(oa, ea) >= (profile.proV2 ? 0.65 : 0.75)) return acc;
            if (profile.proV2) {
              const hpFrac = Math.max(0, Math.min(1, o.hp / o.maxHp));
              return acc + (o.isBoss ? 3.3 * (0.2 + 0.8 * hpFrac) : 0.25 + 0.75 * hpFrac);
            }
            return acc + (o.isBoss ? (profile.reuseTroops ? 3.3 : 1.5) : 1);
          }, 0);

          const hpRatio = castle.hp / castle.maxHp;
          const nextAge = AGES[castleAge];
          const savingForAge = nextAge && gold >= nextAge.cost - 7;
          const ageGreedTank =
            profile.proV2 &&
            nextAge &&
            pendingSpawns.length === 0 &&
            gold >= nextAge.cost - 4 &&
            gold < nextAge.cost + 3 &&
            hpRatio > 0.28 &&
            !e.isBoss &&
            sectorEnemies <= 3;
          const earlyEcon = wave <= 3;
          const canTankChip =
            profile.tankChip &&
            !e.isBoss &&
            (ageGreedTank ||
              (e.type !== 'ranged' &&
                ((earlyEcon && hpRatio > 0.48 && sectorEnemies <= 2 && (helpers >= 0.65 || inArcFriendlies >= 0.8)) ||
                  (savingForAge && hpRatio > 0.58 && sectorEnemies <= 2) ||
                  (hpRatio > 0.80 && sectorEnemies <= 1 && wave <= 5))));

          // Never hold back a 2nd troop if 1 lone troop is about to fight >=2.5 enemies with no helpers (prevents trickling!)
          const tooFarToPanic =
            profile.tankChip &&
            earlyEcon &&
            e.type !== 'ranged' &&
            !e.isBoss &&
            d > 265 &&
            (inArcFriendlies >= 2 || helpers >= 0.9);

          const effRatio = profile.proV2 ? typeRatios[e.type] : baseRatio;
          let needed = Math.max(1, Math.ceil(sectorEnemies * effRatio - (profile.tankChip && earlyEcon ? 0.14 : 0)));
          // Squad cohesion: commit at least 2 counters together against >=2.4 enemies (or any >=1.5 ranged squad so Cavalry never charge alone); burst Bosses with at least 3
          if (profile.proV2 && (sectorEnemies >= 2.4 || (e.type === 'ranged' && sectorEnemies >= 1.5)) && needed < 2) needed = 2;
          if (profile.proV2 && e.isBoss && needed < 3) needed = 3;
          // True Lanchester pooling: pool follow-up counter budget onto Squad 1 (capped at 4 for ranged/cav, 3 for slow melee so none sit 0-DMG!)
          const followupW = d > 220 && helpers < 0.8 ? getFollowupSameTypeWeight(e.type, ea, 0) : 0;
          if (followupW > 0) {
            const poolCap = e.type === 'cavalry' ? 3 : 4;
            const pooled = Math.min(poolCap, Math.ceil((sectorEnemies + followupW * 0.85) * effRatio));
            if (pooled > needed) needed = pooled;
          }
          if (!canTankChip && !tooFarToPanic && sectorFriendlies < needed) {
            let urgency;
            if (profile.proV2) {
              const reach = CASTLE_RADIUS + e.radius + (e.type === 'ranged' ? ARCHER_CASTLE_RANGE : MELEE_CASTLE_RANGE);
              const ttch = Math.max(0, d - reach) / Math.max(10, e.speed);
              const cavRush = e.type === 'cavalry' && d < 240 ? 16 : 0;
              const keepDangerBonus = ttch < 2.5 && inArcFriendlies < 1.0 ? 55 : 0;
              // Don't feed Cavalry into Enemy Pikemen on a mixed flank — kill the Pikemen with Archers first!
              let counterTrapPenalty = 0;
              if (e.type === 'ranged') {
                const nearbyPikes = enemies.filter(
                  (en) => en.type === 'melee' && angleDeltaAbs(Math.atan2(en.y - CY, en.x - CX), ea) < 0.55
                ).length;
                if (nearbyPikes >= 4) counterTrapPenalty = -58;
              }
              // Strong finish-the-pair cohesion (+80) + sticky 3-unit burst (+38) so reinforcements arrive in tight packs (slashing Solo Early Deaths!)
              const finishPair = inArcFriendlies >= 0.5 && inArcFriendlies < 2 && needed >= 2 ? 80 : 0;
              const burstSticky =
                lastQueueAngle !== null &&
                lastQueueType === counterType &&
                lastQueueBurst < (counterType === 'cavalry' ? 3 : 2) &&
                angleDeltaAbs(ea, lastQueueAngle) < 0.45
                  ? (counterType === 'cavalry' ? 68 : 48)
                  : 0;
              urgency = 120 - ttch * 12 + (e.type === 'ranged' ? 35 : 0) + cavRush + keepDangerBonus + counterTrapPenalty + finishPair + burstSticky + (e.isBoss ? 38 : 0) + (needed - sectorFriendlies) * 6;
            } else {
              urgency = (1000 - d) + (e.type === 'ranged' ? 140 : 0) + (e.isBoss && profile.reuseTroops ? 240 : 0);
            }
            if (urgency > bestUrgency) { bestUrgency = urgency; threatAngle = ea; threatType = e.type; threatNeeded = needed; }
          }
        }
        if (threatType === null) {
          let bestSpawnScore = -Infinity;
          for (const sp of pendingSpawns) {
            // Never pre-build past EARLY_WARNING_LEAD + 1.0 (7.5s) or troops lose lane-lock and wander into the wrong flank!
            const leadWindow = profile.proV2
              ? (wave <= 3 ? (players.length <= 1 ? 4.2 : 1.5) : EARLY_WARNING_LEAD + 1.0)
              : profile.tankChip ? (wave <= 3 ? 2.5 : 4.2) : profile.reuseTroops ? 3.8 : EARLY_WARNING_LEAD;
            if (sp.timer <= leadWindow) {
              const counterType = UNIT_TYPES[sp.type].losesTo;
              const inArcFriendlies = players.reduce((acc, p) => {
                const pa = Math.atan2(p.y - CY, p.x - CX);
                if (angleDeltaAbs(pa, sp.angle) >= (profile.reuseTroops ? 1.0 : 0.7)) return acc;
                if (profile.reuseTroops) return acc + (p.type === counterType ? 1.0 : 0.15);
                return acc + 1;
              }, 0);
              const helpers = profile.reuseTroops ? getExpectedHelpers(counterType, sp.angle) : 0;
              const helperMult = profile.proV2 && wave >= 4 ? (wave >= 8 ? 0.2 : 0.45) : 1.0;
              const sectorFriendlies = inArcFriendlies + helpers * helperMult;
              const spWeight = sp.count + (sp.isBoss && profile.reuseTroops ? 3.5 : 0);
              const effRatio = profile.proV2 ? typeRatios[sp.type] * (wave === MAX_WAVES ? 1.00 : 0.92) : baseRatio * 0.72;
              let needed = Math.max(1, Math.ceil(spWeight * effRatio));
              // Pre-commit a 2-unit pair on the first squad (or any >=3 squad with no helpers) so units fight together
              if (profile.proV2 && spWeight >= 3 && helpers < 0.7 && needed < 2) needed = 2;
              const followupW = helpers < 0.7 ? getFollowupSameTypeWeight(sp.type, sp.angle, sp.timer) : 0;
              if (followupW > 0) {
                const poolCap = sp.type === 'cavalry' ? 3 : 4;
                const pooled = Math.min(poolCap, Math.ceil((spWeight + followupW * 0.85) * effRatio));
                if (pooled > needed) needed = pooled;
              }
              if (sectorFriendlies < needed) {
                if (profile.proV2) {
                  const finishPair = inArcFriendlies >= 0.5 && inArcFriendlies < 2 && needed >= 2 ? 80 : 0;
                  const burstSticky =
                    lastQueueAngle !== null &&
                    lastQueueType === counterType &&
                    lastQueueBurst < (counterType === 'cavalry' ? 3 : 2) &&
                    angleDeltaAbs(sp.angle, lastQueueAngle) < 0.45
                      ? 40
                      : 0;
                  const score = 120 - sp.timer * 18 + finishPair + burstSticky + (sp.type === 'ranged' ? 24 : 0) + (sp.isBoss ? 18 : 0);
                  if (score > bestSpawnScore) { bestSpawnScore = score; threatAngle = sp.angle; threatType = sp.type; threatNeeded = needed; }
                } else {
                  threatAngle = sp.angle; threatType = sp.type; break;
                }
              }
            }
          }
        }
        // Wave 10, Age III surplus, OR emergency low-HP spending: stop surplus dumping once standing army already covers live + pending enemies!
        const pendingWeight = pendingSpawns.reduce((acc, sp) => acc + sp.count + (sp.isBoss ? 3.5 : 0), 0);
        const needSurplus =
          (!allSpawned && healthyPlayers < (totalEnemyWeight + pendingWeight) * (wave === MAX_WAVES ? 0.68 : wave === MAX_WAVES - 1 ? 0.54 : 0.44)) ||
          (wave >= 9
            ? totalEnemyWeight > Math.max(9, healthyPlayers * 0.90) || (hasLiveBoss && healthyPlayers < totalEnemyWeight * 1.22)
            : totalEnemyWeight > healthyPlayers * 1.12);
        if (threatType === null && profile.proV2 && needSurplus && (wave === MAX_WAVES || (castleAge >= 3 && gold >= 10) || (emergencySpend && gold >= 8))) {
          let bestDef = -Infinity;
          for (const e of enemies) {
            const d = Math.hypot(e.x - CX, e.y - CY);
            const ea = Math.atan2(e.y - CY, e.x - CX);
            const ct = UNIT_TYPES[e.type].losesTo;
            const inArc = players.reduce((acc, p) => angleDeltaAbs(Math.atan2(p.y - CY, p.x - CX), ea) < 1.0 && p.type === ct ? acc + 1 : acc, 0);
            const st = enemies.reduce((acc, o) => {
              if (o.type !== e.type || angleDeltaAbs(Math.atan2(o.y - CY, o.x - CX), ea) >= 0.65) return acc;
              const hpFrac = Math.max(0, Math.min(1, o.hp / o.maxHp));
              return acc + (o.isBoss ? 3.5 * (0.2 + 0.8 * hpFrac) : 0.25 + 0.75 * hpFrac);
            }, 0);
            // Don't dump surplus onto tiny dying stragglers, off-ring edge enemies, or enemies already swarmed up close (cuts 0-DMG troops!)
            if (!e.isBoss && (st < 5.0 || d > (wave >= 9 ? 310 : 280) || (allSpawned && enemies.length <= 10))) continue;
            const closeCounters = players.filter((p) => p.type === ct && Math.hypot(p.x - e.x, p.y - e.y) < 130).length;
            if (!e.isBoss && closeCounters >= Math.max(3, Math.ceil(st * 0.42))) continue;
            const surplusCap = wave === MAX_WAVES ? (e.isBoss ? 1.04 : 0.70) : wave === MAX_WAVES - 1 ? (e.isBoss ? 0.96 : 0.64) : (e.isBoss ? 0.86 : 0.48);
            if (inArc >= st * surplusCap) continue;
            const reach = CASTLE_RADIUS + e.radius + (e.type === 'ranged' ? ARCHER_CASTLE_RANGE : MELEE_CASTLE_RANGE);
            const ttch = Math.max(0, d - reach) / Math.max(10, e.speed);
            // Avoid surplus-feeding Cavalry into Enemy Pikemen
            const cavTrap =
              e.type === 'ranged' &&
              enemies.filter((en) => en.type === 'melee' && angleDeltaAbs(Math.atan2(en.y - CY, en.x - CX), ea) < 0.55).length >= 4
                ? -55
                : 0;
            // Sticky 3-unit mini-wave bursts so late-wave Cavalry & reinforcements arrive in packs instead of dying solo!
            const burstSticky =
              lastQueueAngle !== null && lastQueueType === ct && lastQueueBurst < (ct === 'cavalry' ? 4 : 3) && angleDeltaAbs(ea, lastQueueAngle) < 0.45
                ? (ct === 'cavalry' ? 58 : 38)
                : 0;
            const s = (st * 0.72 - inArc) * 11 - ttch * 16 + cavTrap + burstSticky + (e.type === 'ranged' ? 24 : 0) + (e.isBoss ? 32 : 0);
            if (s > bestDef) { bestDef = s; threatAngle = ea; threatType = e.type; }
          }
          for (const sp of pendingSpawns) {
            if (sp.timer > (wave === MAX_WAVES ? 4.4 : 3.6)) continue;
            const ct = UNIT_TYPES[sp.type].losesTo;
            const inArc = players.reduce((acc, p) => angleDeltaAbs(Math.atan2(p.y - CY, p.x - CX), sp.angle) < 1.0 && p.type === ct ? acc + 1 : acc, 0);
            const st = sp.count + (sp.isBoss ? 3.5 : 0);
            if (inArc >= st * (wave === MAX_WAVES ? 0.68 : wave === MAX_WAVES - 1 ? 0.56 : 0.45)) continue;
            const s = (st * 0.65 - inArc) * 12 - sp.timer * 10 + (sp.type === 'ranged' ? 24 : 0) + (sp.isBoss ? 22 : 0);
            if (s > bestDef) { bestDef = s; threatAngle = sp.angle; threatType = sp.type; }
          }
          if (threatType === null && pendingSpawns.length > 0 && wave === MAX_WAVES) {
            const sp = pendingSpawns.reduce((a, b) => (a.timer < b.timer ? a : b));
            const ct = UNIT_TYPES[sp.type].losesTo;
            const inArc = players.reduce((acc, p) => angleDeltaAbs(Math.atan2(p.y - CY, p.x - CX), sp.angle) < 1.0 && p.type === ct ? acc + 1 : acc, 0);
            const st = sp.count + (sp.isBoss ? 3.5 : 0);
            if (sp.timer <= 5.5 && inArc < st * 0.68) { threatAngle = sp.angle; threatType = sp.type; }
          }
        }
        if (threatType) {
          let chooseType = UNIT_TYPES[threatType].losesTo;
          if (Math.random() > profile.counterAccuracy) chooseType = UNIT_KEYS[Math.floor(Math.random() * 3)];
          // Flank-Offsetting on mixed flanks: offset ~10° (0.18 rad) away from live enemy counters within 0.5 rad (stays 100% inside lane-lock)
          // Never re-offset a locked pair/wedge angle so bursts stay tightly grouped together!
          let deployAngle = threatAngle;
          if (profile.proV2 && !(lastQueueAngle !== null && lastQueueAngle === threatAngle)) {
            const myCounter = UNIT_TYPES[chooseType].losesTo;
            let leftDanger = 0, rightDanger = 0;
            for (const en of enemies) {
              if (en.type !== myCounter) continue;
              const enA = Math.atan2(en.y - CY, en.x - CX);
              const signed = Math.atan2(Math.sin(enA - threatAngle), Math.cos(enA - threatAngle));
              if (Math.abs(signed) < 0.5) {
                if (signed >= 0) rightDanger++;
                else leftDanger++;
              }
            }
            if (leftDanger > 0 || rightDanger > 0) {
              deployAngle = threatAngle + (rightDanger >= leftDanger ? -0.18 : 0.18);
            }
          }
          gold -= 1;
          waveSpent += 1;
          pendingMuster = { type: chooseType, angle: deployAngle, timer: UNIT_TYPES[chooseType].buildTime * mods.buildTimeMult };
          aiCooldown = profile.reactionDelay;
          const nowInArc = players.filter((p) => p.type === chooseType && angleDeltaAbs(Math.atan2(p.y - CY, p.x - CX), deployAngle) < 1.05).length + 1;
          if (rev) {
            rev.totalQueues++;
            waveQueueTimes.push(simTime);
            if (lastQueueIncomplete && lastQueueAngle !== null && angleDeltaAbs(deployAngle, lastQueueAngle) > 0.6) {
              rev.trickleSwitches++;
            }
          }
          if (lastQueueAngle !== null && lastQueueType === chooseType && angleDeltaAbs(deployAngle, lastQueueAngle) < 0.45) {
            lastQueueBurst++;
          } else {
            lastQueueBurst = 1;
            lastQueueTarget = threatNeeded;
          }
          lastQueueAngle = deployAngle;
          lastQueueType = chooseType;
          lastQueueIncomplete = nowInArc < 2;
          if (trace) {
            const offStr = deployAngle !== threatAngle ? ` (offset from ${deg(threatAngle)})` : '';
            logT(wave, simTime, `QUEUE ${chooseType.padEnd(7)} @ ${deg(deployAngle)}${offStr} vs ${threatType} | gold=${Math.floor(gold)}g`);
          }
        } else if (rev && wave >= 5 && gold >= 4 && units.some((u) => u.team === 'enemy')) {
          rev.idleMusterSec += dt;
        }
        }
      }

      const unitById = new Map();
      for (const u of units) unitById.set(u.id, u);

      const applyHit = (attacker, defender) => {
        const spec = UNIT_TYPES[attacker.type];
        let mult = 1.0;
        if (spec) {
          if (spec.beats === defender.type) mult = BASE_COUNTER_MULT + (attacker.team === 'player' ? mods.counterBonus : 0);
          else if (spec.losesTo === defender.type) mult = DISADVANTAGE_MULT;
        }
        const dmg = attacker.damage * mult;
        defender.hp -= dmg;
        if (attacker.team === 'player' && spec) {
          attacker.dealtDmg += dmg;
          if (attacker.firstHitTime === null) {
            attacker.firstHitTime = simTime;
            if (rev) { rev.firstHitSum += Math.max(0, simTime - attacker.spawnTime); rev.firstHitCount++; }
          }
          if (rev) {
            rev.playerHits++;
            if (mult > 1.5) rev.counterHits++;
            else if (mult < 0.7) rev.resistedHits++;
          }
        }
        if (defender.hp <= 0) {
          if (defender.team === 'enemy') {
            attacker.kills++;
            if (rev) rev.enemiesKilled++;
            if (diag) diag.friendlyKills[attacker.type]++;
            enemyBountyBank += UNIT_TYPES[defender.type].bounty * (defender.isBoss ? BOSS_BOUNTY_MULT : 1) * mods.bountyMult;
            const drop = Math.floor(enemyBountyBank);
            if (drop > 0) { enemyBountyBank -= drop; coinsOnGround += drop; }
          } else {
            if (rev) {
              rev.friendlyDeaths++;
              if (UNIT_TYPES[defender.type].losesTo === attacker.type) rev.counteredDeaths++;
              const hasNearbyAlly = units.some((al) => al !== defender && al.hp > 0 && al.team === 'player' && Math.hypot(al.x - defender.x, al.y - defender.y) < 95);
              if (!hasNearbyAlly && defender.age < 6.0) rev.soloDeaths++;
            }
            if (trace && wave <= 5) {
              logT(wave, simTime, `LOST  ${defender.type.padEnd(7)} (age ${defender.age.toFixed(1)}s) to ${attacker.type}${attacker.isBoss ? '+BOSS' : ''}`);
            }
            if (diag) {
              diag.friendlyDeaths[defender.type]++;
              if (wave >= 4) {
                if (attacker.isBoss) diag.bossFriendlyKills[attacker.type]++;
                else diag.enemyFriendlyKills[attacker.type]++;
              }
            }
          }
        }
      };

      // Step units (mirrors game.js lane lock, counter bonus, tight castle-avoidance arc, and rally)
      for (const u of units) {
        if (u.hp <= 0) continue;
        u.age += dt;
        if (u.attackTimer > 0) u.attackTimer -= dt;
        if (u.retargetTimer > 0) u.retargetTimer = Math.max(0, u.retargetTimer - dt);

        const hasIncomingInLane =
          u.team === 'player' &&
          pendingSpawns.some((sp) => sp.timer <= EARLY_WARNING_LEAD + 1.0 && angleDeltaAbs(sp.angle, u.marchAngle) < 0.65);
        const hasLiveEnemyInLane =
          u.team === 'player' &&
          units.some((o) => o.hp > 0 && o.team === 'enemy' && angleDeltaAbs(Math.atan2(o.y - CY, o.x - CX), u.marchAngle) < 0.55);
        const isLanePhase = u.team === 'player' && (hasIncomingInLane || hasLiveEnemyInLane || u.age < 4.0);
        const aggroRange = u.team === 'player' ? Infinity : 175;

        let target = u.targetId ? unitById.get(u.targetId) : null;
        if (target && (target.hp <= 0 || target.team === u.team)) { target = null; u.targetId = null; }
        if (target && Number.isFinite(aggroRange) && Math.hypot(target.x - u.x, target.y - u.y) > aggroRange + 75) { target = null; u.targetId = null; }

        const scoreTarget = (other) => {
          const d = Math.hypot(other.x - u.x, other.y - u.y);
          if (u.team !== 'player') return d;
          const enemyDistToCastle = Math.hypot(other.x - CX, other.y - CY);
          const castleDangerZone = CASTLE_RADIUS + 185;
          const castlePriority = enemyDistToCastle < castleDangerZone ? ((castleDangerZone - enemyDistToCastle) / castleDangerZone) * 260 : 0;
          const angleDiff = angleDeltaAbs(Math.atan2(other.y - CY, other.x - CX), u.marchAngle);
          const counterBonus = UNIT_TYPES[u.type].beats === other.type ? 110 : 0;
          const effRange = u.range + other.radius + u.radius;
          if (u.age < 1.2 && d > Math.max(85, effRange)) return Infinity;
          if (isLanePhase) {
            if (angleDiff > 0.55 && d > Math.max(55, effRange)) return Infinity;
            return d + angleDiff * 420 - counterBonus - castlePriority * 0.4;
          }
          return d + angleDiff * 20 - counterBonus * 0.6 - castlePriority;
        };

        if (!target || u.retargetTimer <= 0) {
          let bestTarget = target, bestScore = target ? scoreTarget(target) - 24 : Infinity;
          for (const other of units) {
            if (other.hp <= 0 || other.team === u.team) continue;
            const d = Math.hypot(other.x - u.x, other.y - u.y);
            const enemyAtCastle = u.team === 'player' && !isLanePhase && Math.hypot(other.x - CX, other.y - CY) <= CASTLE_RADIUS + 120;
            if (d > aggroRange && !enemyAtCastle) continue;
            const score = scoreTarget(other);
            if (score < bestScore) { bestScore = score; bestTarget = other; }
          }
          if (bestTarget !== target) { target = bestTarget; u.targetId = bestTarget ? bestTarget.id : null; u.retargetTimer = 1.0; u.inAttackStance = false; }
          else if (target) u.retargetTimer = 1.0;
        }

        let vx = 0, vy = 0;
        if (target) {
          u.isGuarding = false;
          const dx = target.x - u.x, dy = target.y - u.y, dist = Math.hypot(dx, dy) || 1;
          const effRange = u.range + target.radius + u.radius;
          if (dist <= effRange) u.inAttackStance = true;
          else if (dist > effRange + 16) u.inAttackStance = false;
          if (u.inAttackStance) {
            if (u.attackTimer <= 0) {
              u.attackTimer = u.attackCooldown;
              if (u.type === 'ranged') projectiles.push({ attacker: u, target, timer: dist / ARROW_SPEED });
              else applyHit(u, target);
            }
          } else {
            const directAngle = Math.atan2(dy, dx);
            let moveAngle = directAngle;
            const toCastleX = CX - u.x, toCastleY = CY - u.y;
            const myCastleDist = Math.hypot(toCastleX, toCastleY);
            const dirX = dx / dist, dirY = dy / dist;
            const proj = toCastleX * dirX + toCastleY * dirY;
            if (proj > 0 && proj < dist && myCastleDist < CASTLE_RADIUS + u.radius + 34) {
              const perpDist = Math.hypot(u.x + dirX * proj - CX, u.y + dirY * proj - CY);
              const avoidRadius = CASTLE_RADIUS + u.radius + 5;
              if (perpDist < avoidRadius + 14) {
                const blend = Math.max(0, Math.min(1, (avoidRadius + 14 - perpDist) / 14));
                const myAngle = Math.atan2(u.y - CY, u.x - CX);
                const targetAngle = Math.atan2(target.y - CY, target.x - CX);
                const delta = Math.atan2(Math.sin(targetAngle - myAngle), Math.cos(targetAngle - myAngle));
                const tangentAngle = myAngle + (delta >= 0 ? 1 : -1) * (Math.PI / 2);
                moveAngle = directAngle + Math.atan2(Math.sin(tangentAngle - directAngle), Math.cos(tangentAngle - directAngle)) * blend;
              }
            }
            const defendingCastle = u.team === 'player' && Math.hypot(target.x - CX, target.y - CY) <= CASTLE_RADIUS + 120;
            const spd = u.speed * (defendingCastle ? 1.28 : 1.0);
            vx = Math.cos(moveAngle) * spd; vy = Math.sin(moveAngle) * spd;
          }
        } else if (u.team === 'enemy') {
          const dx = CX - u.x, dy = CY - u.y, dist = Math.hypot(dx, dy) || 1;
          const reach = CASTLE_RADIUS + u.radius + (u.type === 'ranged' ? ARCHER_CASTLE_RANGE : MELEE_CASTLE_RANGE);
          if (dist <= reach) {
            if (u.attackTimer <= 0) {
              u.attackTimer = u.attackCooldown;
              castle.hp = Math.max(0, castle.hp - u.damage);
              if (rev) {
                rev.castleHits++;
                const counterType = UNIT_TYPES[u.type].losesTo;
                const defended = units.some((p) => p.hp > 0 && p.team === 'player' && p.type === counterType && Math.hypot(p.x - u.x, p.y - u.y) < 130);
                if (!defended) rev.unansweredCastleHits++;
              }
              if (trace && (castle.hp <= 0 || Math.floor(castle.hp / 60) !== Math.floor((castle.hp + u.damage) / 60))) {
                logT(wave, simTime, `KEEP HIT by ${u.type}${u.isBoss ? '+BOSS' : ''} @ ${deg(Math.atan2(u.y - CY, u.x - CX))} -> ${Math.round(castle.hp)}/${castle.maxHp}`);
              }
              lastHitter = u.isBoss ? 'boss' : u.type;
              if (diag) {
                diag.castleDmgByType[lastHitter] += u.damage;
                if (wave >= 4) {
                  if (u.isBoss) diag.bossCastleDmg[u.type] += u.damage;
                  else diag.enemyCastleDmg[u.type] += u.damage;
                }
              }
              if (castle.hp <= 0) break;
            }
          } else {
            const mult = dist > COMBAT_RING ? 1 + (dist - COMBAT_RING) / (COMBAT_RING * 2) : 1;
            vx = (dx / dist) * u.speed * mult; vy = (dy / dist) * u.speed * mult;
          }
        } else {
          u.inAttackStance = false;
          const holdingLane = hasIncomingInLane || u.age < 4.0;
          const rallyAngle = holdingLane ? u.marchAngle : Math.atan2(u.y - CY, u.x - CX);
          const targetDist = holdingLane ? CASTLE_RADIUS + 82 : u.guardDist;
          const gdx = CX + Math.cos(rallyAngle) * targetDist - u.x, gdy = CY + Math.sin(rallyAngle) * targetDist - u.y;
          const gd = Math.hypot(gdx, gdy);
          if (gd <= 12) u.isGuarding = true;
          else if (gd > 28) u.isGuarding = false;
          if (!u.isGuarding) { vx = (gdx / (gd || 1)) * u.speed * 1.15; vy = (gdy / (gd || 1)) * u.speed * 1.15; }
        }

        u.x += vx * dt; u.y += vy * dt;
        const cdx = u.x - CX, cdy = u.y - CY, cdist = Math.hypot(cdx, cdy) || 1, minD = CASTLE_RADIUS + u.radius + 2;
        if (cdist < minD) { u.x = CX + (cdx / cdist) * minD; u.y = CY + (cdy / cdist) * minD; }
      }

      // Battlement Archers watchtower arrows (scales with Archer & attack-speed perks!)
      if (mods.towerStacks > 0) {
        castleTowerTimer -= dt;
        if (castleTowerTimer <= 0) {
          const towerCfg = P.castle_repair;
          const maxR = CASTLE_RADIUS + (towerCfg.towerRange || 210) * mods.rangedRangeMult;
          let tgt = null, bestD = maxR;
          for (const u of units) {
            if (u.hp <= 0 || u.team !== 'enemy') continue;
            const d = Math.hypot(u.x - CX, u.y - CY);
            if (d <= bestD) { bestD = d; tgt = u; }
          }
          if (tgt) {
            projectiles.push({
              attacker: { team: 'player', type: 'tower', damage: (towerCfg.towerDamage || 18) * mods.ageDmgMult * mods.rangedDmg, kills: 0 },
              target: tgt,
              timer: Math.max(0.05, (bestD - CASTLE_RADIUS) / (ARROW_SPEED * 1.15)),
            });
            castleTowerTimer = (towerCfg.towerCooldown || 1.15) * Math.pow(towerCfg.towerCooldownMult || 0.72, Math.max(0, mods.towerStacks - 1)) * mods.attackCooldownMult;
          }
        }
      }

      for (let i = projectiles.length - 1; i >= 0; i--) {
        const p = projectiles[i]; p.timer -= dt;
        if (p.timer <= 0) { if (p.target.hp > 0) applyHit(p.attacker, p.target); projectiles.splice(i, 1); }
      }
      for (let i = 0; i < units.length; i++) {
        const a = units[i]; if (a.hp <= 0) continue;
        for (let j = i + 1; j < units.length; j++) {
          const b = units[j]; if (b.hp <= 0) continue;
          const dx = b.x - a.x, dy = b.y - a.y, minSep = a.radius + b.radius + 2, d2 = dx * dx + dy * dy;
          if (d2 > 0.01 && d2 < minSep * minSep) {
            const dist = Math.sqrt(d2), push = (minSep - dist) * 0.35, nx = dx / dist, ny = dy / dist;
            a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
          }
        }
      }
      for (let i = units.length - 1; i >= 0; i--) if (units[i].hp <= 0) units.splice(i, 1);
      if (castle.hp <= 0) break;

      if (!units.some((u) => u.team === 'enemy') && pendingSpawns.length === 0) {
        if (pendingMuster) { gold += 1; waveSpent -= 1; if (rev) { rev.totalQueues--; waveQueueTimes.pop(); } pendingMuster = null; }
        gold += coinsOnGround; waveEarned += coinsOnGround; coinsOnGround = 0;
        if (rev) {
          const surv = units.filter((u) => u.team === 'player');
          for (const u of surv) {
            if (u.dealtDmg <= 0) rev.zeroDmgTroops++;
          }
          for (const qt of waveQueueTimes) {
            if (simTime - qt <= 3.0) rev.lateOverbuys++;
          }
          if (wave <= 4) { rev.earlyKeepHpSum += (castle.hp / castle.maxHp) * 100; rev.earlyWaves++; }
        }
        if (castle.hp < castle.maxHp) castle.hp = Math.min(castle.maxHp, castle.hp + Math.round(castle.maxHp * WAVE_REGEN_PCT));
        const ref = units.filter((u) => u.team === 'player').length * mods.refundRate;
        gold += ref; waveEarned += ref;
        if (trace) {
          const surv = units.filter((u) => u.team === 'player');
          console.log(`  => CLEARED W${wave} at t=${simTime.toFixed(1)}s | Keep ${castle.hp}/${castle.maxHp} | Gold ${gold.toFixed(1)}g (earned ${waveEarned.toFixed(1)}g, spent ${waveSpent}g) | Survivors: ${surv.length}`);
        }
        break;
      }
    }

    if (diag) {
      const pw = diag.perWaveGold[wave - 1];
      pw.runs++; pw.earned += waveEarned; pw.spent += waveSpent; pw.enemies += waveEnemies;
      if (wave >= 4) {
        const maxShare = Math.max(squadCounts.melee, squadCounts.ranged, squadCounts.cavalry) / squadCount;
        let bucket = diag.compStats.mixed;
        if (maxShare >= 0.5) {
          if (squadCounts.melee >= squadCounts.ranged && squadCounts.melee >= squadCounts.cavalry) bucket = diag.compStats.heavyMelee;
          else if (squadCounts.ranged >= squadCounts.melee && squadCounts.ranged >= squadCounts.cavalry) bucket = diag.compStats.heavyRanged;
          else bucket = diag.compStats.heavyCavalry;
        }
        bucket.waves++;
        if (castle.hp <= 0) bucket.deaths++;
        bucket.hpLostSum += Math.max(0, ((hpStart - castle.hp) / castle.maxHp) * 100);
      }
    }

    if (castle.hp <= 0) {
      if (diag) {
        diag.deaths++;
        if (gold < 1) diag.deathBroke++;
        else if (gold < 4) diag.deathLowGold++;
        else diag.deathHasGold++;
      }
      return { won: false, elimWave: wave, age2Wave, age3Wave };
    }

    if (wave < MAX_WAVES) {
      const nextAge = AGES[castleAge];
      const emergencyHeal = castle.hp / castle.maxHp < 0.5;
      const effReserve = profile.proV2
        ? (wave === MAX_WAVES - 1 ? 0 : emergencyHeal ? 1 : 4)
        : (profile.ageReserve ?? 4);
      if (nextAge && Math.floor(gold) >= nextAge.cost + effReserve && profile.buyAges) {
        gold -= nextAge.cost; castleAge = nextAge.age;
        const prevMax = castle.maxHp;
        castle.maxHp = Math.round(castle.maxHp * nextAge.castleHpMult);
        castle.hp = Math.min(castle.maxHp, castle.hp + (castle.maxHp - prevMax));
        mods.globalHpMult *= nextAge.unitHpMult; mods.ageDmgMult *= nextAge.unitDmgMult;
        mods.speedMult *= nextAge.unitSpeedMult; mods.attackCooldownMult *= 1 - nextAge.unitAtkSpdBonus;
        mods.buildTimeMult *= nextAge.unitBuildTimeMult;
        if (castleAge === 2) age2Wave = wave;
        if (castleAge === 3) age3Wave = wave;
        if (trace) console.log(`  => AGE UP to Age ${castleAge}! Keep ${castle.hp}/${castle.maxHp}, Gold ${gold.toFixed(1)}g`);
      }
      let choices = [...PERK_POOL].sort(() => Math.random() - 0.5).slice(0, 3);
      if (profile.perkMode !== 'random') {
        const taxCount = perkCounts.tax_collectors || 0;
        const qmCount = perkCounts.quartermaster || 0;
        const swiftCount = perkCounts.swift_muster || 0;
        const cmCount = perkCounts.counter_mastery || 0;
        const cavPowCount = perkCounts.cavalry_power || 0;
        const needPreW10Heal = wave === MAX_WAVES - 1 && castle.hp / castle.maxHp < 0.88;
        const prio = profile.proV2
          ? (castle.hp / castle.maxHp < 0.42 || needPreW10Heal
              ? ['castle_repair', 'volley_drills', 'swift_muster', 'cavalry_power', 'counter_mastery', 'forged_armor']
              : wave <= 4 && (taxCount + qmCount) < 2
                ? ['tax_collectors', 'quartermaster', 'counter_mastery', 'swift_muster', 'cavalry_power', 'archer_power', 'melee_power', 'volley_drills', 'forged_armor', 'war_drums']
                : cmCount < 1
                  ? ['counter_mastery', 'swift_muster', 'volley_drills', 'cavalry_power', 'archer_power', 'melee_power', 'forged_armor', 'war_drums', 'tax_collectors', 'quartermaster']
                  : swiftCount < 3
                    ? ['swift_muster', 'volley_drills', 'cavalry_power', 'archer_power', 'melee_power', 'forged_armor', 'counter_mastery', 'war_drums', 'tax_collectors', 'quartermaster']
                    : cavPowCount < 1
                      ? ['cavalry_power', 'volley_drills', 'archer_power', 'melee_power', 'forged_armor', 'counter_mastery', 'war_drums', 'swift_muster', 'castle_repair']
                      : ['volley_drills', 'archer_power', 'melee_power', 'forged_armor', 'cavalry_power', 'counter_mastery', 'war_drums', 'swift_muster', 'castle_repair'])
          : (castle.hp / castle.maxHp < 0.45
              ? ['castle_repair', 'swift_muster', 'volley_drills', 'forged_armor', 'tax_collectors']
              : profile.perkMode === 'econ' && wave <= 5
                ? ['tax_collectors', 'quartermaster', 'swift_muster', 'volley_drills', 'forged_armor', 'counter_mastery']
                : ['swift_muster', 'volley_drills', 'forged_armor', 'counter_mastery', 'melee_power', 'cavalry_power']);
        const topTier = new Set(prio.slice(0, profile.proV2 ? (needPreW10Heal || (castleAge >= 3 && swiftCount < 2) ? 1 : castleAge >= 3 ? (swiftCount < 3 ? 2 : 3) : 2) : 3));
        const maxRerolls = profile.proV2 ? (castleAge >= 3 || needPreW10Heal ? 10 : 2) : 1;
        for (let rr = 0; rr < maxRerolls; rr++) {
          if (!profile.useRerolls || choices.some((c) => topTier.has(c.id))) break;
          const nextA = AGES[castleAge];
          const canAffordReroll = profile.proV2
            ? (!nextA ? gold >= 10 : (needPreW10Heal && gold >= 12) || gold >= nextA.cost + 8)
            : (!nextA ? gold >= 8 : gold >= nextA.cost + 10);
          if (!canAffordReroll || gold < PERK_REROLL_COST) break;
          gold -= PERK_REROLL_COST;
          const prevIds = new Set(choices.map((c) => c.id));
          choices = PERK_POOL.filter((p) => !prevIds.has(p.id)).sort(() => Math.random() - 0.5).slice(0, 3);
        }
        choices.sort((a, b) => ((prio.indexOf(a.id) === -1 ? 99 : prio.indexOf(a.id)) - (prio.indexOf(b.id) === -1 ? 99 : prio.indexOf(b.id))));
      }
      perkCounts[choices[0].id] = (perkCounts[choices[0].id] || 0) + 1;
      if (rev) rev.perksPicked[choices[0].id] = (rev.perksPicked[choices[0].id] || 0) + 1;
      choices[0].apply(mods, castle);
      if (trace) console.log(`  => PICK PERK: ${choices[0].id} (from [${choices.map((c) => c.id).join(', ')}]) | Gold ${gold.toFixed(1)}g`);
    }
  }
  return { won: true, elimWave: 0, age2Wave, age3Wave };
}

// ============================================================================
// REPORT 1: 6-STRATEGY PER-WAVE ELIMINATION % MATRIX
// ============================================================================
const STRATEGIES = [
  { name: '1. Noob (~50% cntr, rand)',       counterAccuracy: 0.35, overbuildRatio: 0.60, coinPickupRate: 0.4,  reactionDelay: 0.65, buyAges: false, perkMode: 'random', ageReserve: 4, reuseTroops: false, tankChip: false, useRerolls: false },
  { name: '2. Novice (~75% cntr, rand)',     counterAccuracy: 0.65, overbuildRatio: 0.58, coinPickupRate: 0.5,  reactionDelay: 0.50, buyAges: false, perkMode: 'random', ageReserve: 4, reuseTroops: false, tankChip: false, useRerolls: false },
  { name: '3. Spammer (90% cntr, overbld)',  counterAccuracy: 0.90, overbuildRatio: 0.62, coinPickupRate: 0.85, reactionDelay: 0.22, buyAges: true,  perkMode: 'combat', ageReserve: 4, reuseTroops: false, tankChip: false, useRerolls: false },
  { name: '4. Balanced (95%, combat+Age)',   counterAccuracy: 0.95, overbuildRatio: 0.42, coinPickupRate: 0.95, reactionDelay: 0.16, buyAges: true,  perkMode: 'combat', ageReserve: 3, reuseTroops: true,  tankChip: true,  useRerolls: true  },
  { name: '5. Combat-Only (100%, no Age)',   counterAccuracy: 1.0,  overbuildRatio: 0.38, coinPickupRate: 1.0,  reactionDelay: 0.12, buyAges: false, perkMode: 'combat', ageReserve: 4, reuseTroops: true,  tankChip: false, useRerolls: true  },
  { name: '6. Econ Age-Rush (100%, Pro)',    counterAccuracy: 1.0,  overbuildRatio: 0.36, coinPickupRate: 1.0,  reactionDelay: 0.04, buyAges: true,  perkMode: 'econ',   ageReserve: 5, reuseTroops: true,  tankChip: true,  useRerolls: true,  proV2: true  },
];

function runMatrix(runs) {
  console.log(`\n=== Per-Wave Elimination % Matrix (${runs} runs/strategy) ===`);
  console.log('Strategy                          |  W1 |  W2 |  W3 |  W4 |  W5 |  W6 |  W7 |  W8 |  W9 | W10 | WIN% | AvgW | AgeII | AgeIII');
  console.log('----------------------------------+-----+-----+-----+-----+-----+-----+-----+-----+-----+-----+------+------+-------+-------');
  for (const s of STRATEGIES) {
    const elim = Array(MAX_WAVES).fill(0);
    let wins = 0, wSum = 0, a2 = 0, a3 = 0, a2w = 0, a3w = 0;
    for (let r = 0; r < runs; r++) {
      const res = runGame(s);
      if (res.won) { wins++; wSum += MAX_WAVES; }
      else { elim[res.elimWave - 1]++; wSum += res.elimWave; }
      if (res.age2Wave) { a2++; a2w += res.age2Wave; }
      if (res.age3Wave) { a3++; a3w += res.age3Wave; }
    }
    const cols = elim.map((c) => `${String(Math.round((c / runs) * 100)).padStart(2)}%`).join(' | ');
    const winPct = `${String(Math.round((wins / runs) * 100)).padStart(3)}%`;
    const avgW = (wSum / runs).toFixed(1).padStart(4);
    const a2Str = a2 ? `W${(a2w / a2).toFixed(1)}` : '  - ';
    const a3Str = a3 ? `W${(a3w / a3).toFixed(1)}` : '  - ';
    console.log(`${s.name.padEnd(33)} | ${cols} | ${winPct} | ${avgW} | ${a2Str.padStart(5)} | ${a3Str.padStart(6)}`);
  }
}

// ============================================================================
// REPORT 2: HEAD-TO-HEAD 2v4 & 2v5 COUNTER DUEL BENCHMARK
// ============================================================================
function runDuels() {
  console.log('\n=== Head-to-Head Counter Duel Benchmark (100 duels each, Base Stats) ===');
  const duel = (aType, aN, bType, bN) => {
    let wins = 0, hpPctSum = 0;
    for (let r = 0; r < 100; r++) {
      const units = [], projs = [];
      for (let i = 0; i < aN; i++) units.push({ team: 'a', type: aType, x: 0, y: (i - (aN - 1) / 2) * 20, hp: UNIT_TYPES[aType].hp, max: UNIT_TYPES[aType].hp, t: Math.random() * 0.2 });
      for (let i = 0; i < bN; i++) units.push({ team: 'b', type: bType, x: 240, y: (i - (bN - 1) / 2) * 20, hp: UNIT_TYPES[bType].hp, max: UNIT_TYPES[bType].hp, t: Math.random() * 0.2 });
      for (let step = 0; step < 600; step++) {
        const dt = 0.05;
        for (const u of units) {
          if (u.hp <= 0) continue;
          u.t -= dt;
          let tgt = null, bd = 1e9;
          for (const o of units) { if (o.hp > 0 && o.team !== u.team) { const d = Math.hypot(o.x - u.x, o.y - u.y); if (d < bd) { bd = d; tgt = o; } } }
          if (!tgt) continue;
          const sp = UNIT_TYPES[u.type], eff = sp.range + sp.radius + UNIT_TYPES[tgt.type].radius;
          if (bd <= eff) {
            if (u.t <= 0) {
              u.t = sp.attackCooldown;
              const mult = sp.beats === tgt.type ? BASE_COUNTER_MULT : sp.losesTo === tgt.type ? DISADVANTAGE_MULT : 1;
              if (u.type === 'ranged') projs.push({ tgt, dmg: sp.damage * mult, t: bd / 240 });
              else tgt.hp -= sp.damage * mult;
            }
          } else { u.x += ((tgt.x - u.x) / bd) * sp.speed * dt; u.y += ((tgt.y - u.y) / bd) * sp.speed * dt; }
        }
        for (let i = projs.length - 1; i >= 0; i--) { projs[i].t -= dt; if (projs[i].t <= 0) { if (projs[i].tgt.hp > 0) projs[i].tgt.hp -= projs[i].dmg; projs.splice(i, 1); } }
        if (!units.some((u) => u.team === 'a' && u.hp > 0) || !units.some((u) => u.team === 'b' && u.hp > 0)) break;
      }
      const aAlive = units.filter((u) => u.team === 'a' && u.hp > 0);
      if (aAlive.length > 0) { wins++; hpPctSum += (aAlive.reduce((s, u) => s + u.hp / u.max, 0) / aN) * 100; }
    }
    console.log(`  ${aN} ${aType.padEnd(7)} vs ${bN} ${bType.padEnd(7)} -> Win: ${String(wins).padStart(3)}% | Avg Team HP Left: ${String(Math.round(hpPctSum / 100)).padStart(2)}%`);
  };
  duel('melee', 2, 'cavalry', 4);
  duel('ranged', 2, 'melee', 4);
  duel('cavalry', 2, 'ranged', 4);
  duel('melee', 2, 'cavalry', 5);
  duel('ranged', 2, 'melee', 5);
  duel('cavalry', 2, 'ranged', 5);
}

// ============================================================================
// REPORT 3: DEEP DIAGNOSTICS (DEATH CAUSES, K/D, ECONOMY, WAVE COMPOSITIONS)
// ============================================================================
function runDiag(runs) {
  const pro = STRATEGIES[5];
  const diag = {
    deaths: 0, deathBroke: 0, deathLowGold: 0, deathHasGold: 0,
    castleDmgByType: { melee: 0, ranged: 0, cavalry: 0, boss: 0 },
    friendlySpawned: { melee: 0, ranged: 0, cavalry: 0 },
    friendlyKills: { melee: 0, ranged: 0, cavalry: 0 },
    friendlyDeaths: { melee: 0, ranged: 0, cavalry: 0 },
    enemySpawned: { melee: 0, ranged: 0, cavalry: 0 },
    enemyCastleDmg: { melee: 0, ranged: 0, cavalry: 0 },
    enemyFriendlyKills: { melee: 0, ranged: 0, cavalry: 0 },
    bossSpawned: { melee: 0, ranged: 0, cavalry: 0 },
    bossCastleDmg: { melee: 0, ranged: 0, cavalry: 0 },
    bossFriendlyKills: { melee: 0, ranged: 0, cavalry: 0 },
    compStats: {
      heavyMelee: { waves: 0, deaths: 0, hpLostSum: 0 },
      heavyRanged: { waves: 0, deaths: 0, hpLostSum: 0 },
      heavyCavalry: { waves: 0, deaths: 0, hpLostSum: 0 },
      mixed: { waves: 0, deaths: 0, hpLostSum: 0 },
    },
    perWaveGold: Array.from({ length: MAX_WAVES }, () => ({ runs: 0, earned: 0, spent: 0, enemies: 0 })),
  };

  for (let r = 0; r < runs; r++) runGame(pro, diag);

  console.log(`\n=== Deep Diagnostics: ${pro.name} (${runs} runs) ===`);
  console.log(`Losses: ${diag.deaths}/${runs} | Broke (<1g): ${Math.round((diag.deathBroke / Math.max(1, diag.deaths)) * 100)}% | Low (1-3g): ${Math.round((diag.deathLowGold / Math.max(1, diag.deaths)) * 100)}% | Bottlenecked (4g+): ${Math.round((diag.deathHasGold / Math.max(1, diag.deaths)) * 100)}%`);

  const totDmg = Object.values(diag.castleDmgByType).reduce((a, b) => a + b, 0) || 1;
  console.log(`Castle DMG share: Melee ${Math.round((diag.castleDmgByType.melee / totDmg) * 100)}% | Archers ${Math.round((diag.castleDmgByType.ranged / totDmg) * 100)}% | Cavalry ${Math.round((diag.castleDmgByType.cavalry / totDmg) * 100)}% | Bosses ${Math.round((diag.castleDmgByType.boss / totDmg) * 100)}%`);

  console.log('\nFriendly Unit K/D:');
  for (const k of UNIT_KEYS) {
    const sp = diag.friendlySpawned[k] || 1;
    console.log(`  ${k.padEnd(7)}: kills/unit ${(diag.friendlyKills[k] / sp).toFixed(2)} | survival ${Math.round((1 - diag.friendlyDeaths[k] / sp) * 100)}%`);
  }

  console.log('\nEnemy Lethality (Normal Units, Waves 4-10):');
  for (const k of UNIT_KEYS) {
    const sp = diag.enemySpawned[k] || 1;
    console.log(`  ${k.padEnd(7)}: Castle DMG / 100: ${String(Math.round((diag.enemyCastleDmg[k] / sp) * 100)).padStart(4)} | Friendly kills / 100: ${((diag.enemyFriendlyKills[k] / sp) * 100).toFixed(1)}`);
  }

  console.log('\nWave Composition Lethality (Waves 4-10):');
  for (const [k, s] of Object.entries(diag.compStats)) {
    if (!s.waves) continue;
    console.log(`  ${k.padEnd(13)}: ${String(s.waves).padStart(3)} waves | Death Rate: ${String(Math.round((s.deaths / s.waves) * 100)).padStart(2)}% | Avg Keep HP Lost: ${(s.hpLostSum / s.waves).toFixed(1)}%`);
  }

  console.log('\nWave Economy (Avg Earned vs Spent):');
  diag.perWaveGold.forEach((pw, i) => {
    if (!pw.runs) return;
    console.log(`  W${String(i + 1).padEnd(2)} (${String(pw.runs).padStart(3)} runs): avg ${String(Math.round(pw.enemies / pw.runs)).padStart(3)} enemies | earned ${(pw.earned / pw.runs).toFixed(1).padStart(5)}g | spent ${(pw.spent / pw.runs).toFixed(1).padStart(5)}g | net ${((pw.earned - pw.spent) / pw.runs).toFixed(1).padStart(6)}g`);
  });
}

function runReview(runs) {
  const pro = STRATEGIES[5];
  const rev = {
    totalQueues: 0, enemiesKilled: 0, zeroDmgTroops: 0, lateOverbuys: 0,
    trickleSwitches: 0, idleMusterSec: 0,
    friendlyDeaths: 0, soloDeaths: 0, counteredDeaths: 0,
    castleHits: 0, unansweredCastleHits: 0,
    playerHits: 0, counterHits: 0, resistedHits: 0,
    firstHitSum: 0, firstHitCount: 0,
    earlyKeepHpSum: 0, earlyWaves: 0,
    perksPicked: {},
  };
  let wins = 0;
  const lossWaves = {};
  for (let r = 0; r < runs; r++) {
    const res = runGame(pro, null, false, rev);
    if (res.won) wins++;
    else lossWaves[res.elimWave] = (lossWaves[res.elimWave] || 0) + 1;
  }
  const pct = (a, b) => `${((a / Math.max(1, b)) * 100).toFixed(1)}%`;
  const troopPerKill = (rev.totalQueues / Math.max(1, rev.enemiesKilled)).toFixed(3);
  const killsPerTroop = (rev.enemiesKilled / Math.max(1, rev.totalQueues)).toFixed(2);
  console.log(`\n=== Automated Gameplay Review: ${pro.name} (${runs} runs | WIN ${wins}/${runs} = ${pct(wins, runs)}) ===`);
  if (Object.keys(lossWaves).length) console.log(`  Loss Waves             : ${Object.entries(lossWaves).map(([w, c]) => `W${w}:${c}`).join(', ')}`);
  console.log(`  Purchased : Killed     : ${rev.totalQueues} troops : ${rev.enemiesKilled} enemies (${troopPerKill} troops/kill | ${killsPerTroop} kills/troop)`);
  console.log(`  Unnecessary (0-DMG)    : ${rev.zeroDmgTroops} / ${rev.totalQueues} troops (${pct(rev.zeroDmgTroops, rev.totalQueues)}) — survived wave having dealt 0 damage`);
  console.log(`  Late Overbuys (<3s)    : ${rev.lateOverbuys} / ${rev.totalQueues} troops (${pct(rev.lateOverbuys, rev.totalQueues)}) — queued in the final 3s of a wave`);
  console.log(`  Counter Hit Accuracy   : ${pct(rev.counterHits, rev.playerHits)} counter hits | ${pct(rev.resistedHits, rev.playerHits)} resisted hits`);
  console.log(`  Time-to-First-Hit      : ${(rev.firstHitSum / Math.max(1, rev.firstHitCount)).toFixed(2)}s avg after spawn`);
  console.log(`  Early Keep HP (W1-W4)  : ${(rev.earlyKeepHpSum / Math.max(1, rev.earlyWaves)).toFixed(1)}% avg HP left (high % = room to greed-tank more)`);
  console.log(`  Trickle Flank Switches : ${rev.trickleSwitches} / ${rev.totalQueues} queues (${pct(rev.trickleSwitches, rev.totalQueues)}) — switched flank after only 1 unit`);
  console.log(`  Solo Early Deaths      : ${rev.soloDeaths} / ${rev.friendlyDeaths} deaths (${pct(rev.soloDeaths, rev.friendlyDeaths)}) — died <6s with 0 allies within 95px`);
  console.log(`  Hard-Countered Deaths  : ${rev.counteredDeaths} / ${rev.friendlyDeaths} deaths (${pct(rev.counteredDeaths, rev.friendlyDeaths)}) — killed by enemy counter type`);
  console.log(`  Unanswered Keep Hits   : ${rev.unansweredCastleHits} / ${rev.castleHits} hits (${pct(rev.unansweredCastleHits, rev.castleHits)}) — hit keep with 0 counters within 130px`);
  console.log(`  Idle Muster (W5+, 4g+) : ${(rev.idleMusterSec / runs).toFixed(1)}s avg/run — sitting on 4g+ with enemies alive`);
  const sortedPerks = Object.entries(rev.perksPicked).sort((a, b) => b[1] - a[1]);
  console.log(`  Perk Pick Counts       : ${sortedPerks.map(([k, v]) => `${k}:${v}`).join(', ')}`);
}

// ============================================================================
// CLI ENTRYPOINT
// ============================================================================
const args = process.argv.slice(2);
const runsArg = args.find((a) => a.startsWith('--runs='));
const runs = runsArg ? Math.max(10, parseInt(runsArg.split('=')[1], 10) || 60) : 60;
const wantAll = args.includes('--all');
const wantDuels = wantAll || args.includes('--duels');
const wantDiag = wantAll || args.includes('--diag');
const wantTrace = args.includes('--trace');
const wantReview = wantAll || args.includes('--review');
const wantMatrix = wantAll || (!wantDuels && !wantDiag && !wantTrace && !wantReview) || args.includes('--matrix');

if (wantTrace) {
  const res = runGame(STRATEGIES[5], null, true);
  console.log(`\n=== TRACE RESULT: ${res.won ? 'VICTORY!' : `DEFEATED ON WAVE ${res.elimWave}`} | AgeII: ${res.age2Wave ? 'W' + res.age2Wave : '-'} | AgeIII: ${res.age3Wave ? 'W' + res.age3Wave : '-'} ===`);
}
if (wantMatrix) runMatrix(runs);
if (wantDuels) runDuels();
if (wantDiag) runDiag(runs);
if (wantReview) runReview(runs);
