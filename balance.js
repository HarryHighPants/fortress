// Fortress — Shared Balance & Game Settings
// Single source of truth used by both game.js (browser) and sim/balance-sim.mjs (Node).
// Keep pure JS with zero browser/Node-only APIs so it loads everywhere without a build step.
(function (root) {
  'use strict';

  function createDefaultBalance() {
    return {
      units: {
        melee: {
          cost: 1,
          buildTime: 1.1,
          hp: 140,
          speed: 32,
          damage: 18,
          range: 24,
          attackCooldown: 0.95,
          radius: 9,
          bounty: 0.5,
          beats: 'cavalry',
          losesTo: 'ranged',
        },
        ranged: {
          cost: 1,
          buildTime: 1.1,
          hp: 82,
          speed: 28,
          damage: 15,
          range: 145,
          attackCooldown: 1.08,
          radius: 8,
          bounty: 0.5,
          beats: 'melee',
          losesTo: 'cavalry',
        },
        cavalry: {
          cost: 1,
          buildTime: 1.1,
          hp: 112,
          speed: 58,
          damage: 19,
          range: 24,
          attackCooldown: 0.92,
          radius: 14.5,
          bounty: 0.5,
          beats: 'ranged',
          losesTo: 'melee',
        },
      },
      combat: {
        baseCounterMult: 3.0,
        disadvantageMult: 0.52,
        arrowSpeed: 245,
        homingArrows: true,
        archerCastleRange: 95,
        meleeCastleRange: 8,
        bossHpMult: 3.5,
        bossDmgMult: 1.8,
        bossSpeedMult: 0.88,
        bossBountyMult: 3,
      },
      economy: {
        startingGold: 8,
        perkRerollCost: 3,
        waveRegenPct: 0.1,
        castleMaxHp: 600,
        castleRadius: 72,
        earlyWarningLead: 6.5,
        maxWaves: 10,
        maxConcurrentMusters: 1,
      },
      waves: {
        countScalePower: 1.65,
        countScaleMult: 1.35,
        finalWaveMult: 1.2,
        staggerBase: 4.4,
        staggerDecay: 0.35,
        staggerMin: 0.95,
      },
      ages: [
        {
          age: 1,
          roman: 'I',
          name: 'Stick Palisade',
          cost: 0,
          castleHpMult: 1,
          unitHpMult: 1,
          unitDmgMult: 1,
          unitSpeedMult: 1,
          unitAtkSpdBonus: 0,
          unitBuildTimeMult: 1,
        },
        {
          age: 2,
          roman: 'II',
          name: 'Timber Fort',
          cost: 10,
          castleHpMult: 1.4,
          unitHpMult: 1.2,
          unitDmgMult: 1.2,
          unitSpeedMult: 1.1,
          unitAtkSpdBonus: 0.1,
          unitBuildTimeMult: 0.65,
        },
        {
          age: 3,
          roman: 'III',
          name: 'Stone Fortress',
          cost: 60,
          castleHpMult: 1.5,
          unitHpMult: 1.25,
          unitDmgMult: 1.25,
          unitSpeedMult: 1.12,
          unitAtkSpdBonus: 0.12,
          unitBuildTimeMult: 0.55,
        },
      ],
      perks: {
        melee_power:     { dmgMult: 1.35, hpMult: 1.25 },
        archer_power:    { dmgMult: 1.35, hpMult: 1.2, rangeMult: 1.2 },
        cavalry_power:   { dmgMult: 1.35, hpMult: 1.25 },
        counter_mastery: { counterBonus: 0.6 },
        forged_armor:    { globalHpMult: 1.2 },
        swift_muster:    { buildTimeMult: 0.8 },
        war_drums:       { speedMult: 1.2, attackCooldownMult: 0.9 },
        volley_drills:   { attackCooldownMult: 0.84 },
        castle_repair:   { castleHpMult: 1.2, healPct: 0.3, towerDamage: 18, towerRange: 210, towerCooldown: 1.15, towerCooldownMult: 0.72 },
        tax_collectors:  { bountyMult: 1.12 },
        quartermaster:   { refundBonus: 0.2 },
      },
    };
  }

  const balance = createDefaultBalance();
  const api = {
    BALANCE: balance,
    createDefaultBalance,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.FORTRESS_BALANCE = balance;
    root.createDefaultFortressBalance = createDefaultBalance;
  }
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this);
