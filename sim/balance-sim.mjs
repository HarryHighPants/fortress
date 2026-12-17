#!/usr/bin/env node
// Fortress — Headless Monte Carlo Balance Simulator
// Mirrors C:\Users\hazzi\fortress\game.js physics, combat, waves, Ages, and perks.
//
// Usage:
//   node sim/balance-sim.mjs              # 6-strategy per-wave elimination % matrix (default)
//   node sim/balance-sim.mjs --duels      # Head-to-head 2v4 & 2v5 counter duel benchmark
//   node sim/balance-sim.mjs --diag       # Deep death causes, unit K/D, economy, & composition lethality
//   node sim/balance-sim.mjs --all        # Run all 3 reports
//   node sim/balance-sim.mjs --runs=100   # Override Monte Carlo run count (default: 60)

// ============================================================================
// GAME CONSTANTS (keep synced with ../game.js)
// ============================================================================
const UNIT_TYPES = {
  melee:   { id: 'melee',   cost: 1, buildTime: 1.1, hp: 140, speed: 32, damage: 18, range: 24,  attackCooldown: 0.95, radius: 9,    bounty: 0.5, beats: 'cavalry', losesTo: 'ranged' },
  ranged:  { id: 'ranged',  cost: 1, buildTime: 1.1, hp: 82,  speed: 28, damage: 15, range: 145, attackCooldown: 1.08, radius: 8,    bounty: 0.5, beats: 'melee',   losesTo: 'cavalry' },
  cavalry: { id: 'cavalry', cost: 1, buildTime: 1.1, hp: 112, speed: 58, damage: 19, range: 24,  attackCooldown: 0.92, radius: 14.5, bounty: 0.5, beats: 'ranged',  losesTo: 'melee' },
};
const UNIT_KEYS = ['melee', 'ranged', 'cavalry'];
const BASE_COUNTER_MULT = 3.0;
const DISADVANTAGE_MULT = 0.52;
const EARLY_WARNING_LEAD = 6.5;
const MAX_WAVES = 10;
const STARTING_GOLD = 8;
const PERK_REROLL_COST = 3;
const CASTLE_RADIUS = 72;
const CASTLE_MAX_HP = 600;
const WAVE_REGEN_PCT = 0.1;
const WORLD_W = 1100;
const WORLD_H = 720;
const CX = WORLD_W / 2;
const CY = WORLD_H / 2;
const COMBAT_RING = Math.min(WORLD_W, WORLD_H) / 2 - 22;

const AGES = [
  { age: 1, cost: 0,  castleHpMult: 1,   unitHpMult: 1,    unitDmgMult: 1,    unitSpeedMult: 1,    unitAtkSpdBonus: 0,    unitBuildTimeMult: 1 },
  { age: 2, cost: 20, castleHpMult: 1.4, unitHpMult: 1.2,  unitDmgMult: 1.2,  unitSpeedMult: 1.1,  unitAtkSpdBonus: 0.1,  unitBuildTimeMult: 0.78 },
  { age: 3, cost: 60, castleHpMult: 1.5, unitHpMult: 1.25, unitDmgMult: 1.25, unitSpeedMult: 1.12, unitAtkSpdBonus: 0.12, unitBuildTimeMult: 0.74 },
];

const PERK_POOL = [
  { id: 'melee_power',     apply: (m) => { m.meleeDmg *= 1.25; m.meleeHpMult *= 1.2; } },
  { id: 'archer_power',    apply: (m) => { m.rangedDmg *= 1.25; m.rangedRangeMult *= 1.2; } },
  { id: 'cavalry_power',   apply: (m) => { m.cavalryDmg *= 1.25; m.cavalryHpMult *= 1.25; } },
  { id: 'counter_mastery', apply: (m) => { m.counterBonus += 0.2; } },
  { id: 'forged_armor',    apply: (m) => { m.globalHpMult *= 1.15; } },
  { id: 'swift_muster',    apply: (m) => { m.buildTimeMult *= 0.75; } },
  { id: 'war_drums',       apply: (m) => { m.speedMult *= 1.18; } },
  { id: 'volley_drills',   apply: (m) => { m.attackCooldownMult *= 0.84; } },
  { id: 'castle_repair',   apply: (m, c) => { c.maxHp = Math.round(c.maxHp * 1.5); c.hp = c.maxHp; } },
  { id: 'tax_collectors',  apply: (m) => { m.bountyMult *= 1.2; } },
  { id: 'quartermaster',   apply: (m) => { m.refundRate = Math.min(1.0, m.refundRate + 0.25); } },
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
function runGame(profile, diag = null) {
  const castle = { hp: CASTLE_MAX_HP, maxHp: CASTLE_MAX_HP };
  let gold = STARTING_GOLD;
  let castleAge = 1;
  let enemyBountyBank = 0;
  let age2Wave = null, age3Wave = null;
  let nextUnitId = 1;

  const mods = {
    meleeDmg: 1, meleeHpMult: 1, rangedDmg: 1, rangedRangeMult: 1,
    cavalryDmg: 1, cavalryHpMult: 1, globalHpMult: 1, ageDmgMult: 1,
    counterBonus: 0, buildTimeMult: 1, speedMult: 1, attackCooldownMult: 1,
    bountyMult: 1, refundRate: 0,
  };

  const createUnit = (team, type, x, y, marchAngle, hpOverride, dmgOverride, isBoss = false) => {
    const spec = UNIT_TYPES[type];
    let hp = hpOverride ?? spec.hp;
    let dmg = dmgOverride ?? spec.damage;
    let speed = spec.speed * (isBoss ? 0.88 : 1);
    let range = spec.range;
    let cd = spec.attackCooldown;
    if (team === 'player') {
      if (type === 'melee') { hp *= mods.meleeHpMult; dmg *= mods.meleeDmg; }
      else if (type === 'ranged') { dmg *= mods.rangedDmg; range *= mods.rangedRangeMult; }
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
      (1 + Math.pow(Math.max(0, wave - 3) / (MAX_WAVES - 3), 1.65) * 1.55) *
      (wave === MAX_WAVES ? 1.2 : 1);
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
      const stagger = Math.max(0.95, 4.4 - wave * 0.35);
      const isBoss = i >= squadCount - bossCount;
      squadCounts[type]++;
      waveEnemies += count + (isBoss ? 1 : 0);
      pendingSpawns.push({ angle, type, count, timer: EARLY_WARNING_LEAD + i * stagger, isBoss });
    }

    const dt = 0.08;
    let simTime = 0, aiCooldown = 0;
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
            units.push(createUnit('enemy', sp.type, anchor.x, anchor.y, Math.atan2(CY - anchor.y, CX - anchor.x), spec.hp * 3.5, spec.damage * 1.8, true));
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
          units.push(createUnit('player', pendingMuster.type, CX + Math.cos(a) * (CASTLE_RADIUS + 18), CY + Math.sin(a) * (CASTLE_RADIUS + 18), a));
          pendingMuster = null;
        }
      }

      // Player AI deployment decision
      aiCooldown -= dt;
      if (!pendingMuster && gold >= 1 && aiCooldown <= 0) {
        let threatAngle = null, threatType = null;
        const enemies = units.filter((u) => u.team === 'enemy');
        const players = units.filter((u) => u.team === 'player');
        const baseRatio = profile.reuseTroops
          ? (castleAge >= 3 || wave === MAX_WAVES ? 0.55 : profile.overbuildRatio / Math.pow(playerPowerFactor, 0.72))
          : profile.overbuildRatio;

        let bestUrgency = -Infinity;
        for (const e of enemies) {
          const d = Math.hypot(e.x - CX, e.y - CY);
          const ea = Math.atan2(e.y - CY, e.x - CX);
          const counterType = UNIT_TYPES[e.type].losesTo;
          const sectorWidth = profile.reuseTroops ? 1.15 : 0.7;
          const sectorFriendlies = players.reduce((acc, p) => {
            const pa = Math.atan2(p.y - CY, p.x - CX);
            const inArc = angleDeltaAbs(pa, ea) < sectorWidth;
            const idleNearKeep = profile.reuseTroops && p.isGuarding && p.type === counterType;
            if (!inArc && !idleNearKeep) return acc;
            if (profile.reuseTroops) return acc + (p.type === counterType ? 1.0 : p.type === e.type ? 0.45 : 0.15);
            return acc + 1;
          }, 0);
          const sectorEnemies = enemies.reduce((acc, o) => {
            const oa = Math.atan2(o.y - CY, o.x - CX);
            if (angleDeltaAbs(oa, ea) >= 0.75) return acc;
            return acc + (o.isBoss ? (profile.reuseTroops ? 3.2 : 1.5) : 1);
          }, 0);
          const nextAge = AGES[castleAge];
          const canTankChip = profile.tankChip && nextAge && castle.hp / castle.maxHp > 0.65 && sectorEnemies <= 2 && !e.isBoss && gold >= nextAge.cost - 5;
          const needed = Math.max(1, Math.ceil(sectorEnemies * baseRatio));
          if (!canTankChip && sectorFriendlies < needed) {
            const urgency = (1000 - d) + (e.isBoss && profile.reuseTroops ? 240 : 0);
            if (urgency > bestUrgency) { bestUrgency = urgency; threatAngle = ea; threatType = e.type; }
          }
        }
        if (threatType === null) {
          for (const sp of pendingSpawns) {
            if (sp.timer <= (profile.reuseTroops ? 3.8 : EARLY_WARNING_LEAD)) {
              const counterType = UNIT_TYPES[sp.type].losesTo;
              const sectorFriendlies = players.reduce((acc, p) => {
                const pa = Math.atan2(p.y - CY, p.x - CX);
                if (angleDeltaAbs(pa, sp.angle) >= (profile.reuseTroops ? 1.0 : 0.7)) return acc;
                if (profile.reuseTroops) return acc + (p.type === counterType ? 1.0 : 0.25);
                return acc + 1;
              }, 0);
              const spWeight = sp.count + (sp.isBoss && profile.reuseTroops ? 3 : 0);
              const needed = Math.max(1, Math.ceil(spWeight * baseRatio * 0.75));
              if (sectorFriendlies < needed) { threatAngle = sp.angle; threatType = sp.type; break; }
            }
          }
        }
        if (threatType) {
          let chooseType = UNIT_TYPES[threatType].losesTo;
          if (Math.random() > profile.counterAccuracy) chooseType = UNIT_KEYS[Math.floor(Math.random() * 3)];
          gold -= 1;
          waveSpent += 1;
          pendingMuster = { type: chooseType, angle: threatAngle, timer: UNIT_TYPES[chooseType].buildTime * mods.buildTimeMult };
          aiCooldown = profile.reactionDelay;
        }
      }

      const unitById = new Map();
      for (const u of units) unitById.set(u.id, u);

      const applyHit = (attacker, defender) => {
        const spec = UNIT_TYPES[attacker.type];
        let mult = 1.0;
        if (spec.beats === defender.type) mult = BASE_COUNTER_MULT + (attacker.team === 'player' ? mods.counterBonus : 0);
        else if (spec.losesTo === defender.type) mult = DISADVANTAGE_MULT;
        defender.hp -= attacker.damage * mult;
        if (defender.hp <= 0) {
          if (defender.team === 'enemy') {
            if (diag) diag.friendlyKills[attacker.type]++;
            enemyBountyBank += UNIT_TYPES[defender.type].bounty * (defender.isBoss ? 3 : 1) * mods.bountyMult;
            const drop = Math.floor(enemyBountyBank);
            if (drop > 0) { enemyBountyBank -= drop; coinsOnGround += drop; }
          } else if (diag) {
            diag.friendlyDeaths[defender.type]++;
            if (wave >= 4) {
              if (attacker.isBoss) diag.bossFriendlyKills[attacker.type]++;
              else diag.enemyFriendlyKills[attacker.type]++;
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
          if (u.age < 1.2 && d > 85) return Infinity;
          if (isLanePhase) {
            if (angleDiff > 0.55 && d > 55) return Infinity;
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
              if (u.type === 'ranged') projectiles.push({ attacker: u, target, timer: dist / 240 });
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
          const reach = CASTLE_RADIUS + u.radius + (u.type === 'ranged' ? 95 : 8);
          if (dist <= reach) {
            if (u.attackTimer <= 0) {
              u.attackTimer = u.attackCooldown;
              castle.hp = Math.max(0, castle.hp - u.damage);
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
        if (pendingMuster) { gold += 1; waveSpent -= 1; pendingMuster = null; }
        gold += coinsOnGround; waveEarned += coinsOnGround; coinsOnGround = 0;
        if (castle.hp < castle.maxHp) castle.hp = Math.min(castle.maxHp, castle.hp + Math.round(castle.maxHp * WAVE_REGEN_PCT));
        const ref = units.filter((u) => u.team === 'player').length * mods.refundRate;
        gold += ref; waveEarned += ref;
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
      if (nextAge && Math.floor(gold) >= nextAge.cost + (profile.ageReserve ?? 4) && profile.buyAges) {
        gold -= nextAge.cost; castleAge = nextAge.age;
        castle.maxHp = Math.round(castle.maxHp * nextAge.castleHpMult); castle.hp = castle.maxHp;
        mods.globalHpMult *= nextAge.unitHpMult; mods.ageDmgMult *= nextAge.unitDmgMult;
        mods.speedMult *= nextAge.unitSpeedMult; mods.attackCooldownMult *= 1 - nextAge.unitAtkSpdBonus;
        mods.buildTimeMult *= nextAge.unitBuildTimeMult;
        if (castleAge === 2) age2Wave = wave;
        if (castleAge === 3) age3Wave = wave;
      }
      let choices = [...PERK_POOL].sort(() => Math.random() - 0.5).slice(0, 3);
      if (profile.perkMode !== 'random') {
        const prio = castle.hp / castle.maxHp < 0.45
          ? ['castle_repair', 'swift_muster', 'volley_drills', 'forged_armor', 'tax_collectors']
          : profile.perkMode === 'econ' && wave <= 5
            ? ['tax_collectors', 'quartermaster', 'swift_muster', 'volley_drills', 'forged_armor', 'counter_mastery']
            : ['swift_muster', 'volley_drills', 'forged_armor', 'counter_mastery', 'melee_power', 'cavalry_power'];
        const topTier = new Set(prio.slice(0, 3));
        if (profile.useRerolls && !choices.some((c) => topTier.has(c.id))) {
          const nextA = AGES[castleAge];
          if (!nextA ? gold >= 8 : gold >= nextA.cost + 10) {
            gold -= PERK_REROLL_COST;
            choices = [...PERK_POOL].sort(() => Math.random() - 0.5).slice(0, 3);
          }
        }
        choices.sort((a, b) => ((prio.indexOf(a.id) === -1 ? 99 : prio.indexOf(a.id)) - (prio.indexOf(b.id) === -1 ? 99 : prio.indexOf(b.id))));
      }
      choices[0].apply(mods, castle);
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
  { name: '6. Econ Age-Rush (100%, Pro)',    counterAccuracy: 1.0,  overbuildRatio: 0.36, coinPickupRate: 1.0,  reactionDelay: 0.12, buyAges: true,  perkMode: 'econ',   ageReserve: 3, reuseTroops: true,  tankChip: true,  useRerolls: true  },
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

// ============================================================================
// CLI ENTRYPOINT
// ============================================================================
const args = process.argv.slice(2);
const runsArg = args.find((a) => a.startsWith('--runs='));
const runs = runsArg ? Math.max(10, parseInt(runsArg.split('=')[1], 10) || 60) : 60;
const wantAll = args.includes('--all');
const wantDuels = wantAll || args.includes('--duels');
const wantDiag = wantAll || args.includes('--diag');
const wantMatrix = wantAll || (!wantDuels && !wantDiag) || args.includes('--matrix');

if (wantMatrix) runMatrix(runs);
if (wantDuels) runDuels();
if (wantDiag) runDiag(runs);
