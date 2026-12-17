(() => {
  'use strict';

  // =========================================================================
  // CONFIGURATION & CONSTANTS (loaded from shared balance.js)
  // =========================================================================
  const BALANCE =
    (typeof window !== 'undefined' && window.FORTRESS_BALANCE) ||
    {
      units: {
        melee: { cost: 1, buildTime: 1.1, hp: 140, speed: 32, damage: 18, range: 24, attackCooldown: 0.95, radius: 9, bounty: 0.5, beats: 'cavalry', losesTo: 'ranged' },
        ranged: { cost: 1, buildTime: 1.1, hp: 82, speed: 28, damage: 15, range: 145, attackCooldown: 1.08, radius: 8, bounty: 0.5, beats: 'melee', losesTo: 'cavalry' },
        cavalry: { cost: 1, buildTime: 1.1, hp: 112, speed: 58, damage: 19, range: 24, attackCooldown: 0.92, radius: 14.5, bounty: 0.5, beats: 'ranged', losesTo: 'melee' },
      },
      combat: { baseCounterMult: 3.0, disadvantageMult: 0.52, arrowSpeed: 245, homingArrows: true, archerCastleRange: 95, meleeCastleRange: 8, bossHpMult: 3.5, bossDmgMult: 1.8, bossSpeedMult: 0.88, bossBountyMult: 3 },
      economy: { startingGold: 8, perkRerollCost: 3, waveRegenPct: 0.1, castleMaxHp: 600, castleRadius: 72, earlyWarningLead: 6.5, maxWaves: 10, maxConcurrentMusters: 1 },
      waves: { countScalePower: 1.65, countScaleMult: 1.55, finalWaveMult: 1.2, staggerBase: 4.4, staggerDecay: 0.35, staggerMin: 0.95 },
      ages: [
        { age: 1, roman: 'I', name: 'Stick Palisade', cost: 0, castleHpMult: 1, unitHpMult: 1, unitDmgMult: 1, unitSpeedMult: 1, unitAtkSpdBonus: 0, unitBuildTimeMult: 1 },
        { age: 2, roman: 'II', name: 'Timber Fort', cost: 10, castleHpMult: 1.4, unitHpMult: 1.2, unitDmgMult: 1.2, unitSpeedMult: 1.1, unitAtkSpdBonus: 0.1, unitBuildTimeMult: 0.65 },
        { age: 3, roman: 'III', name: 'Stone Fortress', cost: 60, castleHpMult: 1.5, unitHpMult: 1.25, unitDmgMult: 1.25, unitSpeedMult: 1.12, unitAtkSpdBonus: 0.12, unitBuildTimeMult: 0.55 },
      ],
    };

  const UNIT_TYPES = {
    melee: {
      id: 'melee',
      name: 'Pikemen',
      icon: '🛡️',
      ...BALANCE.units.melee,
      critCallout: 'HALTED!',
      counteredByKey: '2',
      counteredByName: 'Archers',
      counteredByVerb: 'snipe them',
      counterAction: 'Snipe the Pikemen with Archers',
      counteredByIcon: '🏹',
      playerColor: '#2563eb',
      playerAccent: '#93c5fd',
      enemyColor: '#dc2626',
      enemyAccent: '#fca5a5',
    },
    ranged: {
      id: 'ranged',
      name: 'Archers',
      icon: '🏹',
      ...BALANCE.units.ranged,
      critCallout: 'SNIPED!',
      counteredByKey: '3',
      counteredByName: 'Cavalry',
      counteredByVerb: 'rush them',
      counterAction: 'Rush the Archers with Horses',
      counteredByIcon: '🐎',
      playerColor: '#2563eb',
      playerAccent: '#93c5fd',
      enemyColor: '#dc2626',
      enemyAccent: '#fca5a5',
    },
    cavalry: {
      id: 'cavalry',
      name: 'Cavalry',
      icon: '🐎',
      ...BALANCE.units.cavalry,
      critCallout: 'TRAMPLED!',
      counteredByKey: '1',
      counteredByName: 'Pikemen',
      counteredByVerb: 'halt them',
      counterAction: 'Halt the Cavalry with Pikemen',
      counteredByIcon: '🛡️',
      playerColor: '#2563eb',
      playerAccent: '#93c5fd',
      enemyColor: '#dc2626',
      enemyAccent: '#fca5a5',
    },
  };

  const UNIT_KEYS = ['melee', 'ranged', 'cavalry'];
  let BASE_COUNTER_MULT = BALANCE.combat.baseCounterMult;
  let DISADVANTAGE_MULT = BALANCE.combat.disadvantageMult;
  let EARLY_WARNING_LEAD = BALANCE.economy.earlyWarningLead;
  let MAX_WAVES = BALANCE.economy.maxWaves;
  let STARTING_GOLD = BALANCE.economy.startingGold;
  let PERK_REROLL_COST = BALANCE.economy.perkRerollCost;
  const CASTLE_RADIUS = BALANCE.economy.castleRadius;
  let CASTLE_MAX_HP = BALANCE.economy.castleMaxHp;
  let WAVE_REGEN_PCT = BALANCE.economy.waveRegenPct;
  let MAX_CONCURRENT_MUSTERS = BALANCE.economy.maxConcurrentMusters;

  const AGES = BALANCE.ages;

  function syncBalanceFromConfig() {
    for (const k of UNIT_KEYS) {
      Object.assign(UNIT_TYPES[k], BALANCE.units[k]);
    }
    BASE_COUNTER_MULT = BALANCE.combat.baseCounterMult;
    DISADVANTAGE_MULT = BALANCE.combat.disadvantageMult;
    EARLY_WARNING_LEAD = BALANCE.economy.earlyWarningLead;
    MAX_WAVES = BALANCE.economy.maxWaves;
    STARTING_GOLD = BALANCE.economy.startingGold;
    PERK_REROLL_COST = BALANCE.economy.perkRerollCost;
    CASTLE_MAX_HP = BALANCE.economy.castleMaxHp;
    WAVE_REGEN_PCT = BALANCE.economy.waveRegenPct;
    MAX_CONCURRENT_MUSTERS = Math.max(1, Math.round(BALANCE.economy.maxConcurrentMusters || 1));
  }

  // Diegetic unit selector slots living left-to-right (1, 2, 3) in upper keep
  const KEEP_SLOTS = [
    { type: 'melee', key: '1', ox: -33, oy: -15, r: 14.5 },
    { type: 'ranged', key: '2', ox: 0, oy: -15, r: 14.5 },
    { type: 'cavalry', key: '3', ox: 33, oy: -15, r: 14.5 },
  ];

  // Precomputed top-down round gold coins spiraled outward from center (expands as gold grows)
  const TOPDOWN_COINS = (() => {
    const coins = [];
    const total = 46;
    const goldenAngle = 2.39996323;
    for (let i = 0; i < total; i++) {
      // Spiral outward in a slightly flattened oval to fit neatly beneath 1-2-3
      const dist = i === 0 ? 0 : Math.sqrt(i / total) * 31;
      const angle = i * goldenAngle;
      coins.push({
        x: Math.cos(angle) * dist * 1.12,
        y: 27 + Math.sin(angle) * dist * 0.56,
        r: 4.6 + (i % 3) * 0.35,
        shade: i % 3,
      });
    }
    return coins;
  })();

  // Compass angle around the castle for each perk's build site & landscape structure
  // (castle_repair, tax_collectors, and counter_mastery build directly on/inside the keep!)
  const PERK_ANGLES = {
    archer_power: -0.45,
    cavalry_power: 0.45,
    war_drums: 1.35,
    quartermaster: 2.25,
    volley_drills: Math.PI,
    forged_armor: -2.25,
    swift_muster: 1.8,
    melee_power: -1.35,
    castle_repair: -0.9,
    tax_collectors: 1.8,
    counter_mastery: -1.8,
  };

  function getPerkLandingPoint(perkId) {
    if (perkId === 'tax_collectors') {
      return { x: centerX, y: centerY + 27 };
    }
    if (perkId === 'counter_mastery') {
      return { x: centerX, y: centerY - 42 };
    }
    if (perkId === 'castle_repair') {
      const a = PERK_ANGLES.castle_repair;
      const r = CASTLE_RADIUS + Math.min(3, (activePerks.castle_repair || 0) + 1) * 13;
      return { x: centerX + Math.cos(a) * r, y: centerY + Math.sin(a) * r };
    }
    const a = PERK_ANGLES[perkId] ?? 0;
    const dist = getCastlePropRadius() + 42;
    return { x: centerX + Math.cos(a) * dist, y: centerY + Math.sin(a) * dist };
  }

  const P = BALANCE.perks || {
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
  };
  const pct = (mult) => Math.round((mult - 1) * 100);
  const redPct = (mult) => Math.round((1 - mult) * 100);

  const PERK_POOL = [
    {
      id: 'melee_power',
      icon: '🛡️',
      name: 'Sharpened Spears',
      desc: `Pikemen gain +${pct(P.melee_power.dmgMult)}% damage and +${pct(P.melee_power.hpMult)}% max HP.`,
      apply: (m) => {
        m.meleeDmg *= P.melee_power.dmgMult;
        m.meleeHpMult *= P.melee_power.hpMult;
      },
    },
    {
      id: 'archer_power',
      icon: '🎯',
      name: 'Bodkin Arrows',
      desc: `Archers gain +${pct(P.archer_power.dmgMult)}% damage, +${pct(P.archer_power.hpMult)}% max HP, and +${pct(P.archer_power.rangeMult)}% range.`,
      apply: (m) => {
        m.rangedDmg *= P.archer_power.dmgMult;
        m.rangedHpMult *= P.archer_power.hpMult;
        m.rangedRangeMult *= P.archer_power.rangeMult;
      },
    },
    {
      id: 'cavalry_power',
      icon: '🌾',
      name: 'Heavy Barding',
      desc: `Cavalry gain +${pct(P.cavalry_power.dmgMult)}% damage and +${pct(P.cavalry_power.hpMult)}% max HP.`,
      apply: (m) => {
        m.cavalryDmg *= P.cavalry_power.dmgMult;
        m.cavalryHpMult *= P.cavalry_power.hpMult;
      },
    },
    {
      id: 'counter_mastery',
      icon: '🗺️',
      name: 'Master Tactician',
      desc: `Counter hits deal +${Math.round((P.counter_mastery.counterBonus / BALANCE.combat.baseCounterMult) * 100)}% more damage.`,
      apply: (m) => {
        m.counterBonus += P.counter_mastery.counterBonus;
      },
    },
    {
      id: 'forged_armor',
      icon: '⚒️',
      name: 'Forged Armor',
      desc: `All friendly troops gain +${pct(P.forged_armor.globalHpMult)}% max HP.`,
      apply: (m) => {
        m.globalHpMult *= P.forged_armor.globalHpMult;
      },
    },
    {
      id: 'swift_muster',
      icon: '⏳',
      name: 'Swift Muster',
      desc: `All troops muster ${redPct(P.swift_muster.buildTimeMult)}% faster at the keep.`,
      apply: (m) => {
        m.buildTimeMult *= P.swift_muster.buildTimeMult;
      },
    },
    {
      id: 'war_drums',
      icon: '🥁',
      name: 'War Drums',
      desc: `All friendly troops march +${pct(P.war_drums.speedMult)}% faster and attack +${redPct(P.war_drums.attackCooldownMult)}% faster.`,
      apply: (m) => {
        m.speedMult *= P.war_drums.speedMult;
        m.attackCooldownMult *= P.war_drums.attackCooldownMult;
      },
    },
    {
      id: 'volley_drills',
      icon: '⚔️',
      name: 'Relentless Drills',
      desc: `All friendly troops attack +${redPct(P.volley_drills.attackCooldownMult)}% faster.`,
      apply: (m) => {
        m.attackCooldownMult *= P.volley_drills.attackCooldownMult;
      },
    },
    {
      id: 'castle_repair',
      icon: '🧱',
      name: 'Battlement Archers',
      desc: `Restore +${Math.round((P.castle_repair.healPct || 0.3) * 100)}% Castle HP, +${pct(P.castle_repair.castleHpMult)}% max HP, reinforce walls, and watchtowers fire arrows at nearby foes.`,
      apply: (m) => {
        const prevMax = castle.maxHp;
        castle.maxHp = Math.round(castle.maxHp * P.castle_repair.castleHpMult);
        const healAmt = (castle.maxHp - prevMax) + Math.round(castle.maxHp * (P.castle_repair.healPct || 0.3));
        castle.hp = Math.min(castle.maxHp, castle.hp + healAmt);
        m.towerStacks = (m.towerStacks || 0) + 1;
      },
    },
    {
      id: 'tax_collectors',
      icon: '💰',
      name: 'Royal Treasury',
      desc: `Enemies drop +${pct(P.tax_collectors.bountyMult)}% more gold coins.`,
      apply: (m) => {
        m.bountyMult *= P.tax_collectors.bountyMult;
      },
    },
    {
      id: 'quartermaster',
      icon: '📦',
      name: 'Quartermaster',
      desc: `Returning surviving troops refund +${Math.round(P.quartermaster.refundBonus * 100)}% more of their cost.`,
      apply: (m) => {
        m.refundRate = Math.min(1.0, m.refundRate + P.quartermaster.refundBonus);
      },
    },
  ];

  const ERA_CONFIG = {
    1: { roman: 'I', name: 'First Siege', file: 'audio/era1_basic_piano.mp3' },
    2: { roman: 'II', name: 'Rising Storm', file: 'audio/era2_piano_and_strings.mp3' },
    3: { roman: 'III', name: 'Final Stand', file: 'audio/era3_pure_epic.mp3' },
  };

  function getEraForWave(waveNum) {
    if (waveNum <= 3) return 1;
    if (waveNum <= 7) return 2;
    return 3;
  }

  // =========================================================================
  // MUSIC & WAVE-END AUDIO CONTROLLER
  // =========================================================================
  const MUSIC_MAX_GAIN = 0.14;
  const savedMusicVol = (() => {
    try {
      const raw = localStorage.getItem('fortress_music_vol');
      if (raw !== null) {
        const v = Number(raw);
        if (Number.isFinite(v)) return Math.max(0, Math.min(1, v));
      }
    } catch {}
    return 0.25;
  })();
  const savedSfxVol = (() => {
    try {
      const raw = localStorage.getItem('fortress_sfx_vol');
      if (raw !== null) {
        const v = Number(raw);
        if (Number.isFinite(v)) return Math.max(0, Math.min(1, v));
      }
    } catch {}
    return 1.0;
  })();

  class MusicController {
    constructor() {
      this.tracks = {};
      this.currentEra = null;
      this.musicVolume = savedMusicVol;
      this.sfxVolume = savedSfxVol;
      this.muted = false;
      this.duckFactor = 1.0;
      this.menuDuck = 1.0;
      this.pauseDuck = 1.0;
      this.fadeRaf = null;

      Object.entries(ERA_CONFIG).forEach(([era, cfg]) => {
        const audio = new Audio(cfg.file);
        audio.loop = true;
        audio.preload = 'auto';
        audio.volume = 0;
        this.tracks[era] = audio;
      });

      this.waveEndAudio = new Audio('audio/wave_complete.m4a');
      this.waveEndAudio.preload = 'auto';
      this.waveEndAudio.volume = Math.max(0, Math.min(1, this.sfxVolume * 0.42));
      this.waveEndAudio.addEventListener('ended', () => {
        this.duckFactor = 1.0;
        this.applyVolume();
      });
    }

    getEffectiveVolume() {
      const curved = Math.pow(this.musicVolume, 1.5);
      return Math.max(
        0,
        Math.min(1, curved * MUSIC_MAX_GAIN * this.duckFactor * this.menuDuck * this.pauseDuck)
      );
    }

    setMusicVolume(vol) {
      this.musicVolume = Math.max(0, Math.min(1, vol));
      try {
        localStorage.setItem('fortress_music_vol', String(this.musicVolume));
      } catch {}
      this.applyVolume();
    }

    setSfxVolume(vol) {
      this.sfxVolume = Math.max(0, Math.min(1, vol));
      this.waveEndAudio.volume = Math.max(0, Math.min(1, this.sfxVolume * 0.42));
    }

    setMuted(muted) {
      this.muted = muted;
      Object.values(this.tracks).forEach((t) => {
        t.muted = muted;
      });
      this.waveEndAudio.muted = muted;
    }

    applyVolume() {
      if (!this.currentEra) return;
      const active = this.tracks[this.currentEra];
      if (active) {
        active.volume = this.getEffectiveVolume();
      }
    }

    playMenu() {
      this.menuDuck = 0.78;
      this.pauseDuck = 1.0;
      const track = this.tracks[1];
      if (!track) return;
      this.currentEra = 1;
      track.muted = this.muted;
      track.volume = this.getEffectiveVolume();
      if (track.paused) {
        track.play().catch(() => {});
      }
    }

    setEra(era, resetTime = false) {
      this.menuDuck = 1.0;
      this.pauseDuck = 1.0;
      if (this.currentEra === era && !resetTime) {
        const active = this.tracks[era];
        if (active) {
          active.volume = this.getEffectiveVolume();
          if (active.paused) {
            active.play().catch(() => {});
          }
        }
        return;
      }

      const prevEra = this.currentEra;
      const prevTrack = prevEra ? this.tracks[prevEra] : null;
      const nextTrack = this.tracks[era];
      if (!nextTrack) return;

      this.currentEra = era;

      // Sync playback position so Era 1 -> 2 -> 3 seamlessly layer up in intensity
      if (!resetTime && prevTrack && !prevTrack.paused && prevTrack.currentTime > 0) {
        const dur = nextTrack.duration;
        if (Number.isFinite(dur) && dur > 0) {
          nextTrack.currentTime = prevTrack.currentTime % dur;
        } else {
          nextTrack.currentTime = prevTrack.currentTime;
        }
      } else if (resetTime) {
        nextTrack.currentTime = 0;
      }

      nextTrack.muted = this.muted;
      nextTrack.volume = prevTrack && prevTrack !== nextTrack && !resetTime ? 0 : this.getEffectiveVolume();
      nextTrack.play().catch(() => {});

      // Crossfade if switching between eras mid-game
      if (prevTrack && prevTrack !== nextTrack) {
        if (this.fadeRaf) cancelAnimationFrame(this.fadeRaf);
        const start = performance.now();
        const duration = 1800;
        const startPrevVol = prevTrack.volume;

        const step = (now) => {
          const t = Math.min(1, (now - start) / duration);
          const goalVol = this.getEffectiveVolume();
          prevTrack.volume = Math.max(0, startPrevVol * (1 - t));
          nextTrack.volume = Math.min(1, goalVol * t);
          if (t < 1) {
            this.fadeRaf = requestAnimationFrame(step);
          } else {
            prevTrack.pause();
            prevTrack.volume = 0;
            this.fadeRaf = null;
          }
        };
        this.fadeRaf = requestAnimationFrame(step);
      }
    }

    playWaveEnd() {
      if (this.muted || this.sfxVolume <= 0) return;
      this.duckFactor = 0.45;
      this.applyVolume();
      this.waveEndAudio.volume = Math.max(0, Math.min(1, this.sfxVolume * 0.42));
      this.waveEndAudio.currentTime = 0;
      this.waveEndAudio.play().catch(() => {
        this.duckFactor = 1.0;
        this.applyVolume();
      });
    }

    setPauseDuck(paused) {
      this.pauseDuck = paused ? 0.55 : 1.0;
      this.applyVolume();
    }

    pause() {
      if (this.currentEra && this.tracks[this.currentEra]) {
        this.tracks[this.currentEra].pause();
      }
    }

    resume() {
      this.pauseDuck = 1.0;
      if (this.currentEra && this.tracks[this.currentEra]) {
        this.applyVolume();
        this.tracks[this.currentEra].play().catch(() => {});
      }
    }

    stopAll() {
      if (this.fadeRaf) {
        cancelAnimationFrame(this.fadeRaf);
        this.fadeRaf = null;
      }
      Object.values(this.tracks).forEach((t) => {
        t.pause();
        t.currentTime = 0;
        t.volume = 0;
      });
      this.currentEra = null;
      this.duckFactor = 1.0;
      this.menuDuck = 1.0;
      this.pauseDuck = 1.0;
    }
  }

  const music = new MusicController();

  // =========================================================================
  // AUDIO ENGINE (Synthesized Web Audio SFX)
  // =========================================================================
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.volume = savedSfxVol;
      this.muted = false;
      this.lastClash = 0;
      this.lastArrow = 0;
      this.lastAlert = 0;
    }

    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
          this.masterGain = this.ctx.createGain();
          this.masterGain.gain.value = this.volume * 2.2;
          this.masterGain.connect(this.ctx.destination);
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
    }

    setVolume(vol) {
      this.volume = Math.max(0, Math.min(1, vol));
      try {
        localStorage.setItem('fortress_sfx_vol', String(this.volume));
      } catch {}
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setValueAtTime(this.volume * 2.2, this.ctx.currentTime);
      }
    }

    get out() {
      return this.masterGain || (this.ctx ? this.ctx.destination : null);
    }

    playQueueOrder() {
      if (this.muted || this.volume <= 0 || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(480, now + 0.08);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(gain).connect(this.out);
      osc.start(now);
      osc.stop(now + 0.11);
    }

    playSelect() {
      if (this.muted || this.volume <= 0 || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(680, now + 0.05);
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(gain).connect(this.out);
      osc.start(now);
      osc.stop(now + 0.065);
    }

    playUnitTrained() {
      if (this.muted || this.volume <= 0 || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.07);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain).connect(this.out);
      osc.start(now);
      osc.stop(now + 0.09);
    }

    playScoutAlert() {
      if (this.muted || this.volume <= 0 || !this.ctx) return;
      const now = this.ctx.currentTime;
      if (now - this.lastAlert < 0.35) return;
      this.lastAlert = now;
      [440, 554.37].forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.09);
        gain.gain.setValueAtTime(0.05, now + i * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.16);
        osc.connect(gain).connect(this.out);
        osc.start(now + i * 0.09);
        osc.stop(now + i * 0.09 + 0.17);
      });
    }

    playArrow() {
      if (this.muted || this.volume <= 0 || !this.ctx) return;
      const now = this.ctx.currentTime;
      if (now - this.lastArrow < 0.07) return;
      this.lastArrow = now;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(740 + Math.random() * 140, now);
      osc.frequency.exponentialRampToValueAtTime(270, now + 0.07);
      gain.gain.setValueAtTime(0.032, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain).connect(this.out);
      osc.start(now);
      osc.stop(now + 0.085);
    }

    playHit(isCrit) {
      if (this.muted || this.volume <= 0 || !this.ctx) return;
      const now = this.ctx.currentTime;
      if (now - this.lastClash < 0.055) return;
      this.lastClash = now;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = isCrit ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(isCrit ? 520 : 210, now);
      osc.frequency.exponentialRampToValueAtTime(isCrit ? 220 : 90, now + 0.07);
      gain.gain.setValueAtTime(isCrit ? 0.06 : 0.022, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain).connect(this.out);
      osc.start(now);
      osc.stop(now + 0.085);
    }

    playCastleHit() {
      if (this.muted || this.volume <= 0 || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(115, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.18);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.connect(gain).connect(this.out);
      osc.start(now);
      osc.stop(now + 0.21);
    }

    playWaveHorn() {
      if (this.muted || this.volume <= 0 || !this.ctx) return;
      const now = this.ctx.currentTime;
      [196, 293.66].forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now + i * 0.05);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.06, now + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
        osc.connect(gain).connect(this.out);
        osc.start(now);
        osc.stop(now + 0.62);
      });
    }

    playError() {
      if (this.muted || this.volume <= 0 || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.linearRampToValueAtTime(120, now + 0.1);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain).connect(this.out);
      osc.start(now);
      osc.stop(now + 0.13);
    }

    playOutOfGold() {
      if (this.muted || this.volume <= 0 || !this.ctx) return;
      const now = this.ctx.currentTime;
      [0, 0.09].forEach((offset, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(i === 0 ? 150 : 115, now + offset);
        osc.frequency.linearRampToValueAtTime(i === 0 ? 120 : 90, now + offset + 0.075);
        gain.gain.setValueAtTime(0.075, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.085);
        osc.connect(gain).connect(this.out);
        osc.start(now + offset);
        osc.stop(now + offset + 0.09);
      });
    }

    playCoinPickup() {
      if (this.muted || this.volume <= 0 || !this.ctx) return;
      const now = this.ctx.currentTime;
      [987.77, 1318.51].forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.045);
        gain.gain.setValueAtTime(0.065, now + i * 0.045);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.045 + 0.11);
        osc.connect(gain).connect(this.out);
        osc.start(now + i * 0.045);
        osc.stop(now + i * 0.045 + 0.12);
      });
    }

    playBuildLand() {
      if (this.muted || this.volume <= 0 || !this.ctx) return;
      const now = this.ctx.currentTime;
      // Warm wooden hammer thud + bright completion chime
      const thud = this.ctx.createOscillator();
      const thudGain = this.ctx.createGain();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(170, now);
      thud.frequency.exponentialRampToValueAtTime(68, now + 0.12);
      thudGain.gain.setValueAtTime(0.14, now);
      thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      thud.connect(thudGain).connect(this.out);
      thud.start(now);
      thud.stop(now + 0.15);

      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + 0.04 + i * 0.055);
        gain.gain.setValueAtTime(0.065, now + 0.04 + i * 0.055);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04 + i * 0.055 + 0.18);
        osc.connect(gain).connect(this.out);
        osc.start(now + 0.04 + i * 0.055);
        osc.stop(now + 0.04 + i * 0.055 + 0.19);
      });
    }
  }

  const sfx = new SoundEngine();

  // =========================================================================
  // DOM ELEMENTS
  // =========================================================================
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  const btnSound = document.getElementById('btn-sound');
  const soundPopover = document.getElementById('sound-popover');
  const miniSliderMusic = document.getElementById('mini-slider-music');
  const miniValMusic = document.getElementById('mini-val-music');
  const miniSliderSfx = document.getElementById('mini-slider-sfx');
  const miniValSfx = document.getElementById('mini-val-sfx');
  const btnMuteToggle = document.getElementById('btn-mute-toggle');
  const btnPause = document.getElementById('btn-pause');
  const hudVitals = document.getElementById('hud-vitals');
  const hudHpFill = document.getElementById('hud-hp-fill');
  const hudHpVal = document.getElementById('hud-hp-val');
  const hudGoldPill = document.getElementById('hud-gold-pill');
  const hudGoldVal = document.getElementById('hud-gold-val');
  const perkHpFill = document.getElementById('perk-hp-fill');
  const perkHpVal = document.getElementById('perk-hp-val');
  const perkGoldVal = document.getElementById('perk-gold-val');
  const perkBarEl = document.getElementById('perk-bar');
  const demoCanvas = document.getElementById('demo-canvas');
  const demoCtx = demoCanvas ? demoCanvas.getContext('2d') : null;
  const demoPills = Array.from(document.querySelectorAll('#demo-pills .demo-row'));
  const overlay = document.getElementById('overlay');
  const startCard = document.getElementById('start-card');
  const gameoverCard = document.getElementById('gameover-card');
  const victoryCard = document.getElementById('victory-card');
  const perkCard = document.getElementById('perk-card');
  const perkWaveBadge = document.getElementById('perk-wave-badge');
  const perkSubtitle = document.getElementById('perk-subtitle');
  const perkTipEl = document.getElementById('perk-tip');
  const ageBadgeEl = document.getElementById('age-badge');
  const ageNameEl = document.getElementById('age-name');
  const ageCostPillEl = document.getElementById('age-cost-pill');
  const btnAgeUp = document.getElementById('btn-age-up');
  const perkChoicesEl = document.getElementById('perk-choices');
  const perkRerollBtn = document.getElementById('btn-perk-reroll');
  const pauseCard = document.getElementById('pause-card');
  const btnStart = document.getElementById('btn-start');
  const btnRestart = document.getElementById('btn-restart');
  const btnPlayAgain = document.getElementById('btn-play-again');
  const btnResume = document.getElementById('btn-resume');
  const btnRestartPause = document.getElementById('btn-restart-pause');
  const btnExitMenu = document.getElementById('btn-exit-menu');
  const sliderMusic = document.getElementById('slider-music');
  const valMusic = document.getElementById('val-music');
  const sliderSfx = document.getElementById('slider-sfx');
  const valSfx = document.getElementById('val-sfx');

  const finalWave = document.getElementById('final-wave');
  const finalKills = document.getElementById('final-kills');
  const finalDeployed = document.getElementById('final-deployed');
  const victoryHp = document.getElementById('victory-hp');
  const victoryKills = document.getElementById('victory-kills');
  const victoryDeployed = document.getElementById('victory-deployed');

  // =========================================================================
  // GAME STATE
  // =========================================================================
  let viewScale = 1;
  let width = window.innerWidth;
  let height = window.innerHeight;
  let centerX = width / 2;
  let centerY = height / 2;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  const MIN_WORLD_SPAN = 580;
  const MAX_WORLD_W = 1360;
  const MAX_WORLD_H = 880;
  let combatRingRadius = 270;
  // WAVE_REGEN_PCT is loaded from BALANCE.economy.waveRegenPct above
  let perkUnlockTimer = null;

  let state = 'start'; // 'start' | 'playing' | 'paused' | 'gameover'
  let time = 0;

  let castle = {
    hp: CASTLE_MAX_HP,
    maxHp: CASTLE_MAX_HP,
    hitFlash: 0,
    goldFlash: 0,
    noSpawnFlash: 0,
  };

  let gold = STARTING_GOLD;
  let castleAge = 1;
  let wave = 1;
  let kills = 0;
  let deployedTotal = 0;
  let selectedUnit = 'melee';

  function createDefaultMods() {
    return {
      meleeDmg: 1,
      meleeHpMult: 1,
      rangedDmg: 1,
      rangedHpMult: 1,
      rangedRangeMult: 1,
      cavalryDmg: 1,
      cavalryHpMult: 1,
      globalHpMult: 1,
      ageDmgMult: 1,
      counterBonus: 0,
      speedMult: 1,
      attackCooldownMult: 1,
      buildTimeMult: 1,
      bountyMult: 1,
      refundRate: 0,
      towerStacks: 0,
    };
  }
  let castleTowerTimer = 0;

  let mods = createDefaultMods();
  let activePerks = {}; // { perkId: count }
  let perkChoices = [];

  let units = [];
  let projectiles = [];
  let particles = [];
  let coins = []; // { x, y, vx, vy, value, age, collecting, awarded }
  let enemyBountyBank = 0;
  let floatingTexts = [];
  let deployPulses = [];
  let pendingMusters = []; // { type, angle, spreadA, x, y, timer, maxTimer, cost }
  let pendingSpawns = []; // { angle, type, count, timer, maxTimer, isBoss, alerted }
  let scenery = [];

  let waveState = 'spawning'; // 'spawning' | 'clearing' | 'returning' | 'preparing'
  let pendingNextWaveTimer = 0;
  let returnTimer = 0;
  let waveRefundTotal = 0;
  let waveSurvivorsReturned = 0;
  let screenShake = 0;
  let waveBanner = null; // { title, subtitle, life, maxLife }
  let perkBuildAnims = []; // { perk, startX, startY, targetX, targetY, angle, t, duration }
  let perkPopTimers = {}; // { perkId: remainingPopSeconds }
  let tutorialPause = null; // { spawn, requiredType, delayTimer, active }
  let coinTutorial = null; // { coin }
  let hasShownCoinTutorial = false;
  let seenEnemyTypes = new Set();
  let lastCastleDmgTextTime = -1;

  const mouse = {
    x: centerX + 140,
    y: centerY,
    inside: false,
  };

  // =========================================================================
  // HELPERS
  // =========================================================================
  function getCompassLabel(angle) {
    const dirs = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
    const norm = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const idx = Math.round(norm / (Math.PI / 4)) % 8;
    return dirs[idx];
  }

  // =========================================================================
  // CANVAS RESIZE & SCENERY
  // =========================================================================
  function buildScenery() {
    scenery = [];
    const maxR = Math.hypot(width, height) * 0.55;
    const minR = Math.min(width, height) * 0.28;
    for (let i = 0; i < 42; i++) {
      const angle = (i / 42) * Math.PI * 2 + Math.sin(i * 12.9898) * 0.25;
      const r = minR + (Math.abs(Math.sin(i * 78.233)) * 0.85 + 0.15) * (maxR - minR);
      const mod = ((angle % (Math.PI / 4)) + Math.PI / 4) % (Math.PI / 4);
      if (mod < 0.1 || mod > Math.PI / 4 - 0.1) continue;
      scenery.push({
        x: centerX + Math.cos(angle) * r,
        y: centerY + Math.sin(angle) * r,
        kind: i % 4 === 0 ? 'rock' : 'tree',
        size: 10 + (i % 5) * 3,
        hueShift: (i % 7) - 3,
      });
    }
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(1, rect.width || window.innerWidth);
    const cssH = Math.max(1, rect.height || window.innerHeight);
    // Zoom out on small/mobile screens AND cap max logical size on 4K/ultrawide displays
    const scaleDown = Math.min(1, cssW / MIN_WORLD_SPAN, cssH / MIN_WORLD_SPAN);
    const scaleUp = Math.max(1, cssW / MAX_WORLD_W, cssH / MAX_WORLD_H);
    viewScale = scaleDown < 1 ? scaleDown : scaleUp;
    width = cssW / viewScale;
    height = cssH / viewScale;
    centerX = width / 2;
    centerY = height / 2;
    // Largest grass circle that fits comfortably inside the viewport without overflowing
    combatRingRadius = Math.max(CASTLE_RADIUS + 80, Math.min(width, height) / 2 - 22);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    ctx.setTransform(dpr * viewScale, 0, 0, dpr * viewScale, 0, 0);
    buildScenery();
  }

  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 120));
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', resize);
  }
  resize();

  // =========================================================================
  // WAVE GENERATION (Slower, more deliberate with Early Warnings)
  // =========================================================================
  function startWave(waveNum) {
    const prevEra = waveNum > 1 ? getEraForWave(waveNum - 1) : null;
    const era = getEraForWave(waveNum);
    const eraInfo = ERA_CONFIG[era];

    wave = waveNum;
    waveState = 'spawning';

    // Seamless continuation if menu music (Era 1) is already playing when Wave 1 begins
    const keepMenuTrack = waveNum === 1 && music.currentEra === 1 && music.tracks[1] && !music.tracks[1].paused;
    music.setEra(era, waveNum === 1 && !keepMenuTrack);
    waveBanner = {
      title: `WAVE ${wave} / ${MAX_WAVES}`,
      life: 2.6,
      maxLife: 2.6,
    };
    sfx.playWaveHorn();

    const squadCount = Math.min(2 + Math.floor(wave * 0.95), 12);
    const enemyCountScale =
      (1 + Math.pow(Math.max(0, wave - 3) / (MAX_WAVES - 3), BALANCE.waves.countScalePower) * BALANCE.waves.countScaleMult) *
      (wave === MAX_WAVES ? BALANCE.waves.finalWaveMult : 1);
    const bossCount = getBossCountForWave(wave);
    const baseAngle = Math.random() * Math.PI * 2;

    for (let i = 0; i < squadCount; i++) {
      const angle = baseAngle + (i / squadCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.42;
      let type;
      if (wave === 1) {
        // Wave 1: only Cavalry (teaches [1] Pikemen halt horses)
        type = 'cavalry';
      } else if (wave === 2) {
        // Wave 2: introduces Pikemen first, then mixes Cavalry & Pikemen (teaches [2] Archers snipe spears)
        type = i === 0 ? 'melee' : i % 2 === 0 ? 'melee' : 'cavalry';
      } else if (wave === 3) {
        // Wave 3: introduces Archers first, then mixes all 3 types (teaches [3] Cavalry rush bows)
        type = i === 0 ? 'ranged' : UNIT_KEYS[i % 3];
      } else {
        type = UNIT_KEYS[Math.floor(Math.random() * UNIT_KEYS.length)];
      }

      const baseSize = type === 'melee' ? 2.4 : 2.0;
      const count = wave === 1 ? 3 : Math.round((baseSize + wave * 0.62 + Math.random() * 1.1) * enemyCountScale);
      // Generous early warning lead time + tighter multi-flank tempo on later waves
      const stagger = Math.max(BALANCE.waves.staggerMin, BALANCE.waves.staggerBase - wave * BALANCE.waves.staggerDecay);
      const delay = EARLY_WARNING_LEAD + i * stagger;
      const isBoss = i >= squadCount - bossCount;

      pendingSpawns.push({
        angle,
        type,
        count,
        timer: delay,
        maxTimer: delay,
        isBoss,
        alerted: false,
      });
    }
  }

  function getBossCountForWave(waveNum) {
    if (waveNum === MAX_WAVES) return 8;
    if (waveNum === MAX_WAVES - 1) return 5;
    if (waveNum >= 7) return 3;
    if (waveNum >= 5) return 2;
    if (waveNum >= 4) return 1;
    return 0;
  }

  function getEdgePointForAngle(angle, padX = 30, padY = 30) {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const halfW = Math.max(40, width / 2 - padX);
    const halfH = Math.max(40, height / 2 - padY);
    const scaleX = dx !== 0 ? Math.abs(halfW / dx) : Infinity;
    const scaleY = dy !== 0 ? Math.abs(halfH / dy) : Infinity;
    const t = Math.min(scaleX, scaleY);
    return {
      x: centerX + dx * t,
      y: centerY + dy * t,
    };
  }

  function spawnEnemySquad(spawn) {
    const spec = UNIT_TYPES[spawn.type];
    const anchor = getEdgePointForAngle(spawn.angle, 32, 32);
    // Tangent vector along the edge so squad fans out neatly inside the screen
    const tx = -Math.sin(spawn.angle);
    const ty = Math.cos(spawn.angle);

    for (let i = 0; i < spawn.count; i++) {
      const offset = (i - (spawn.count - 1) / 2) * 16 + (Math.random() - 0.5) * 8;
      const inward = Math.random() * 18;
      const rawX = anchor.x + tx * offset - Math.cos(spawn.angle) * inward;
      const rawY = anchor.y + ty * offset - Math.sin(spawn.angle) * inward;
      const x = Math.max(20, Math.min(width - 20, rawX));
      const y = Math.max(20, Math.min(height - 20, rawY));

      units.push(
        createUnit({
          team: 'enemy',
          type: spawn.type,
          x,
          y,
          hp: spec.hp,
          damage: spec.damage,
          marchAngle: Math.atan2(centerY - y, centerX - x),
          isBoss: false,
        })
      );
    }

    if (spawn.isBoss) {
      const x = Math.max(24, Math.min(width - 24, anchor.x));
      const y = Math.max(24, Math.min(height - 24, anchor.y));
      units.push(
        createUnit({
          team: 'enemy',
          type: spawn.type,
          x,
          y,
          hp: spec.hp * BALANCE.combat.bossHpMult,
          damage: spec.damage * BALANCE.combat.bossDmgMult,
          marchAngle: Math.atan2(centerY - y, centerX - x),
          isBoss: true,
        })
      );
    }
  }

  function createUnit({ team, type, x, y, hp, damage, marchAngle, isBoss }) {
    const spec = UNIT_TYPES[type];
    let finalHp = hp ?? spec.hp;
    let finalDamage = damage ?? spec.damage;
    let finalSpeed = spec.speed * (isBoss ? BALANCE.combat.bossSpeedMult : 1);
    let finalRange = spec.range;
    let finalCooldown = spec.attackCooldown;

    if (team === 'player') {
      if (type === 'melee') {
        finalHp *= mods.meleeHpMult;
        finalDamage *= mods.meleeDmg;
      } else if (type === 'ranged') {
        finalHp *= mods.rangedHpMult;
        finalDamage *= mods.rangedDmg;
        finalRange *= mods.rangedRangeMult;
      } else if (type === 'cavalry') {
        finalHp *= mods.cavalryHpMult;
        finalDamage *= mods.cavalryDmg;
      }
      finalHp *= mods.globalHpMult;
      finalDamage *= mods.ageDmgMult;
      finalSpeed *= mods.speedMult;
      finalCooldown *= mods.attackCooldownMult;
    }

    return {
      id: Math.random().toString(36).slice(2),
      team,
      type,
      x,
      y,
      hp: finalHp,
      maxHp: finalHp,
      damage: finalDamage,
      speed: finalSpeed,
      range: finalRange,
      attackCooldown: finalCooldown,
      attackTimer: Math.random() * 0.25,
      radius: spec.radius * (isBoss ? 1.48 : 1),
      facing: marchAngle,
      marchAngle,
      age: 0,
      guardDist: CASTLE_RADIUS + 26 + (Math.random() - 0.5) * 12,
      targetId: null,
      retargetTimer: 0,
      inAttackStance: false,
      isGuarding: false,
      hitFlash: 0,
      isBoss: !!isBoss,
    };
  }

  // =========================================================================
  // PLAYER TROOP DEPLOYMENT (Instant, 1 Gold per Troop)
  // =========================================================================
  function triggerOutOfGoldFeedback(targetX, targetY) {
    sfx.playOutOfGold();
    castle.goldFlash = 1;
    screenShake = Math.max(screenShake, 2.5);
    addFloatingText(targetX, targetY - 12, 'NO GOLD!', '#f87171', 14.5);
    if (hudGoldPill) {
      hudGoldPill.classList.remove('gold-shake');
      // Force reflow so rapid clicks retrigger the shake animation
      void hudGoldPill.offsetWidth;
      hudGoldPill.classList.add('gold-shake');
      clearTimeout(hudGoldPill._shakeTimer);
      hudGoldPill._shakeTimer = setTimeout(() => {
        hudGoldPill.classList.remove('gold-shake');
      }, 360);
    }
  }

  function deployTroopAt(targetX, targetY) {
    if (state !== 'playing' || waveState === 'returning') return;
    sfx.init();

    // During Waves 1-3 new-enemy tutorial pause, guide the player to deploy the counter unit first
    if (tutorialPause && tutorialPause.active) {
      if (selectedUnit !== tutorialPause.requiredType) {
        const enemySpec = UNIT_TYPES[tutorialPause.spawn.type];
        sfx.playError();
        addFloatingText(
          targetX,
          targetY - 14,
          `[${enemySpec.counteredByKey}] ${enemySpec.counteredByName} ${enemySpec.counteredByVerb}!`,
          '#fde047',
          13
        );
        return;
      }
    }

    if (coinTutorial && !(tutorialPause && tutorialPause.active)) {
      sfx.playError();
      addFloatingText(targetX, targetY - 14, 'Collect the coin first!', '#fde047', 13);
      return;
    }

    const inTutorialPause = !!(tutorialPause && tutorialPause.active);

    // Allow 1 buffered next click while current troop(s) are mustering (still builds MAX_CONCURRENT_MUSTERS at a time)
    if (!inTutorialPause && pendingMusters.length >= MAX_CONCURRENT_MUSTERS + 1) {
      sfx.playError();
      addFloatingText(targetX, targetY - 12, 'Queue full...', '#94a3b8', 12);
      return;
    }

    const spec = UNIT_TYPES[selectedUnit];
    if (!inTutorialPause && gold < spec.cost) {
      triggerOutOfGoldFeedback(targetX, targetY);
      return;
    }

    const spent = Math.min(gold, spec.cost);
    gold -= spent;
    const angle = Math.atan2(targetY - centerY, targetX - centerX);
    const spawnRing = CASTLE_RADIUS + 18;
    const spreadA = angle + (Math.random() - 0.5) * 0.14;
    const x = centerX + Math.cos(spreadA) * spawnRing;
    const y = centerY + Math.sin(spreadA) * spawnRing;
    const buildTime = spec.buildTime * mods.buildTimeMult;

    // Immediate feedback: spend 1g, pop -1g, pulse the wall & start an independent muster timer
    pendingMusters.push({
      type: selectedUnit,
      angle,
      spreadA,
      x,
      y,
      timer: buildTime,
      maxTimer: buildTime,
      cost: spec.cost,
    });

    deployPulses.push({
      angle,
      radius: CASTLE_RADIUS + 4,
      life: 0.25,
      maxLife: 0.25,
      color: '#93c5fd',
    });

    addFloatingText(targetX, targetY - 12, `-${spec.cost}g`, '#fbbf24', 13.5);
    sfx.playQueueOrder();

    if (tutorialPause && tutorialPause.active) {
      const enemySpec = UNIT_TYPES[tutorialPause.spawn.type];
      tutorialPause = null;
      addFloatingText(
        centerX,
        centerY - CASTLE_RADIUS - 26,
        `${enemySpec.counteredByName} deploying!`,
        '#4ade80',
        14
      );
    }

    updateHUD();
  }

  function finishMuster(m) {
    const spec = UNIT_TYPES[m.type];
    units.push(
      createUnit({
        team: 'player',
        type: m.type,
        x: m.x,
        y: m.y,
        marchAngle: m.angle + (Math.random() - 0.5) * 0.07,
      })
    );
    deployedTotal++;

    deployPulses.push({
      angle: m.angle,
      radius: CASTLE_RADIUS + 6,
      life: 0.35,
      maxLife: 0.35,
      color: spec.playerColor,
    });

    sfx.playUnitTrained();
  }

  // =========================================================================
  // COMBAT & PROJECTILES (High-Impact RPS Bonuses)
  // =========================================================================
  function getDamageMultiplier(attackerType, defenderType, attackerTeam) {
    const spec = UNIT_TYPES[attackerType];
    if (!spec) return 1.0;
    if (spec.beats === defenderType) {
      return BASE_COUNTER_MULT + (attackerTeam === 'player' ? mods.counterBonus : 0);
    }
    if (spec.losesTo === defenderType) return DISADVANTAGE_MULT;
    return 1.0;
  }

  function applyDamage(attacker, target) {
    const mult = getDamageMultiplier(attacker.type, target.type, attacker.team);
    const dmg = attacker.damage * mult;
    target.hp -= dmg;
    target.hitFlash = 0.14;

    const isCrit = mult > 1.5;
    const isResisted = mult < 0.7;
    sfx.playHit(isCrit);

    const count = isCrit ? 9 : isResisted ? 2 : 4;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 35 + Math.random() * (isCrit ? 120 : 55);
      particles.push({
        x: target.x,
        y: target.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.28 + Math.random() * 0.2,
        maxLife: 0.48,
        size: isCrit ? 3.8 : 2.0,
        color: isCrit ? '#fde047' : isResisted ? '#94a3b8' : '#ffffff',
      });
    }

    if (isCrit && Math.random() < 0.5) {
      const callout = UNIT_TYPES[attacker.type].critCallout || 'COUNTER!';
      addFloatingText(target.x, target.y - 14, callout, '#fde047', 11.5);
    }

    if (target.hp <= 0) {
      handleUnitDeath(target);
    }
  }

  function handleUnitDeath(u) {
    const spec = UNIT_TYPES[u.type];
    const color = u.team === 'player' ? spec.playerColor : spec.enemyColor;
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 25 + Math.random() * 85;
      particles.push({
        x: u.x,
        y: u.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        size: 2.5 + Math.random() * 2.2,
        color,
      });
    }

    if (u.team === 'enemy') {
      kills++;
      const baseReward = spec.bounty * (u.isBoss ? BALANCE.combat.bossBountyMult : 1);
      const reward = baseReward * mods.bountyMult;
      enemyBountyBank += reward;
      const coinsToDrop = Math.floor(enemyBountyBank);
      if (coinsToDrop > 0) {
        enemyBountyBank -= coinsToDrop;
        for (let c = 0; c < coinsToDrop; c++) {
          const a = Math.random() * Math.PI * 2;
          const spd = 22 + Math.random() * 34;
          const coin = {
            x: u.x,
            y: u.y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            value: 1,
            age: 0,
            collecting: false,
            awarded: false,
          };
          coins.push(coin);
          if (!hasShownCoinTutorial) {
            hasShownCoinTutorial = true;
            coinTutorial = { coin };
            sfx.playScoutAlert();
          }
        }
      }
    }
  }

  function collectCoin(coin) {
    if (coin.collecting) return;
    coin.collecting = true;
    if (!coin.awarded) {
      coin.awarded = true;
      gold += coin.value;
      addFloatingText(coin.x, coin.y - 10, `+${coin.value}g`, '#fde047', 12.5);
      sfx.playCoinPickup();
      for (let p = 0; p < 5; p++) {
        const a = Math.random() * Math.PI * 2;
        particles.push({
          x: coin.x,
          y: coin.y,
          vx: Math.cos(a) * 55,
          vy: Math.sin(a) * 55,
          life: 0.28,
          maxLife: 0.28,
          size: 2.3,
          color: '#fde047',
        });
      }
    }
  }

  function updateCoins(dt, autoVacuum = false) {
    const hoverRadius = 68;
    for (let i = coins.length - 1; i >= 0; i--) {
      const c = coins[i];
      c.age += dt;

      if (autoVacuum && !c.collecting) {
        collectCoin(c);
      } else if (!c.collecting && mouse.inside && state === 'playing') {
        if (Math.hypot(mouse.x - c.x, mouse.y - c.y) <= hoverRadius) {
          collectCoin(c);
        }
      }

      if (c.collecting) {
        const dx = centerX - c.x;
        const dy = centerY - c.y;
        const dist = Math.hypot(dx, dy) || 1;
        const zipSpeed = 520;
        const step = zipSpeed * dt;
        if (dist <= CASTLE_RADIUS * 0.55 || step >= dist) {
          coins.splice(i, 1);
          continue;
        }
        c.x += (dx / dist) * step;
        c.y += (dy / dist) * step;
      } else {
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.vx *= 0.88;
        c.vy *= 0.88;
        // Keep coins neatly on screen and outside the castle wall
        const cdx = c.x - centerX;
        const cdy = c.y - centerY;
        const cdist = Math.hypot(cdx, cdy) || 1;
        if (cdist < CASTLE_RADIUS + 14) {
          c.x = centerX + (cdx / cdist) * (CASTLE_RADIUS + 14);
          c.y = centerY + (cdy / cdist) * (CASTLE_RADIUS + 14);
        }
        c.x = Math.max(20, Math.min(width - 20, c.x));
        c.y = Math.max(20, Math.min(height - 20, c.y));
      }
    }
  }

  function fireArrow(attacker, target) {
    const dx = target.x - attacker.x;
    const dy = target.y - attacker.y;
    const dist = Math.hypot(dx, dy) || 1;
    const speed = BALANCE.combat.arrowSpeed;
    sfx.playArrow();

    projectiles.push({
      x: attacker.x,
      y: attacker.y,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      speed,
      team: attacker.team,
      attackerType: attacker.type,
      damage: attacker.damage,
      life: Math.min(2.0, dist / speed + 0.6),
      targetId: target.id,
      homing: !!BALANCE.combat.homingArrows,
    });
  }

  function addFloatingText(x, y, text, color, size = 12) {
    floatingTexts.push({
      x,
      y,
      vy: -28,
      text,
      color,
      size,
      life: 0.85,
      maxLife: 0.85,
    });
  }

  // =========================================================================
  // UPDATE LOOP
  // =========================================================================
  function update(dt) {
    time += dt;
    if (screenShake > 0) screenShake = Math.max(0, screenShake - dt * 28);
    if (castle.hitFlash > 0) castle.hitFlash = Math.max(0, castle.hitFlash - dt * 4);
    if (castle.goldFlash > 0) castle.goldFlash = Math.max(0, castle.goldFlash - dt * 3.5);
    if (castle.noSpawnFlash > 0) castle.noSpawnFlash = Math.max(0, castle.noSpawnFlash - dt * 3.2);
    if (waveBanner) {
      waveBanner.life -= dt;
      if (waveBanner.life <= 0) waveBanner = null;
    }

    // Waves 1-3 tutorial pause: first time each new enemy type warns on screen, pause until counter is deployed
    if (wave <= 3 && !tutorialPause) {
      const unseenSpawn = pendingSpawns.find(
        (sp) => sp.timer <= EARLY_WARNING_LEAD && !seenEnemyTypes.has(sp.type)
      );
      if (unseenSpawn) {
        seenEnemyTypes.add(unseenSpawn.type);
        tutorialPause = {
          spawn: unseenSpawn,
          requiredType: UNIT_TYPES[unseenSpawn.type].losesTo,
          delayTimer: 0.45,
          active: false,
        };
      }
    }

    if (tutorialPause) {
      if (!tutorialPause.active) {
        tutorialPause.delayTimer -= dt;
        if (tutorialPause.delayTimer <= 0) {
          tutorialPause.active = true;
          tutorialPause.spawn.alerted = true;
          sfx.playScoutAlert();
        }
      }
      if (tutorialPause.active) {
        for (let i = floatingTexts.length - 1; i >= 0; i--) {
          const ft = floatingTexts[i];
          ft.y += ft.vy * dt;
          ft.life -= dt;
          if (ft.life <= 0) floatingTexts.splice(i, 1);
        }
        updateHUD();
        return;
      }
    }

    if (coinTutorial) {
      updateCoins(dt, false);
      for (let i = floatingTexts.length - 1; i >= 0; i--) {
        const ft = floatingTexts[i];
        ft.y += ft.vy * dt;
        ft.life -= dt;
        if (ft.life <= 0) floatingTexts.splice(i, 1);
      }
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }
      if (coinTutorial.coin.collecting) {
        coinTutorial = null;
        addFloatingText(centerX, centerY - CASTLE_RADIUS - 26, 'Gold collected!', '#4ade80', 14);
      }
      updateHUD();
      return;
    }

    // Ambient smoke & ember particles rising from damaged castle
    const hpRatio = castle.hp / castle.maxHp;
    if (hpRatio <= 0.5 && Math.random() < (hpRatio <= 0.25 ? 0.42 : 0.16)) {
      const a = Math.random() * Math.PI * 2;
      const r = CASTLE_RADIUS * (0.65 + Math.random() * 0.35);
      const isEmber = hpRatio <= 0.25 && Math.random() < 0.45;
      particles.push({
        x: centerX + Math.cos(a) * r,
        y: centerY + Math.sin(a) * r,
        vx: (Math.random() - 0.5) * 14,
        vy: isEmber ? -28 - Math.random() * 24 : -14 - Math.random() * 14,
        life: isEmber ? 0.55 : 0.95,
        maxLife: isEmber ? 0.55 : 0.95,
        size: isEmber ? 2.4 : 4.2 + Math.random() * 2.5,
        color: isEmber ? '#fb923c' : 'rgba(51, 65, 85, 0.55)',
      });
    }

    // Troop build timers: only the first MAX_CONCURRENT_MUSTERS tick down; 1 extra click can buffer cleanly in queue
    if (waveState !== 'returning') {
      const activeLimit = Math.min(pendingMusters.length, MAX_CONCURRENT_MUSTERS);
      for (let i = activeLimit - 1; i >= 0; i--) {
        const m = pendingMusters[i];
        m.timer -= dt;
        if (m.timer <= 0) {
          finishMuster(m);
          pendingMusters.splice(i, 1);
        }
      }
    }

    // Pending wave spawns & Early Warning alerts
    for (let i = pendingSpawns.length - 1; i >= 0; i--) {
      const sp = pendingSpawns[i];
      sp.timer -= dt;
      if (!sp.alerted && sp.timer <= EARLY_WARNING_LEAD) {
        sp.alerted = true;
        sfx.playScoutAlert();
      }
      if (sp.timer <= 0) {
        spawnEnemySquad(sp);
        pendingSpawns.splice(i, 1);
      }
    }

    // Brief breather after a built perk lands before starting the next wave
    if (waveState === 'preparing') {
      if (pendingNextWaveTimer > 0) {
        pendingNextWaveTimer -= dt;
        if (pendingNextWaveTimer <= 0) {
          pendingNextWaveTimer = 0;
          startWave(wave + 1);
        }
      }
    }

    // Check wave transitions
    const enemyCount = units.reduce((acc, u) => acc + (u.team === 'enemy' ? 1 : 0), 0);
    if (waveState === 'spawning' && pendingSpawns.length === 0) {
      waveState = 'clearing';
    }
    if (waveState === 'clearing' && enemyCount === 0 && pendingSpawns.length === 0) {
      music.playWaveEnd();

      // Refund any troops still mid-build when the wave finishes
      if (pendingMusters.length > 0) {
        let refund = 0;
        for (const m of pendingMusters) refund += m.cost;
        gold += refund;
        pendingMusters = [];
      }

      if (wave >= MAX_WAVES) {
        triggerVictory();
        return;
      }

      // Castle HP regeneration between rounds (+10% max HP)
      if (castle.hp < castle.maxHp) {
        const healed = Math.min(Math.round(castle.maxHp * WAVE_REGEN_PCT), castle.maxHp - castle.hp);
        castle.hp += healed;
        const healedPct = Math.max(1, Math.round((healed / castle.maxHp) * 100));
        addFloatingText(centerX, centerY - CASTLE_RADIUS - 4, `+${healedPct}% HP`, '#4ade80', 12);
        for (let p = 0; p < 10; p++) {
          const a = Math.random() * Math.PI * 2;
          particles.push({
            x: centerX + Math.cos(a) * (CASTLE_RADIUS - 6),
            y: centerY + Math.sin(a) * (CASTLE_RADIUS - 6),
            vx: Math.cos(a) * 18,
            vy: -20 - Math.random() * 18,
            life: 0.7,
            maxLife: 0.7,
            size: 3.2,
            color: '#4ade80',
          });
        }
      }
      addFloatingText(centerX, centerY - CASTLE_RADIUS - 22, `Wave ${wave} Cleared!`, '#4ade80', 15);

      // Excess surviving troops march back to castle for a small refund
      waveState = 'returning';
      returnTimer = 0;
      waveRefundTotal = 0;
      waveSurvivorsReturned = 0;
    }

    if (waveState === 'returning') {
      returnTimer += dt;
      const returnSpeedMult = 2.6;
      for (let i = units.length - 1; i >= 0; i--) {
        const u = units[i];
        if (u.team !== 'player') continue;
        const dx = centerX - u.x;
        const dy = centerY - u.y;
        const dist = Math.hypot(dx, dy) || 1;
        u.facing = Math.atan2(dy, dx);
        const step = u.speed * returnSpeedMult * dt;

        if (dist <= CASTLE_RADIUS + u.radius + 8 || returnTimer > 3.2) {
          const spec = UNIT_TYPES[u.type];
          const refund = spec.cost * mods.refundRate;
          const prevWhole = Math.floor(gold);
          gold += refund;
          const gainedWhole = Math.floor(gold) - prevWhole;
          waveRefundTotal += refund;
          waveSurvivorsReturned++;
          if (gainedWhole > 0) {
            addFloatingText(u.x, u.y - 10, `+${gainedWhole}g`, '#fde047', 11);
          }
          for (let p = 0; p < 5; p++) {
            const a = Math.random() * Math.PI * 2;
            particles.push({
              x: u.x,
              y: u.y,
              vx: Math.cos(a) * 45,
              vy: Math.sin(a) * 45,
              life: 0.3,
              maxLife: 0.3,
              size: 2.2,
              color: '#fbbf24',
            });
          }
          units.splice(i, 1);
        } else {
          u.x += (dx / dist) * step;
          u.y += (dy / dist) * step;
        }
      }

      // Auto-vacuum all uncollected coins into the castle at the end of the round
      updateCoins(dt, true);

      // Once all surviving troops and vacuumed coins have returned, show the 1-of-3 Perk Picker!
      const remainingPlayers = units.some((u) => u.team === 'player');
      if (!remainingPlayers && coins.length === 0 && returnTimer >= 0.45) {
        openPerkPicker();
        return;
      }
      // Update particles & floating texts while troops return
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }
      for (let i = floatingTexts.length - 1; i >= 0; i--) {
        const ft = floatingTexts[i];
        ft.y += ft.vy * dt;
        ft.life -= dt;
        if (ft.life <= 0) floatingTexts.splice(i, 1);
      }
      updateHUD();
      return;
    }

    // Update units with stable target locking (retarget at most 1/sec) and range hysteresis
    const unitById = new Map();
    for (let i = 0; i < units.length; i++) {
      if (units[i].hp > 0) unitById.set(units[i].id, units[i]);
    }

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.hp <= 0) continue;

      if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt);
      if (u.attackTimer > 0) u.attackTimer = Math.max(0, u.attackTimer - dt);
      if (u.retargetTimer > 0) u.retargetTimer = Math.max(0, u.retargetTimer - dt);
      u.age += dt;

      // Check if an incoming warning OR a live enemy is already in this unit's spawned lane (any distance)
      const hasIncomingInLane =
        u.team === 'player' &&
        pendingSpawns.some((sp) => {
          if (sp.timer > EARLY_WARNING_LEAD + 1.0) return false;
          const diff = Math.abs(Math.atan2(Math.sin(sp.angle - u.marchAngle), Math.cos(sp.angle - u.marchAngle)));
          return diff < 0.65;
        });

      const hasLiveEnemyInLane =
        u.team === 'player' &&
        units.some((o) => {
          if (o.hp <= 0 || o.team !== 'enemy') return false;
          const ea = Math.atan2(o.y - centerY, o.x - centerX);
          const diff = Math.abs(Math.atan2(Math.sin(ea - u.marchAngle), Math.cos(ea - u.marchAngle)));
          return diff < 0.55;
        });

      // NEVER leave the spawned lane while enemies are incoming or marching down it (or for the first 4.0s)
      const isLanePhase = u.team === 'player' && (hasIncomingInLane || hasLiveEnemyInLane || u.age < 4.0);
      const aggroRange = u.team === 'player' || menuAttractActive ? Infinity : 175;

      let currentTarget = u.targetId ? unitById.get(u.targetId) : null;
      if (currentTarget && (currentTarget.hp <= 0 || currentTarget.team === u.team)) {
        currentTarget = null;
        u.targetId = null;
      }

      // Drop target if it moved well beyond sight range (only when range is finite)
      if (currentTarget && Number.isFinite(aggroRange)) {
        const curDist = Math.hypot(currentTarget.x - u.x, currentTarget.y - u.y);
        if (curDist > aggroRange + 75) {
          currentTarget = null;
          u.targetId = null;
        }
      }

      // Score candidate targets; prioritize enemies close to/threatening the castle
      const scoreTarget = (other) => {
        const d = Math.hypot(other.x - u.x, other.y - u.y);
        if (u.team !== 'player') return d;
        const enemyDistToCastle = Math.hypot(other.x - centerX, other.y - centerY);
        const castleDangerZone = CASTLE_RADIUS + 185;
        const castlePriority = enemyDistToCastle < castleDangerZone
          ? ((castleDangerZone - enemyDistToCastle) / castleDangerZone) * 260
          : 0;
        const enemySectorAngle = Math.atan2(other.y - centerY, other.x - centerX);
        const angleDiff = Math.abs(
          Math.atan2(Math.sin(enemySectorAngle - u.marchAngle), Math.cos(enemySectorAngle - u.marchAngle))
        );
        const counterBonus = UNIT_TYPES[u.type].beats === other.type ? 110 : 0;
        const effRange = u.range + other.radius + u.radius;
        // For the first 1.2s after spawning, march firmly outward unless an enemy is already in weapon range or right in front
        if (u.age < 1.2 && d > Math.max(85, effRange)) return Infinity;
        if (isLanePhase) {
          // Stay locked to what is coming/spawning in front of us, but ALWAYS shoot/engage enemies already in weapon range
          if (angleDiff > 0.55 && d > Math.max(55, effRange)) return Infinity;
          return d + angleDiff * 420 - counterBonus - castlePriority * 0.4;
        }
        // Roaming phase (lane is clear): global detection, prioritizing enemies around the castle & favorable counters
        return d + angleDiff * 20 - counterBonus * 0.6 - castlePriority;
      };

      // Acquire immediately if no target; only swap away from a live target once every 1.0s max
      if (!currentTarget || u.retargetTimer <= 0) {
        let bestTarget = currentTarget;
        let bestScore = currentTarget ? scoreTarget(currentTarget) - 24 : Infinity;

        for (let j = 0; j < units.length; j++) {
          const other = units[j];
          if (other.hp <= 0 || other.team === u.team) continue;
          const d = Math.hypot(other.x - u.x, other.y - u.y);
          const enemyAtCastle =
            u.team === 'player' &&
            !isLanePhase &&
            Math.hypot(other.x - centerX, other.y - centerY) <= CASTLE_RADIUS + 120;
          if (d > aggroRange && !enemyAtCastle) continue;

          const score = scoreTarget(other);
          if (score < bestScore) {
            bestScore = score;
            bestTarget = other;
          }
        }

        if (bestTarget !== currentTarget) {
          currentTarget = bestTarget;
          u.targetId = bestTarget ? bestTarget.id : null;
          u.retargetTimer = 1.0; // At most 1 target swap per second
          u.inAttackStance = false;
        } else if (currentTarget) {
          u.retargetTimer = 1.0;
        }
      }

      let desiredVx = 0;
      let desiredVy = 0;
      let desiredFacing = u.facing;

      if (currentTarget) {
        u.isGuarding = false;
        const dx = currentTarget.x - u.x;
        const dy = currentTarget.y - u.y;
        const dist = Math.hypot(dx, dy) || 1;

        const effectiveRange = u.range + currentTarget.radius + u.radius;
        // Hysteresis buffer prevents jittering at max range
        const holdRange = effectiveRange + 16;
        if (dist <= effectiveRange) {
          u.inAttackStance = true;
        } else if (dist > holdRange) {
          u.inAttackStance = false;
        }

        if (u.inAttackStance) {
          desiredFacing = Math.atan2(dy, dx);
          if (u.attackTimer <= 0) {
            u.attackTimer = u.attackCooldown;
            if (u.type === 'ranged') {
              fireArrow(u, currentTarget);
            } else {
              applyDamage(u, currentTarget);
            }
          }
        } else {
          // Head directly toward the target/castle, only skimming tightly around the keep wall when close
          const directAngle = Math.atan2(dy, dx);
          let moveAngle = directAngle;
          const toCastleX = centerX - u.x;
          const toCastleY = centerY - u.y;
          const myCastleDist = Math.hypot(toCastleX, toCastleY);
          const dirX = dx / dist;
          const dirY = dy / dist;
          const proj = toCastleX * dirX + toCastleY * dirY;
          if (proj > 0 && proj < dist && myCastleDist < CASTLE_RADIUS + u.radius + 34) {
            const closestX = u.x + dirX * proj;
            const closestY = u.y + dirY * proj;
            const perpDist = Math.hypot(closestX - centerX, closestY - centerY);
            const avoidRadius = CASTLE_RADIUS + u.radius + 5;
            const blendZone = 14;
            if (perpDist < avoidRadius + blendZone) {
              const blend = Math.max(0, Math.min(1, (avoidRadius + blendZone - perpDist) / blendZone));
              const myAngle = Math.atan2(u.y - centerY, u.x - centerX);
              const targetAngle = Math.atan2(currentTarget.y - centerY, currentTarget.x - centerX);
              const delta = Math.atan2(Math.sin(targetAngle - myAngle), Math.cos(targetAngle - myAngle));
              const tangentSign = delta >= 0 ? 1 : -1;
              const tangentAngle = myAngle + tangentSign * (Math.PI / 2);
              const angleDelta = Math.atan2(
                Math.sin(tangentAngle - directAngle),
                Math.cos(tangentAngle - directAngle)
              );
              moveAngle = directAngle + angleDelta * blend;
            }
          }

          const defendingCastle =
            u.team === 'player' &&
            Math.hypot(currentTarget.x - centerX, currentTarget.y - centerY) <= CASTLE_RADIUS + 120;
          const moveSpeed = u.speed * (defendingCastle ? 1.28 : 1.0);
          desiredVx = Math.cos(moveAngle) * moveSpeed;
          desiredVy = Math.sin(moveAngle) * moveSpeed;
          desiredFacing = moveAngle;
        }
      } else if (u.team === 'enemy') {
        const dx = centerX - u.x;
        const dy = centerY - u.y;
        const dist = Math.hypot(dx, dy) || 1;
        desiredFacing = Math.atan2(dy, dx);

        const castleReach =
          CASTLE_RADIUS +
          u.radius +
          (u.type === 'ranged' ? BALANCE.combat.archerCastleRange : BALANCE.combat.meleeCastleRange);
        if (dist <= castleReach) {
          u.inAttackStance = true;
        } else if (dist > castleReach + 14) {
          u.inAttackStance = false;
        }

        if (u.inAttackStance) {
          if (u.attackTimer <= 0) {
            u.attackTimer = u.attackCooldown;
            if (u.type === 'ranged') {
              projectiles.push({
                x: u.x,
                y: u.y,
                vx: (dx / dist) * 240,
                vy: (dy / dist) * 240,
                team: 'enemy',
                attackerType: 'ranged',
                damage: u.damage,
                life: 0.7,
                hitsCastle: true,
              });
              sfx.playArrow();
            } else {
              damageCastle(u.damage * 1.0, u.x, u.y);
            }
          }
        } else {
          // 1x at the edge of the grass circle, scaling linearly to 3x at 2× diameter away
          const diameter = combatRingRadius * 2;
          const approachMult = dist > combatRingRadius
            ? 1 + ((dist - combatRingRadius) / diameter)
            : 1.0;
          desiredVx = (dx / dist) * u.speed * approachMult;
          desiredVy = (dy / dist) * u.speed * approachMult;
        }
      } else {
        // Player unit with no enemy in sight:
        // - If enemies are incoming in our lane (or we just spawned), hold an intercept point facing outward
        // - Otherwise, walk right back to hug the castle perimeter
        u.inAttackStance = false;
        const holdingLane = hasIncomingInLane || u.age < 4.0;
        const rallyAngle = holdingLane ? u.marchAngle : Math.atan2(u.y - centerY, u.x - centerX);
        const targetDist = holdingLane ? CASTLE_RADIUS + 82 : u.guardDist;
        const guardX = centerX + Math.cos(rallyAngle) * targetDist;
        const guardY = centerY + Math.sin(rallyAngle) * targetDist;
        const gdx = guardX - u.x;
        const gdy = guardY - u.y;
        const gdist = Math.hypot(gdx, gdy);

        if (gdist <= 12) {
          u.isGuarding = true;
        } else if (gdist > 28) {
          u.isGuarding = false;
        }

        if (!u.isGuarding) {
          desiredVx = (gdx / (gdist || 1)) * u.speed * 1.15;
          desiredVy = (gdy / (gdist || 1)) * u.speed * 1.15;
          desiredFacing = Math.atan2(gdy, gdx);
        } else {
          // Rock-solid guard stance facing outward — zero jitter
          desiredFacing = rallyAngle;
        }
      }

      // Smooth angular turn interpolation prevents single-frame facing wiggle when moving between targets
      const faceDiff = Math.atan2(Math.sin(desiredFacing - u.facing), Math.cos(desiredFacing - u.facing));
      u.facing += faceDiff * Math.min(1, dt * 11);

      u.x += desiredVx * dt;
      u.y += desiredVy * dt;

      // Keep outside castle wall
      const cdx = u.x - centerX;
      const cdy = u.y - centerY;
      const cdist = Math.hypot(cdx, cdy) || 1;
      const minCastleDist = CASTLE_RADIUS + u.radius + 2;
      if (cdist < minCastleDist) {
        u.x = centerX + (cdx / cdist) * minCastleDist;
        u.y = centerY + (cdy / cdist) * minCastleDist;
      }

      const margin = 16;
      u.x = Math.max(margin, Math.min(width - margin, u.x));
      u.y = Math.max(margin, Math.min(height - margin, u.y));
    }

    // Soft unit separation (stationary guarding/attacking units settle without shoving each other into jitter)
    for (let i = 0; i < units.length; i++) {
      const a = units[i];
      if (a.hp <= 0) continue;
      for (let j = i + 1; j < units.length; j++) {
        const b = units[j];
        if (b.hp <= 0) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.radius + b.radius;
        const distSq = dx * dx + dy * dy;
        if (distSq > 0.0001 && distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq);
          const overlapDist = minDist - dist;
          if (overlapDist < 1.4) continue; // Deadzone prevents micro-jitter
          const aStill = a.inAttackStance || a.isGuarding;
          const bStill = b.inAttackStance || b.isGuarding;
          const sameTeam = a.team === b.team;
          const factor = aStill && bStill ? 0.06 : sameTeam ? 0.16 : 0.24;
          const overlap = overlapDist * factor;
          const nx = dx / dist;
          const ny = dy / dist;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;
        }
      }
    }

    units = units.filter((u) => u.hp > 0);

    // Battlement Archers: watchtower spires fire defensive arrows at nearby enemies (scales with Archer & attack-speed perks!)
    if (mods.towerStacks > 0 && !menuAttractActive) {
      castleTowerTimer -= dt;
      if (castleTowerTimer <= 0) {
        const towerCfg = P.castle_repair;
        const maxRange = CASTLE_RADIUS + (towerCfg.towerRange || 210) * mods.rangedRangeMult;
        let closestEnemy = null;
        let closestDist = maxRange;
        for (let i = 0; i < units.length; i++) {
          const en = units[i];
          if (en.hp <= 0 || en.team !== 'enemy') continue;
          const d = Math.hypot(en.x - centerX, en.y - centerY);
          if (d <= closestDist) {
            closestDist = d;
            closestEnemy = en;
          }
        }
        if (closestEnemy) {
          const ea = Math.atan2(closestEnemy.y - centerY, closestEnemy.x - centerX);
          const spires = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
          let bestSpire = spires[0];
          let bestDiff = Infinity;
          for (const sa of spires) {
            const diff = Math.abs(Math.atan2(Math.sin(ea - sa), Math.cos(ea - sa)));
            if (diff < bestDiff) {
              bestDiff = diff;
              bestSpire = sa;
            }
          }
          const sx = centerX + Math.cos(bestSpire) * (CASTLE_RADIUS - 1);
          const sy = centerY + Math.sin(bestSpire) * (CASTLE_RADIUS - 1);
          const dx = closestEnemy.x - sx;
          const dy = closestEnemy.y - sy;
          const dist = Math.hypot(dx, dy) || 1;
          const spd = (BALANCE.combat.arrowSpeed || 240) * 1.15;
          projectiles.push({
            x: sx,
            y: sy,
            vx: (dx / dist) * spd,
            vy: (dy / dist) * spd,
            speed: spd,
            team: 'player',
            attackerType: 'tower',
            damage: (towerCfg.towerDamage || 18) * mods.ageDmgMult * mods.rangedDmg,
            life: 1.8,
            targetId: closestEnemy.id,
            homing: true,
          });
          const cdBase = towerCfg.towerCooldown || 1.15;
          const cdMult = towerCfg.towerCooldownMult || 0.72;
          castleTowerTimer = cdBase * Math.pow(cdMult, Math.max(0, mods.towerStacks - 1)) * mods.attackCooldownMult;
        }
      }
    }

    // Projectiles
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      let hit = false;

      if (p.homing && p.targetId && !p.hitsCastle) {
        const tgt = unitById.get(p.targetId);
        if (tgt && tgt.hp > 0) {
          const dx = tgt.x - p.x;
          const dy = tgt.y - p.y;
          const dist = Math.hypot(dx, dy) || 1;
          const spd = p.speed || BALANCE.combat.arrowSpeed;
          p.vx = (dx / dist) * spd;
          p.vy = (dy / dist) * spd;
          const step = spd * dt;
          if (dist <= tgt.radius + 6 || step >= dist) {
            p.x = tgt.x;
            p.y = tgt.y;
            applyDamage({ type: p.attackerType, damage: p.damage, team: p.team }, tgt);
            hit = true;
          } else {
            p.x += p.vx * dt;
            p.y += p.vy * dt;
          }
          p.life -= dt;
        } else {
          // Target died mid-flight: continue straight and expire cleanly
          p.homing = false;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.life -= dt;
        }
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;

        if (p.hitsCastle) {
          const dCastle = Math.hypot(p.x - centerX, p.y - centerY);
          if (dCastle <= CASTLE_RADIUS + 4) {
            damageCastle(p.damage, p.x, p.y);
            hit = true;
          }
        } else {
          for (let j = 0; j < units.length; j++) {
            const u = units[j];
            if (u.hp <= 0 || u.team === p.team) continue;
            const d = Math.hypot(u.x - p.x, u.y - p.y);
            if (d <= u.radius + 5) {
              applyDamage({ type: p.attackerType, damage: p.damage, team: p.team }, u);
              hit = true;
              break;
            }
          }
        }
      }

      if (hit || p.life <= 0) {
        projectiles.splice(i, 1);
      }
    }

    // Dropped gold coins (hover/click to collect)
    updateCoins(dt, false);

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.kind === 'brick') {
        pt.vx *= 0.91;
        pt.vy *= 0.91;
        pt.vy += 45 * dt; // Slight gravity arc as bricks tumble off the wall
        pt.rot += pt.vrot * dt;
      } else {
        pt.vx *= 0.94;
        pt.vy *= 0.94;
      }
      pt.life -= dt;
      if (pt.life <= 0) particles.splice(i, 1);
    }

    // Deploy pulses
    for (let i = deployPulses.length - 1; i >= 0; i--) {
      const dp = deployPulses[i];
      dp.radius += 100 * dt;
      dp.life -= dt;
      if (dp.life <= 0) deployPulses.splice(i, 1);
    }

    // Floating texts
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y += ft.vy * dt;
      ft.life -= dt;
      if (ft.life <= 0) floatingTexts.splice(i, 1);
    }

    updatePerkBuildAnims(dt);
    updateHUD();
  }

  function getCastleDamageStage(hpRatio) {
    if (hpRatio > 0.85) return 0;
    if (hpRatio > 0.7) return 1;
    if (hpRatio > 0.55) return 2;
    if (hpRatio > 0.4) return 3;
    if (hpRatio > 0.2) return 4;
    return 5;
  }

  function getCastlePropRadius() {
    const wallUpgrades = Math.min(3, activePerks.castle_repair || 0);
    return CASTLE_RADIUS + 22 + wallUpgrades * 12;
  }

  function spawnCastleBrickDebris(impactAngle, brickCount = 4) {
    const wallR = CASTLE_RADIUS + Math.min(3, activePerks.castle_repair || 0) * 13;
    const bx = centerX + Math.cos(impactAngle) * wallR;
    const by = centerY + Math.sin(impactAngle) * wallR;
    const brickShades =
      castleAge <= 2
        ? ['#92400e', '#78350f', '#b45309', '#a16207']
        : ['#94a3b8', '#64748b', '#475569', '#cbd5e1'];

    for (let i = 0; i < brickCount; i++) {
      const spread = impactAngle + (Math.random() - 0.5) * 1.1;
      const spd = 42 + Math.random() * 75;
      particles.push({
        kind: 'brick',
        x: bx + (Math.random() - 0.5) * 8,
        y: by + (Math.random() - 0.5) * 8,
        vx: Math.cos(spread) * spd,
        vy: Math.sin(spread) * spd - 14,
        w: 4.5 + Math.random() * 3.5,
        h: 2.8 + Math.random() * 2.2,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 14,
        life: 0.55 + Math.random() * 0.35,
        maxLife: 0.9,
        size: 3,
        color: brickShades[i % brickShades.length],
      });
    }

    // Subtle mortar dust puff
    for (let i = 0; i < Math.ceil(brickCount * 0.6); i++) {
      const spread = impactAngle + (Math.random() - 0.5) * 1.3;
      const spd = 18 + Math.random() * 35;
      particles.push({
        x: bx,
        y: by,
        vx: Math.cos(spread) * spd,
        vy: Math.sin(spread) * spd - 8,
        life: 0.4 + Math.random() * 0.25,
        maxLife: 0.65,
        size: 3.2 + Math.random() * 2.4,
        color: 'rgba(148, 163, 184, 0.55)',
      });
    }
  }

  function damageCastle(amount, hitX, hitY) {
    if (menuAttractActive) return;
    const prevStage = getCastleDamageStage(Math.max(0, castle.hp / castle.maxHp));
    castle.hp = Math.max(0, castle.hp - amount);
    const nextStage = getCastleDamageStage(Math.max(0, castle.hp / castle.maxHp));
    castle.hitFlash = 1;
    screenShake = Math.min(10, screenShake + 4.5);
    sfx.playCastleHit();

    const impactAngle =
      typeof hitX === 'number' && typeof hitY === 'number'
        ? Math.atan2(hitY - centerY, hitX - centerX)
        : Math.random() * Math.PI * 2;
    // Bricks visibly chip off on every hit, plus a dramatic crumble burst when crossing a damage stage
    spawnCastleBrickDebris(impactAngle, nextStage > prevStage ? 10 : 3);

    if (time - lastCastleDmgTextTime >= 0.25) {
      lastCastleDmgTextTime = time;
      const pctLoss = Math.max(1, Math.round((amount / castle.maxHp) * 100));
      const rx = (Math.random() - 0.5) * 38;
      addFloatingText(centerX + rx, centerY - CASTLE_RADIUS - 12, `-${pctLoss}%`, '#f87171', 12.5);
    }

    if (castle.hp <= 0 && state === 'playing') {
      triggerGameOver();
    }
  }

  function updateAgeUI() {
    const cur = AGES[castleAge - 1] || AGES[0];
    const next = AGES[castleAge] || null;
    const wholeGold = Math.floor(gold);
    const canAfford = next ? wholeGold >= next.cost : false;

    if (ageBadgeEl) ageBadgeEl.textContent = `AGE ${cur.roman}`;
    if (ageNameEl) ageNameEl.textContent = cur.name;

    if (!btnAgeUp) return;

    if (!next) {
      btnAgeUp.innerHTML =
        `<div class="age-up-top">` +
          `<div class="age-current-info">` +
            `<span class="age-badge">AGE ${cur.roman}</span>` +
            `<span class="age-up-main">👑 ${cur.name}</span>` +
          `</div>` +
          `<span class="age-up-cost">MAX</span>` +
        `</div>`;
      btnAgeUp.disabled = true;
      btnAgeUp.classList.add('is-maxed');
      return;
    }

    btnAgeUp.classList.remove('is-maxed');
    const cHp = Math.round((next.castleHpMult - 1) * 100);
    const uStat = Math.round((next.unitDmgMult - 1) * 100);
    const uSpd = Math.round((next.unitSpeedMult - 1) * 100);
    const uBuild = Math.round((1 - (next.unitBuildTimeMult || 1)) * 100);
    const costLabel = canAfford ? `🪙 ${next.cost}g` : `🪙 ${wholeGold}/${next.cost}g`;
    btnAgeUp.innerHTML =
      `<div class="age-up-top">` +
        `<div class="age-current-info">` +
          `<span class="age-badge">AGE ${cur.roman}</span>` +
          `<span class="age-name">${cur.name}</span>` +
          `<span class="age-arrow">→</span>` +
          `<span class="age-up-main">⬆️ Age ${next.roman}: ${next.name}</span>` +
        `</div>` +
        `<span class="age-up-cost">${costLabel}</span>` +
      `</div>` +
      `<span class="age-up-sub">+${cHp}% Keep HP • +${uStat}% Unit HP/DMG • +${uSpd}% Speed • -${uBuild}% Spawn Time</span>`;
    btnAgeUp.disabled = !canAfford;
  }

  function upgradeCastleAge() {
    const next = AGES[castleAge];
    if (!next || Math.floor(gold) < next.cost) {
      sfx.playOutOfGold();
      return;
    }

    gold -= next.cost;
    castleAge = next.age;
    const prevMax = castle.maxHp;
    castle.maxHp = Math.round(castle.maxHp * next.castleHpMult);
    castle.hp = Math.min(castle.maxHp, castle.hp + (castle.maxHp - prevMax));
    mods.globalHpMult *= next.unitHpMult;
    mods.ageDmgMult *= next.unitDmgMult;
    mods.speedMult *= next.unitSpeedMult;
    mods.attackCooldownMult *= 1 - next.unitAtkSpdBonus;
    if (next.unitBuildTimeMult) mods.buildTimeMult *= next.unitBuildTimeMult;

    sfx.init();
    sfx.playBuildLand();

    // Celebratory golden upgrade particles around the castle
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      particles.push({
        x: centerX + Math.cos(a) * CASTLE_RADIUS,
        y: centerY + Math.sin(a) * CASTLE_RADIUS,
        vx: Math.cos(a) * (45 + Math.random() * 45),
        vy: Math.sin(a) * (45 + Math.random() * 45),
        life: 0.65,
        maxLife: 0.65,
        size: 3,
        color: i % 2 === 0 ? '#fde047' : '#ffffff',
      });
    }
    addFloatingText(centerX, centerY - CASTLE_RADIUS - 24, `AGE ${next.roman}: ${next.name.toUpperCase()}!`, '#fde047', 15);
    updateAgeUI();
    updateHUD();
  }

  function openPerkPicker() {
    if (menuAttractActive) {
      const nextAge = AGES[castleAge];
      if (nextAge && Math.floor(gold) >= nextAge.cost + 4) {
        upgradeCastleAge();
      }
      const choices = [...PERK_POOL].sort(() => Math.random() - 0.5).slice(0, 3);
      if (choices[0]) {
        activePerks[choices[0].id] = (activePerks[choices[0].id] || 0) + 1;
        choices[0].apply(mods, castle);
      }
      startWave(wave + 1);
      return;
    }
    state = 'perk';
    perkWaveBadge.textContent = `WAVE ${wave} CLEARED`;
    perkSubtitle.textContent = `Pick 1 upgrade before Wave ${wave + 1} begins!`;

    if (wave === 1) {
      const refundPct = Math.round(mods.refundRate * 100);
      perkTipEl.innerHTML = `💡 Survivors refund <strong>${refundPct}%</strong> gold. Don't overspend!`;
      perkTipEl.classList.remove('hidden');
    } else {
      perkTipEl.classList.add('hidden');
    }

    renderPerkChoices([]);

    startCard.classList.add('hidden');
    pauseCard.classList.add('hidden');
    gameoverCard.classList.add('hidden');
    victoryCard.classList.add('hidden');
    perkCard.classList.remove('hidden');
    overlay.classList.remove('hidden');
    updateHUD();
  }

  function renderPerkChoices(excludedPerkIds) {
    const availablePerks = PERK_POOL.filter((perk) => !excludedPerkIds.includes(perk.id));
    const shuffled = availablePerks.sort(() => Math.random() - 0.5);
    perkChoices = shuffled.slice(0, 3);

    if (perkUnlockTimer) clearTimeout(perkUnlockTimer);
    perkChoicesEl.classList.add('perk-locked');
    perkChoicesEl.innerHTML = '';

    perkChoices.forEach((perk) => {
      const btn = document.createElement('button');
      btn.className = 'perk-btn';
      btn.innerHTML = `
        <span class="perk-icon">${perk.icon}</span>
        <span class="perk-name">${perk.name}</span>
        <span class="perk-desc">${perk.desc}</span>
      `;
      btn.addEventListener('click', () => {
        if (perkChoicesEl.classList.contains('perk-locked')) return;
        sfx.init();
        selectPerk(perk);
      });
      perkChoicesEl.appendChild(btn);
    });

    perkUnlockTimer = setTimeout(() => {
      perkChoicesEl.classList.remove('perk-locked');
      perkUnlockTimer = null;
    }, 650);
  }

  function rerollPerks() {
    if (state !== 'perk' || gold < PERK_REROLL_COST) return;
    gold -= PERK_REROLL_COST;
    sfx.init();
    sfx.playQueueOrder();
    renderPerkChoices(perkChoices.map((perk) => perk.id));
    updateHUD();
  }

  function selectPerk(perk) {
    const landing = getPerkLandingPoint(perk.id);

    sfx.playQueueOrder();

    perkBuildAnims.push({
      perk,
      startX: centerX,
      startY: centerY,
      targetX: landing.x,
      targetY: landing.y,
      angle: PERK_ANGLES[perk.id] ?? Math.atan2(landing.y - centerY, landing.x - centerX),
      t: 0,
      duration: 0.52,
    });

    perkCard.classList.add('hidden');
    overlay.classList.add('hidden');
    waveState = 'preparing';
    pendingNextWaveTimer = 0;
    state = 'playing';
    updateHUD();
  }

  function updatePerkBuildAnims(dt) {
    for (const id of Object.keys(perkPopTimers)) {
      perkPopTimers[id] = Math.max(0, perkPopTimers[id] - dt);
      if (perkPopTimers[id] <= 0) delete perkPopTimers[id];
    }

    for (let i = perkBuildAnims.length - 1; i >= 0; i--) {
      const anim = perkBuildAnims[i];
      anim.t += dt;
      const p = Math.min(1, anim.t / anim.duration);
      const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      const arcLift = Math.sin(p * Math.PI) * 26;
      const cx = anim.startX + (anim.targetX - anim.startX) * ease;
      const cy = anim.startY + (anim.targetY - anim.startY) * ease - arcLift;

      // Golden trail sparkles while flying toward its castle slot
      if (Math.random() < 0.75) {
        particles.push({
          x: cx + (Math.random() - 0.5) * 6,
          y: cy + (Math.random() - 0.5) * 6,
          vx: (Math.random() - 0.5) * 22,
          vy: (Math.random() - 0.5) * 22,
          life: 0.28,
          maxLife: 0.28,
          size: 2.2 + Math.random() * 1.4,
          color: Math.random() < 0.5 ? '#fde047' : '#fb923c',
        });
      }

      if (p >= 1) {
        // Apply perk the moment the flying blueprint lands in its castle spot!
        const perk = anim.perk;
        perk.apply(mods);
        activePerks[perk.id] = (activePerks[perk.id] || 0) + 1;
        perkPopTimers[perk.id] = 0.3;
        renderPerkBar();
        sfx.playBuildLand();

        // Celebratory build-complete spark burst right where the prop lands
        for (let k = 0; k < 18; k++) {
          const a = (k / 18) * Math.PI * 2 + Math.random() * 0.2;
          const spd = 38 + Math.random() * 88;
          particles.push({
            x: anim.targetX,
            y: anim.targetY,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.42 + Math.random() * 0.25,
            maxLife: 0.67,
            size: 2.6 + Math.random() * 2,
            color: k % 3 === 0 ? '#ffffff' : k % 2 === 0 ? '#fde047' : '#fb923c',
          });
        }

        // Expanding golden build ring on the castle wall
        deployPulses.push({
          angle: anim.angle,
          radius: CASTLE_RADIUS + 8,
          life: 0.45,
          maxLife: 0.45,
          color: '#fde047',
        });

        addFloatingText(anim.targetX, anim.targetY - 16, `Built ${perk.name}!`, '#fde047', 13.5);
        perkBuildAnims.splice(i, 1);
        if (waveState === 'preparing' && perkBuildAnims.length === 0) {
          pendingNextWaveTimer = 0.6;
        }
        updateHUD();
      }
    }
  }

  function drawPerkBuildAnims() {
    for (const anim of perkBuildAnims) {
      const p = Math.min(1, anim.t / anim.duration);
      const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      const arcLift = Math.sin(p * Math.PI) * 26;
      const cx = anim.startX + (anim.targetX - anim.startX) * ease;
      const cy = anim.startY + (anim.targetY - anim.startY) * ease - arcLift;
      const scale = 1.0 - p * 0.15 + Math.sin(p * Math.PI) * 0.1;

      ctx.save();
      // Subtle glowing target ring on the exact castle spot it's flying into
      ctx.strokeStyle = `rgba(250, 204, 21, ${0.35 + (1 - p) * 0.45})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(anim.targetX, anim.targetY, 7 + (1 - p) * 9, 0, Math.PI * 2);
      ctx.stroke();

      // Compact flying perk orb + custom vector perk artwork matching final prop size
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, 12.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.save();
      ctx.scale(0.95, 0.95);
      drawPerkArt(anim.perk.id);
      ctx.restore();
      ctx.restore();
    }
  }

  function triggerGameOver() {
    if (menuAttractActive) {
      menuBgState.initialized = false;
      return;
    }
    state = 'gameover';
    music.pause();
    finalWave.textContent = `${wave} / ${MAX_WAVES}`;
    finalKills.textContent = String(kills);
    finalDeployed.textContent = String(deployedTotal);
    startCard.classList.add('hidden');
    pauseCard.classList.add('hidden');
    perkCard.classList.add('hidden');
    victoryCard.classList.add('hidden');
    gameoverCard.classList.remove('hidden');
    overlay.classList.remove('hidden');
    updateHUD();
  }

  function triggerVictory() {
    if (menuAttractActive) {
      menuBgState.initialized = false;
      return;
    }
    state = 'victory';
    const hpPct = Math.ceil((castle.hp / castle.maxHp) * 100);
    victoryHp.textContent = `${hpPct}%`;
    victoryKills.textContent = String(kills);
    victoryDeployed.textContent = String(deployedTotal);
    startCard.classList.add('hidden');
    pauseCard.classList.add('hidden');
    perkCard.classList.add('hidden');
    gameoverCard.classList.add('hidden');
    victoryCard.classList.remove('hidden');
    overlay.classList.remove('hidden');
    updateHUD();
  }

  // =========================================================================
  // RENDERING
  // =========================================================================
  function render() {
    ctx.save();

    if (screenShake > 0.2) {
      const sx = (Math.random() - 0.5) * screenShake;
      const sy = (Math.random() - 0.5) * screenShake;
      ctx.translate(sx, sy);
    }

    drawBattlefield();
    if (state !== 'start') {
      drawCastlePerkLandscape();
      drawDeployPulses();
      drawAimIndicator();
    }
    drawScenery();
    if (state !== 'start') {
      drawCastle();
      drawPendingMusters();
    }
    drawUnits();
    drawCoins();
    drawProjectiles();
    drawParticles();
    if (state !== 'start') {
      drawSpawnWarnings();
      drawPerkBuildAnims();
      drawFloatingTexts();
      drawWaveBanner();
      drawTutorialPauseCallout();
    }
    drawCoinTutorialCallout();
    drawAiCursor();

    ctx.restore();
  }

  function drawWaveBanner() {
    if (!waveBanner) return;
    const progress = 1 - waveBanner.life / waveBanner.maxLife;
    let alpha = 1;
    if (progress < 0.14) alpha = progress / 0.14;
    else if (progress > 0.72) alpha = Math.max(0, (1 - progress) / 0.28);

    const y = centerY - CASTLE_RADIUS - 62;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.font = '900 28px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillText(waveBanner.title, centerX + 2, y + 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(waveBanner.title, centerX, y);
    ctx.restore();
  }

  function drawBattlefield() {
    const grad = ctx.createRadialGradient(
      centerX,
      centerY,
      CASTLE_RADIUS,
      centerX,
      centerY,
      Math.hypot(width, height) * 0.55
    );
    grad.addColorStop(0, '#364d32');
    grad.addColorStop(0.55, '#2b3f29');
    grad.addColorStop(1, '#1d2b1d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle organic meadow clearing around the castle (largest circle fitting viewport)
    ctx.save();
    ctx.beginPath();
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const wobble = Math.sin(a * 7 + 0.6) * 5 + Math.cos(a * 11 - 0.4) * 3.5;
      const r = combatRingRadius + wobble;
      const px = centerX + Math.cos(a) * r;
      const py = centerY + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(134, 197, 108, 0.065)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(163, 217, 134, 0.14)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Loose little grass tufts dotted softly around the clearing edge
    ctx.strokeStyle = 'rgba(134, 197, 108, 0.22)';
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2 + Math.sin(i * 4.7) * 0.06;
      const wobble = Math.sin(a * 7 + 0.6) * 5 + Math.cos(a * 11 - 0.4) * 3.5;
      const r = combatRingRadius + wobble + (i % 3 - 1) * 3;
      const tx = centerX + Math.cos(a) * r;
      const ty = centerY + Math.sin(a) * r;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx - 2.5, ty - 4.5);
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx + 2.5, ty - 4);
      ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = 'rgba(120, 113, 108, 0.28)';
    ctx.beginPath();
    ctx.arc(centerX, centerY, CASTLE_RADIUS + 20, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawScenery() {
    for (const s of scenery) {
      if (s.kind === 'rock') {
        ctx.fillStyle = 'rgba(100, 116, 139, 0.55)';
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, s.size * 0.75, s.size * 0.55, 0.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
        ctx.beginPath();
        ctx.arc(s.x + 3, s.y + 4, s.size, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `hsl(${128 + s.hueShift}, 32%, 22%)`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `hsl(${128 + s.hueShift}, 36%, 28%)`;
        ctx.beginPath();
        ctx.arc(s.x - 2, s.y - 2, s.size * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawDeployPulses() {
    for (const dp of deployPulses) {
      const alpha = dp.life / dp.maxLife;
      ctx.save();
      ctx.strokeStyle = dp.color;
      ctx.globalAlpha = alpha * 0.75;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(centerX, centerY, dp.radius, dp.angle - 0.32, dp.angle + 0.32);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawAimIndicator() {
    if (state !== 'playing' || !mouse.inside) return;
    // Hide deploy aim arrow when hovering inside the castle (where clicks select units instead of spawning)
    if (Math.hypot(mouse.x - centerX, mouse.y - centerY) <= CASTLE_RADIUS + 8) return;
    const angle = Math.atan2(mouse.y - centerY, mouse.x - centerX);
    const spec = UNIT_TYPES[selectedUnit];
    const isBusy = pendingMusters.length >= 1;
    const canAfford = gold >= spec.cost;
    const indicatorColor = !canAfford ? '#f87171' : isBusy ? '#94a3b8' : spec.playerColor;

    ctx.save();
    ctx.strokeStyle = indicatorColor;
    ctx.globalAlpha = !canAfford ? 0.42 : isBusy ? 0.28 : 0.52;
    ctx.lineWidth = 3;
    if (!canAfford || isBusy) ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(centerX, centerY, CASTLE_RADIUS + 18, angle - 0.26, angle + 0.26);
    ctx.stroke();
    ctx.setLineDash([]);

    const tipX = centerX + Math.cos(angle) * (CASTLE_RADIUS + 30);
    const tipY = centerY + Math.sin(angle) * (CASTLE_RADIUS + 30);
    ctx.fillStyle = indicatorColor;
    ctx.globalAlpha = !canAfford ? 0.55 : isBusy ? 0.35 : 0.88;
    ctx.translate(tipX, tipY);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-5, -6);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawCastle() {
    ctx.save();
    ctx.translate(centerX, centerY);

    const hpRatio = Math.max(0, castle.hp / castle.maxHp);
    // 6 progressive damage stages (0: pristine >85% ... 5: critically crumbled <=20%)
    const dmgStage = getCastleDamageStage(hpRatio);
    const wallUpgrades = Math.min(3, activePerks.castle_repair || 0);
    const outerWallR = CASTLE_RADIUS + wallUpgrades * 13;
    const isMinimalStickAge = castleAge === 1; // Age I: Minimal Stick Palisade
    const isTimberFortAge = castleAge === 2;   // Age II: Fortified Timber Fort (log walls + thatched towers)

    if (isMinimalStickAge) {
      // AGE I — WOODEN PALISADE OUTPOST: Packed-earth berm, lashed log wall, outward stakes, and 4 square plank watchtower platforms
      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      ctx.beginPath();
      ctx.arc(4, 5, CASTLE_RADIUS + 4, 0, Math.PI * 2);
      ctx.fill();

      // Earthen berm skirt
      const bermGrad = ctx.createRadialGradient(0, 0, CASTLE_RADIUS - 12, 0, 0, CASTLE_RADIUS + 11);
      bermGrad.addColorStop(0, dmgStage >= 4 ? 'rgba(54, 40, 28, 0.92)' : 'rgba(84, 66, 44, 0.9)');
      bermGrad.addColorStop(0.72, dmgStage >= 4 ? 'rgba(44, 32, 22, 0.65)' : 'rgba(68, 54, 36, 0.6)');
      bermGrad.addColorStop(1, 'rgba(54, 77, 50, 0)');
      ctx.fillStyle = bermGrad;
      ctx.beginPath();
      ctx.arc(0, 0, CASTLE_RADIUS + 11, 0, Math.PI * 2);
      ctx.fill();

      // Any Stonework outer wall stacks in Age I appear as extra concentric lashed-palisade rings
      for (let layer = wallUpgrades; layer >= 1; layer--) {
        const lr = CASTLE_RADIUS + layer * 13;
        ctx.strokeStyle = 'rgba(116, 74, 34, 0.85)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, lr, 0, Math.PI * 2);
        ctx.stroke();
        const outerSticks = 26 + layer * 4;
        for (let t = 0; t < outerSticks; t++) {
          if (dmgStage >= 3 && (t + layer) % 5 === 0) continue;
          const ta = (t / outerSticks) * Math.PI * 2;
          const sx = Math.cos(ta) * lr;
          const sy = Math.sin(ta) * lr;
          ctx.fillStyle = '#78481c';
          ctx.strokeStyle = '#2a1507';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.arc(sx, sy, 3.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#c89658';
          ctx.beginPath();
          ctx.arc(sx - 0.5, sy - 0.5, 1.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Outward-angled sharpened defensive wooden stakes (abatis) around the base
      const stakeCount = 16;
      for (let i = 0; i < stakeCount; i++) {
        if (dmgStage >= 2 && i % 4 === 1) continue;
        if (dmgStage >= 4 && i % 2 === 0) continue;
        const sa = (i / stakeCount) * Math.PI * 2 + Math.PI / 16;
        const nearTower = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75].some(
          (ta) => Math.abs(Math.atan2(Math.sin(sa - ta), Math.cos(sa - ta))) < 0.2
        );
        if (nearTower) continue;
        ctx.save();
        ctx.rotate(sa);
        ctx.fillStyle = '#5c3415';
        ctx.strokeStyle = '#241206';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(CASTLE_RADIUS - 1, -2.1);
        ctx.lineTo(CASTLE_RADIUS + 8.5, 0);
        ctx.lineTo(CASTLE_RADIUS - 1, 2.1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Sharpened pale wood tip
        ctx.fillStyle = '#deb882';
        ctx.beginPath();
        ctx.moveTo(CASTLE_RADIUS + 4.2, -1.0);
        ctx.lineTo(CASTLE_RADIUS + 8.5, 0);
        ctx.lineTo(CASTLE_RADIUS + 4.2, 1.0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Packed-dirt inner courtyard + subtle timber plank duckboards
      const campFloorR = CASTLE_RADIUS - 5;
      const campFloorGrad = ctx.createRadialGradient(-8, -8, 6, 0, 0, campFloorR);
      campFloorGrad.addColorStop(0, dmgStage >= 4 ? '#4a3827' : '#664f38');
      campFloorGrad.addColorStop(1, dmgStage >= 4 ? '#2c2016' : '#3f2f20');
      ctx.fillStyle = campFloorGrad;
      ctx.beginPath();
      ctx.arc(0, 0, campFloorR, 0, Math.PI * 2);
      ctx.fill();

      // Subtle crossed wooden plank walkway inside the camp
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, campFloorR - 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = 'rgba(122, 82, 42, 0.28)';
      ctx.fillRect(-campFloorR, -6, campFloorR * 2, 12);
      ctx.fillRect(-6, -campFloorR, 12, campFloorR * 2);
      ctx.strokeStyle = 'rgba(38, 22, 10, 0.3)';
      ctx.lineWidth = 0.8;
      for (let p = -campFloorR + 8; p < campFloorR; p += 9) {
        ctx.beginPath();
        ctx.moveTo(p, -6);
        ctx.lineTo(p, 6);
        ctx.moveTo(-6, p);
        ctx.lineTo(6, p);
        ctx.stroke();
      }
      ctx.restore();

      if (dmgStage >= 1) {
        const rubbleCount = dmgStage * 6;
        const stickShades = ['#78350f', '#92400e', '#5c3415', '#854d0e'];
        for (let i = 0; i < rubbleCount; i++) {
          const a = i * 2.399 + 0.35;
          const r = outerWallR + 4 + (i % 4) * 3.8;
          ctx.save();
          ctx.translate(Math.cos(a) * r, Math.sin(a) * r);
          ctx.rotate(i * 1.15);
          ctx.fillStyle = stickShades[i % stickShades.length];
          ctx.fillRect(-3.6, -1.1, 7.2, 2.2);
          ctx.restore();
        }
      }

      // Horizontal timber binding rail connecting the palisade logs
      ctx.strokeStyle = castle.hitFlash > 0.1 ? '#fde68a' : '#5e3616';
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.arc(0, 0, CASTLE_RADIUS - 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = castle.hitFlash > 0.1 ? '#fef08a' : '#a47038';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, CASTLE_RADIUS - 5.2, 0, Math.PI * 2);
      ctx.stroke();

      // Tightly-packed vertical sharpened palisade logs
      const stickCount = 40;
      for (let i = 0; i < stickCount; i++) {
        if (dmgStage >= 1 && i === 6) continue;
        if (dmgStage >= 2 && (i === 18 || i === 27)) continue;
        if (dmgStage >= 3 && (i === 2 || i === 15 || i === 32)) continue;
        if (dmgStage >= 4 && (i === 10 || i === 22 || i === 36)) continue;
        if (dmgStage >= 5 && (i === 13 || i === 29 || i === 0)) continue;

        const a = (i / stickCount) * Math.PI * 2;
        const nearTower = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75].some(
          (ta) => Math.abs(Math.atan2(Math.sin(a - ta), Math.cos(a - ta))) < 0.16
        );
        if (nearTower) continue;

        const r = CASTLE_RADIUS - 2;
        const lx = Math.cos(a) * r;
        const ly = Math.sin(a) * r;
        const stickR = 4.1 + (i % 2) * 0.4;

        ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
        ctx.beginPath();
        ctx.arc(lx + 1.3, ly + 1.6, stickR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = castle.hitFlash > 0.1 ? '#fef08a' : i % 2 === 0 ? '#7c481c' : '#693b16';
        ctx.strokeStyle = '#261306';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(lx, ly, stickR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Cut-wood heartwood top shifted slightly toward top-left light
        ctx.fillStyle = '#d4a366';
        ctx.beginPath();
        ctx.arc(lx - 0.6, ly - 0.6, stickR * 0.46, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4 Square Wooden Corner Watchtower Platforms (plank decks + 4 corner posts + railings)
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        const tx = Math.cos(a) * (CASTLE_RADIUS - 1);
        const ty = Math.sin(a) * (CASTLE_RADIUS - 1);
        const broken = i < (dmgStage >= 5 ? 4 : dmgStage >= 4 ? 3 : dmgStage >= 3 ? 2 : dmgStage >= 2 ? 1 : 0);
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(a + Math.PI / 4);

        // Drop shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
        ctx.fillRect(-8.5 + 2, -8.5 + 2.4, 17, 17);

        if (broken) {
          ctx.fillStyle = '#3d1d09';
          ctx.strokeStyle = '#1f0e04';
          ctx.lineWidth = 1.3;
          ctx.fillRect(-7, -7, 14, 14);
          ctx.strokeRect(-7, -7, 14, 14);
          // Splintered planks
          ctx.fillStyle = '#6b3a16';
          ctx.fillRect(-5.5, -4, 9, 2.6);
          ctx.fillRect(-2, 1.5, 7.5, 2.4);
          if (dmgStage >= 4) {
            const flick = 0.75 + 0.25 * Math.sin(time * 16 + i * 2);
            ctx.fillStyle = `rgba(249, 115, 22, ${0.82 * flick})`;
            ctx.beginPath();
            ctx.arc(0, 0, 6.2 * flick, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = `rgba(253, 224, 71, ${0.9 * flick})`;
            ctx.beginPath();
            ctx.arc(0, -0.8, 3.1 * flick, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          // Square plank deck
          ctx.fillStyle = castle.hitFlash > 0.1 ? '#fde68a' : '#8f5a28';
          ctx.strokeStyle = '#261306';
          ctx.lineWidth = 1.5;
          ctx.fillRect(-8.5, -8.5, 17, 17);
          ctx.strokeRect(-8.5, -8.5, 17, 17);

          // Plank seam lines
          ctx.strokeStyle = 'rgba(38, 19, 6, 0.55)';
          ctx.lineWidth = 0.9;
          for (let py = -4.2; py <= 4.3; py += 4.25) {
            ctx.beginPath();
            ctx.moveTo(-8, py);
            ctx.lineTo(8, py);
            ctx.stroke();
          }

          // Inner railing trim
          ctx.strokeStyle = '#c49052';
          ctx.lineWidth = 1.1;
          ctx.strokeRect(-6.5, -6.5, 13, 13);

          // 4 stout corner log posts
          const postCoords = [[-7.2, -7.2], [7.2, -7.2], [7.2, 7.2], [-7.2, 7.2]];
          for (const [px, py] of postCoords) {
            ctx.fillStyle = '#5c3415';
            ctx.strokeStyle = '#241206';
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.arc(px, py, 2.3, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#d4a366';
            ctx.beginPath();
            ctx.arc(px - 0.3, py - 0.3, 1.0, 0, Math.PI * 2);
            ctx.fill();
          }

          // Small royal-blue outpost pennant on each watchtower so faction reads clearly
          const waveFlag = Math.sin(time * 5 + i * 1.7) * 1.4;
          ctx.fillStyle = '#2563eb';
          ctx.strokeStyle = '#1e3a8a';
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(6.5, -2.4 + waveFlag);
          ctx.lineTo(5.2, 1.6 + waveFlag * 0.7);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#fbbf24';
          ctx.beginPath();
          ctx.arc(0, 0, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (castle.noSpawnFlash > 0.02) {
        ctx.save();
        ctx.strokeStyle = `rgba(248, 113, 113, ${castle.noSpawnFlash * 0.9})`;
        ctx.lineWidth = 3;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, CASTLE_RADIUS + 10 + (1 - castle.noSpawnFlash) * 14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      // AGE II (Timber Fort) & AGE III (Stone Fortress)
      const isStickAge = isTimberFortAge;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.44)';
      ctx.beginPath();
      ctx.arc(5, 7, outerWallR + 6, 0, Math.PI * 2);
      ctx.fill();

      const wallColors = isStickAge
        ? ['#6b4220', '#633c1d', '#57351a', '#4d2e17', '#422714', '#362010']
        : ['#64748b', '#5e6b7c', '#546070', '#495361', '#3f4752', '#353c46'];
      const parapetColors = isStickAge
        ? ['#925c2e', '#875329', '#784a24', '#69401f', '#59361a', '#4a2c15']
        : ['#94a3b8', '#8997ab', '#7a8799', '#687382', '#56606d', '#47505c'];

      // Fortified concentric round outer walls separated by a clear bailey ring + corner spires
      for (let layer = wallUpgrades; layer >= 1; layer--) {
        const lr = CASTLE_RADIUS + layer * 13;
        const baileyR = lr - 6;

        ctx.fillStyle = castle.hitFlash > 0.1 ? '#e2e8f0' : wallColors[dmgStage];
        ctx.strokeStyle = isStickAge ? '#2e1808' : '#1e293b';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, lr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isStickAge ? '#3b2d1f' : '#2a3545';
        ctx.strokeStyle = isStickAge ? '#2e1808' : '#1e293b';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, baileyR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const outerTeeth = 20 + layer * 4;
        for (let t = 0; t < outerTeeth; t++) {
          if (dmgStage >= 3 && (t + layer) % 5 === 0) continue;
          if (dmgStage >= 5 && (t + layer) % 3 === 0) continue;
          const ta = (t / outerTeeth) * Math.PI * 2;
          const nearSpire = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75].some(
            (sa) => Math.abs(Math.atan2(Math.sin(ta - sa), Math.cos(ta - sa))) < 0.16
          );
          if (nearSpire) continue;
          ctx.save();
          ctx.rotate(ta);
          if (isStickAge) {
            ctx.fillStyle = parapetColors[dmgStage];
            ctx.strokeStyle = '#2e1808';
            ctx.lineWidth = 0.85;
            ctx.beginPath();
            ctx.arc(lr - 2, 0, 3, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          } else {
            ctx.fillStyle = castle.hitFlash > 0.1 ? '#f1f5f9' : parapetColors[dmgStage];
            ctx.strokeStyle = '#1e293b';
            ctx.lineWidth = 0.9;
            ctx.fillRect(lr - 4.2, -2.6, 5, 5.2);
            ctx.strokeRect(lr - 4.2, -2.6, 5, 5.2);
          }
          ctx.restore();
        }

        const spireAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
        spireAngles.forEach((sa, si) => {
          const sx = Math.cos(sa) * lr;
          const sy = Math.sin(sa) * lr;
          const spireCrumbled = dmgStage >= 5 && si < 2;
          ctx.save();
          ctx.translate(sx, sy);

          ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
          ctx.beginPath();
          ctx.arc(2, 2.5, 12, 0, Math.PI * 2);
          ctx.fill();

          if (spireCrumbled) {
            ctx.fillStyle = isStickAge ? '#451a03' : '#334155';
            ctx.strokeStyle = '#0f172a';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(0, 0, 9.8, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          } else {
            ctx.fillStyle = isStickAge ? '#78350f' : '#cbd5e1';
            ctx.strokeStyle = isStickAge ? '#2e1808' : '#1e293b';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(0, 0, 11.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            const sGrad = ctx.createRadialGradient(-2.2, -2.2, 0.8, 0, 0, 8.6);
            if (isStickAge) {
              sGrad.addColorStop(0, '#c4903e');
              sGrad.addColorStop(1, '#78481c');
            } else {
              sGrad.addColorStop(0, '#60a5fa');
              sGrad.addColorStop(0.55, '#2563eb');
              sGrad.addColorStop(1, '#1e3a8a');
            }
            ctx.fillStyle = sGrad;
            ctx.strokeStyle = '#0f172a';
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.arc(0, 0, 8.6, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
            ctx.lineWidth = 0.8;
            for (let s = 0; s < 8; s++) {
              const ra = (s / 8) * Math.PI * 2;
              ctx.beginPath();
              ctx.moveTo(0, 0);
              ctx.lineTo(Math.cos(ra) * 8.6, Math.sin(ra) * 8.6);
              ctx.stroke();
            }

            ctx.fillStyle = isStickAge ? '#d97706' : '#fbbf24';
            ctx.strokeStyle = '#78350f';
            ctx.lineWidth = 0.75;
            ctx.beginPath();
            ctx.arc(0, 0, 2.3, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          ctx.restore();
        });
      }

      // Outer foundation skirt
      ctx.fillStyle = isStickAge ? '#3b2410' : '#334155';
      ctx.beginPath();
      ctx.arc(0, 0, CASTLE_RADIUS + 3, 0, Math.PI * 2);
      ctx.fill();

      // Scattered fallen splinters (Age II) or rectangular stone bricks (Age III)
      if (dmgStage >= 1) {
        const rubbleCount = dmgStage * 6;
        const rubbleColors = isStickAge
          ? ['#78350f', '#92400e', '#5c3415', '#b45309']
          : ['#475569', '#64748b', '#334155', '#788496'];
        for (let i = 0; i < rubbleCount; i++) {
          const a = i * 2.399 + 0.35;
          const r = outerWallR + 4 + (i % 4) * 3.8;
          ctx.save();
          ctx.translate(Math.cos(a) * r, Math.sin(a) * r);
          ctx.rotate(i * 1.15);
          ctx.fillStyle = rubbleColors[i % rubbleColors.length];
          ctx.strokeStyle = isStickAge ? '#2e1808' : '#1e293b';
          ctx.lineWidth = 0.7;
          const bw = isStickAge ? 5.2 + (i % 3) * 1.6 : 3.6 + (i % 3) * 1.4;
          const bh = isStickAge ? 1.8 + (i % 2) * 0.7 : 2.4 + (i % 2) * 1.1;
          ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
          ctx.strokeRect(-bw / 2, -bh / 2, bw, bh);
          ctx.restore();
        }
      }

      // Main round curtain wall
      ctx.fillStyle = castle.hitFlash > 0.1 ? '#cbd5e1' : wallColors[dmgStage];
      ctx.strokeStyle = isStickAge ? '#2e1808' : '#1e293b';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, CASTLE_RADIUS, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (isStickAge) {
        // Age II Timber Fort: Radial wooden plank rampart walkway + tightly lashed outer palisade logs + 4 N/S/E/W timber gate beams
        ctx.save();
        ctx.strokeStyle = 'rgba(42, 22, 8, 0.55)';
        ctx.lineWidth = 1.05;
        const plankCount = 48;
        for (let i = 0; i < plankCount; i++) {
          const pa = (i / plankCount) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(pa) * (CASTLE_RADIUS - 11), Math.sin(pa) * (CASTLE_RADIUS - 11));
          ctx.lineTo(Math.cos(pa) * (CASTLE_RADIUS - 2), Math.sin(pa) * (CASTLE_RADIUS - 2));
          ctx.stroke();
        }
        ctx.restore();

        // Inner & outer horizontal timber parapet rails
        ctx.strokeStyle = 'rgba(217, 170, 96, 0.6)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, CASTLE_RADIUS - 9.5, 0, Math.PI * 2);
        ctx.stroke();

        // Tightly-fitted outer palisade logs with cut-wood heartwood tops
        const logCount = 40;
        for (let i = 0; i < logCount; i++) {
          const a = (i / logCount) * Math.PI * 2;
          const nearTurret = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75].some(
            (ta) => Math.abs(Math.atan2(Math.sin(a - ta), Math.cos(a - ta))) < 0.22
          );
          if (nearTurret) continue;
          if (dmgStage >= 1 && i === 6) continue;
          if (dmgStage >= 2 && (i === 18 || i === 25)) continue;
          if (dmgStage >= 3 && (i === 2 || i === 15 || i === 30)) continue;
          if (dmgStage >= 4 && (i === 10 || i === 22 || i === 32)) continue;
          if (dmgStage >= 5 && (i === 13 || i === 27 || i === 0)) continue;

          const lx = Math.cos(a) * (CASTLE_RADIUS - 1.5);
          const ly = Math.sin(a) * (CASTLE_RADIUS - 1.5);
          ctx.fillStyle = castle.hitFlash > 0.1 ? '#fde68a' : parapetColors[dmgStage];
          ctx.strokeStyle = '#261306';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.arc(lx, ly, 4.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#d4a366';
          ctx.beginPath();
          ctx.arc(lx - 0.6, ly - 0.6, 2.0, 0, Math.PI * 2);
          ctx.fill();
        }

        // 4 N/S/E/W iron-banded timber gate/buttress frames
        for (let g = 0; g < 4; g++) {
          const ga = (g * Math.PI) / 2;
          ctx.save();
          ctx.rotate(ga);
          ctx.fillStyle = '#5c3415';
          ctx.strokeStyle = '#241206';
          ctx.lineWidth = 1.2;
          ctx.fillRect(CASTLE_RADIUS - 11.5, -6, 12.5, 12);
          ctx.strokeRect(CASTLE_RADIUS - 11.5, -6, 12.5, 12);
          // Iron reinforcement straps
          ctx.fillStyle = '#475569';
          ctx.fillRect(CASTLE_RADIUS - 10, -4.2, 9.5, 1.8);
          ctx.fillRect(CASTLE_RADIUS - 10, 2.4, 9.5, 1.8);
          ctx.restore();
        }
      } else {
        // Age III Stone Fortress: Crenellated stone merlons
        const merlonCount = 24;
        for (let i = 0; i < merlonCount; i++) {
          const a = (i / merlonCount) * Math.PI * 2;
          const nearTurret = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75].some(
            (ta) => Math.abs(Math.atan2(Math.sin(a - ta), Math.cos(a - ta))) < 0.22
          );
          if (nearTurret) continue;
          if (dmgStage >= 1 && i === 5) continue;
          if (dmgStage >= 2 && (i === 17 || i === 11)) continue;
          if (dmgStage >= 3 && (i === 23 || i === 1 || i === 13)) continue;
          if (dmgStage >= 4 && (i === 7 || i === 19 || i === 4)) continue;
          if (dmgStage >= 5 && (i === 10 || i === 16 || i === 22)) continue;

          ctx.save();
          ctx.rotate(a);
          ctx.fillStyle = castle.hitFlash > 0.1 ? '#e2e8f0' : parapetColors[dmgStage];
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 1;
          ctx.fillRect(CASTLE_RADIUS - 5.5, -3.5, 6.5, 7);
          ctx.strokeRect(CASTLE_RADIUS - 5.5, -3.5, 6.5, 7);
          ctx.restore();
        }
      }

      if (castle.noSpawnFlash > 0.02) {
        ctx.save();
        ctx.strokeStyle = `rgba(248, 113, 113, ${castle.noSpawnFlash * 0.9})`;
        ctx.lineWidth = 3;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, CASTLE_RADIUS + 10 + (1 - castle.noSpawnFlash) * 14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Inner courtyard floor
      const floorR = CASTLE_RADIUS - 11;
      const floorGrad = ctx.createRadialGradient(-8, -8, 4, 0, 0, floorR);
      if (isStickAge) {
        floorGrad.addColorStop(0, dmgStage >= 4 ? '#473626' : '#5e4934');
        floorGrad.addColorStop(1, dmgStage >= 4 ? '#2e2217' : '#3d2f21');
      } else if (dmgStage >= 4) {
        floorGrad.addColorStop(0, '#3a3432');
        floorGrad.addColorStop(1, '#262220');
      } else {
        floorGrad.addColorStop(0, '#44546a');
        floorGrad.addColorStop(1, '#2c384a');
      }
      ctx.fillStyle = floorGrad;
      ctx.strokeStyle = isStickAge ? '#2e1808' : '#1e293b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, floorR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.save();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, floorR * 0.68, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * (floorR * 0.68), Math.sin(a) * (floorR * 0.68));
        ctx.lineTo(Math.cos(a) * floorR, Math.sin(a) * floorR);
        ctx.stroke();
      }
      ctx.restore();

      // Wall cracks scaling across damage stages 1..5
      if (dmgStage >= 1) {
        const crackAngles = [0.2, 1.9, 3.6, 5.1, 0.95, 2.75, 4.4, 5.85, 1.45, 3.15];
        const crackCount = Math.min(crackAngles.length, dmgStage * 2);
        ctx.strokeStyle = isStickAge ? 'rgba(30, 14, 4, 0.85)' : 'rgba(15, 23, 42, 0.85)';
        ctx.lineWidth = dmgStage >= 4 ? 2.4 : dmgStage >= 2 ? 1.9 : 1.4;
        for (let i = 0; i < crackCount; i++) {
          const a = crackAngles[i];
          const r1 = CASTLE_RADIUS;
          const r2 = CASTLE_RADIUS - (7 + dmgStage * 2);
          const midA = a + (i % 2 === 0 ? 0.08 : -0.08);
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
          ctx.lineTo(Math.cos(midA) * ((r1 + r2) / 2), Math.sin(midA) * ((r1 + r2) / 2));
          ctx.lineTo(Math.cos(a - 0.04) * r2, Math.sin(a - 0.04) * r2);
          ctx.stroke();
        }
      }

      // 4 Corner Watchtower Spires (Age II timber & thatch -> Age III stone & royal-blue slate)
      const turretOffset = CASTLE_RADIUS - 1;
      const crumbledCount = dmgStage >= 5 ? 4 : dmgStage === 4 ? 3 : dmgStage === 3 ? 2 : dmgStage === 2 ? 1 : 0;
      const baseTurretR = isStickAge ? 15.5 : 19;
      const roofTurretR = isStickAge ? 12 : 15;

      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        const tx = Math.cos(a) * turretOffset;
        const ty = Math.sin(a) * turretOffset;
        const isCrumbled = i < crumbledCount;

        ctx.save();
        ctx.translate(tx, ty);

        ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
        ctx.beginPath();
        ctx.arc(3, 3.8, baseTurretR + 1.5, 0, Math.PI * 2);
        ctx.fill();

        if (isCrumbled) {
          ctx.fillStyle = isStickAge ? '#451a03' : '#334155';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(0, 0, baseTurretR - 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = isStickAge ? '#78350f' : '#475569';
          ctx.fillRect(-7, -4, 5.5, 5.2);
          ctx.fillRect(1.5, 1, 5.5, 4.6);

          if (dmgStage >= 4) {
            const flick = 0.75 + 0.25 * Math.sin(time * 16 + i * 2);
            ctx.fillStyle = `rgba(249, 115, 22, ${0.85 * flick})`;
            ctx.beginPath();
            ctx.arc(0, 0, 8.5 * flick, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = `rgba(253, 224, 71, ${0.9 * flick})`;
            ctx.beginPath();
            ctx.arc(0, -1, 4.2 * flick, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (isStickAge) {
          // Age II Square Hipped-Roof Timber Watchtower (4-facet shingled wooden roof + corner log posts + blue crest)
          const half = 13.5;
          ctx.fillStyle = '#5c3415';
          ctx.strokeStyle = '#241206';
          ctx.lineWidth = 1.8;
          ctx.fillRect(-half, -half, half * 2, half * 2);
          ctx.strokeRect(-half, -half, half * 2, half * 2);

          // 4-sided pitched cedar-shingle roof facets (top-left lit, bottom-right shaded)
          const rHalf = 11.2;
          const facets = [
            { pts: [[-rHalf, -rHalf], [rHalf, -rHalf], [0, 0]], color: '#c4893e' }, // top (lit)
            { pts: [[-rHalf, -rHalf], [-rHalf, rHalf], [0, 0]], color: '#a86e2b' }, // left (warm)
            { pts: [[rHalf, -rHalf], [rHalf, rHalf], [0, 0]], color: '#7d4d1b' },   // right (shaded)
            { pts: [[-rHalf, rHalf], [rHalf, rHalf], [0, 0]], color: '#5c3611' },   // bottom (deep shadow)
          ];
          for (const f of facets) {
            ctx.fillStyle = f.color;
            ctx.strokeStyle = '#2e1808';
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.moveTo(f.pts[0][0], f.pts[0][1]);
            ctx.lineTo(f.pts[1][0], f.pts[1][1]);
            ctx.lineTo(f.pts[2][0], f.pts[2][1]);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }

          // Subtle wooden shingle course lines
          ctx.strokeStyle = 'rgba(38, 19, 6, 0.35)';
          ctx.lineWidth = 0.8;
          ctx.strokeRect(-rHalf * 0.62, -rHalf * 0.62, rHalf * 1.24, rHalf * 1.24);

          // 4 protruding corner timber posts
          for (const [px, py] of [[-half + 1, -half + 1], [half - 1, -half + 1], [half - 1, half - 1], [-half + 1, half - 1]]) {
            ctx.fillStyle = '#4a280e';
            ctx.strokeStyle = '#1f0e04';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.arc(px, py, 2.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }

          // Blue faction banner crest + brass finial at roof peak
          ctx.fillStyle = '#2563eb';
          ctx.strokeStyle = '#1e3a8a';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#fbbf24';
          ctx.beginPath();
          ctx.arc(0, 0, 1.5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = isStickAge ? '#78350f' : dmgStage >= 2 ? '#94a3b8' : '#cbd5e1';
          ctx.strokeStyle = isStickAge ? '#2e1808' : '#1e293b';
          ctx.lineWidth = 2.1;
          ctx.beginPath();
          ctx.arc(0, 0, baseTurretR, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          const roofGrad = ctx.createRadialGradient(-4, -4, 1.5, 0, 0, roofTurretR);
          if (isStickAge) {
            roofGrad.addColorStop(0, '#d4a24c');
            roofGrad.addColorStop(0.6, '#9c6a24');
            roofGrad.addColorStop(1, '#5e3c12');
          } else {
            roofGrad.addColorStop(0, '#60a5fa');
            roofGrad.addColorStop(0.55, '#2563eb');
            roofGrad.addColorStop(1, '#1e3a8a');
          }
          ctx.fillStyle = roofGrad;
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(0, 0, roofTurretR, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.strokeStyle = 'rgba(15, 23, 42, 0.38)';
          ctx.lineWidth = 1;
          for (let s = 0; s < 8; s++) {
            const sa = (s / 8) * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(sa) * roofTurretR, Math.sin(sa) * roofTurretR);
            ctx.stroke();
          }

          ctx.fillStyle = isStickAge ? '#78350f' : '#fbbf24';
          ctx.strokeStyle = isStickAge ? '#2e1808' : '#78350f';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(0, 0, isStickAge ? 2.4 : 3.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Diegetic Royal War-Map Table inside upper keep courtyard (Master Tactician perk)
    if (activePerks.counter_mastery) {
      ctx.save();
      ctx.translate(0, -42);
      const popLeft = perkPopTimers.counter_mastery || 0;
      const bounce = popLeft > 0 ? 1 + Math.sin((1 - popLeft / 0.3) * Math.PI) * 0.25 : 1;
      ctx.scale(bounce, bounce);
      // Warm map-lantern glow
      ctx.fillStyle = 'rgba(253, 224, 71, 0.2)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 17, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      // Oak war table + parchment map
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.2;
      ctx.fillRect(-11, -5.5, 22, 11);
      ctx.strokeRect(-11, -5.5, 22, 11);
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(-9, -4, 18, 8);
      // Tactical lines & pins
      ctx.strokeStyle = 'rgba(180, 83, 9, 0.45)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-7, 1);
      ctx.quadraticCurveTo(0, -2.5, 7, 1.5);
      ctx.stroke();
      ctx.fillStyle = '#2563eb';
      ctx.beginPath();
      ctx.arc(-4, 0.5, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(4, -0.8, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(0, 1.5, 1.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Diegetic Unit Selector Slots inside the Keep (Actual Unit Art + Key + Selection Highlight)
    for (const slot of KEEP_SLOTS) {
      const spec = UNIT_TYPES[slot.type];
      const isSelected = selectedUnit === slot.type;
      const canAfford = gold >= spec.cost;

      ctx.save();
      ctx.translate(slot.ox, slot.oy);

      if (isSelected) {
        const outOfGoldFlash = !canAfford && castle.goldFlash > 0.05;
        ctx.shadowColor = outOfGoldFlash ? '#ef4444' : spec.playerColor;
        ctx.shadowBlur = outOfGoldFlash ? 16 : 12;
        ctx.fillStyle = outOfGoldFlash ? 'rgba(239, 68, 68, 0.35)' : 'rgba(56, 189, 248, 0.28)';
        ctx.strokeStyle = outOfGoldFlash ? '#f87171' : '#38bdf8';
        ctx.lineWidth = 2.8;
      } else {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
        ctx.lineWidth = 1.5;
      }

      ctx.beginPath();
      ctx.arc(0, 0, slot.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Pulsing golden ring around the required counter slot during Wave 1 tutorial pause
      if (tutorialPause && tutorialPause.active && tutorialPause.requiredType === slot.type) {
        const pulse = 0.65 + 0.35 * Math.sin(time * 7);
        ctx.strokeStyle = `rgba(250, 204, 21, ${pulse})`;
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(0, 0, slot.r + 3.5 + (1 - pulse) * 2.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Render the actual unit shape centered cleanly inside the keep selector slot
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, slot.r - 1.5, 0, Math.PI * 2);
      ctx.clip();
      ctx.globalAlpha = canAfford ? 1.0 : 0.38;
      const offX = slot.type === 'melee' ? -3.5 : slot.type === 'cavalry' ? -1 : 0;
      const offY = slot.type === 'melee' ? 2 : 0.5;
      ctx.translate(offX, offY);
      ctx.rotate(-0.52);
      const spriteScale = slot.type === 'cavalry' ? 0.5 : slot.type === 'melee' ? 0.68 : 0.85;
      ctx.scale(spriteScale, spriteScale);
      drawUnitSprite(slot.type, 'player', spec.radius, 0);
      ctx.restore();

      ctx.globalAlpha = 1.0;
      ctx.fillStyle = isSelected ? '#38bdf8' : '#0f172a';
      ctx.strokeStyle = isSelected ? '#e0f2fe' : 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(-slot.r * 0.72, -slot.r * 0.72, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isSelected ? '#0f172a' : '#e2e8f0';
      ctx.font = '800 9px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(slot.key, -slot.r * 0.72, -slot.r * 0.72 + 0.5);

      ctx.restore();
    }

    // Diegetic Gold Pile underneath 1, 2, 3 (1 coin = 1 gold = 1 troop)
    drawGoldPile();

    ctx.restore();
  }

  // Shared crisp custom vector artwork for every perk (miniature detailed camp props)
  function drawPerkArt(perkId) {
    if (perkId === 'archer_power') {
      // Bodkin Arrows — Detailed archery bullseye stand + fletched arrows + tiny quiver
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, 1);
      ctx.lineTo(-5, 8.5);
      ctx.moveTo(0, 1);
      ctx.lineTo(5, 8.5);
      ctx.stroke();

      // Straw backing rim
      ctx.fillStyle = '#d97706';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, -0.5, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Concentric target rings
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(0, -0.5, 5.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(0, -0.5, 3.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(0, -0.5, 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(0, -0.5, 1.0, 0, Math.PI * 2);
      ctx.fill();

      // 2 fletched arrows stuck in the bullseye
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(0, -0.5);
      ctx.lineTo(6.2, -5.5);
      ctx.moveTo(-1.8, 1.2);
      ctx.lineTo(3.5, -3.5);
      ctx.stroke();
      // White fletching feathers
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(5.2, -4.7);
      ctx.lineTo(6.6, -3.8);
      ctx.moveTo(5.2, -4.7);
      ctx.lineTo(5.2, -6.4);
      ctx.stroke();
    } else if (perkId === 'volley_drills') {
      // Relentless Drills — Oak stand + crossed steel blades with fullers, gold crossguards & pommels
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1;
      ctx.fillRect(-6.5, 4, 13, 3.2);
      ctx.strokeRect(-6.5, 4, 13, 3.2);

      // Crossed polished blades
      ctx.strokeStyle = '#f1f5f9';
      ctx.lineWidth = 2.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-5.5, 4);
      ctx.lineTo(5.8, -7.8);
      ctx.moveTo(5.5, 4);
      ctx.lineTo(-5.8, -7.8);
      ctx.stroke();

      // Subtle steel spine shadow
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-4, 2.5);
      ctx.lineTo(4.5, -6.4);
      ctx.moveTo(4, 2.5);
      ctx.lineTo(-4.5, -6.4);
      ctx.stroke();

      // Golden crossguards & pommel studs
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-6.8, 1);
      ctx.lineTo(-2.6, 5);
      ctx.moveTo(6.8, 1);
      ctx.lineTo(2.6, 5);
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(-6.2, 4.8, 1.3, 0, Math.PI * 2);
      ctx.arc(6.2, 4.8, 1.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (perkId === 'melee_power') {
      // Sharpened Spears — Timber rack with twin steel pikes & heraldic kite shield
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1;
      ctx.fillRect(-8, 1.5, 16, 3.6);
      ctx.strokeRect(-8, 1.5, 16, 3.6);
      [-5.2, 5.2].forEach((sx) => {
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(sx, 7);
        ctx.lineTo(sx, -5.5);
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(sx, -9.8);
        ctx.lineTo(sx - 2, -5);
        ctx.lineTo(sx + 2, -5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      });
      // Royal blue kite shield with silver trim & gold chevron
      ctx.fillStyle = '#2563eb';
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(0, -5.8);
      ctx.lineTo(4.8, -3);
      ctx.lineTo(3.8, 2.8);
      ctx.lineTo(0, 6.6);
      ctx.lineTo(-3.8, 2.8);
      ctx.lineTo(-4.8, -3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-2.4, 0.4);
      ctx.lineTo(0, -2.2);
      ctx.lineTo(2.4, 0.4);
      ctx.stroke();
    } else if (perkId === 'cavalry_power') {
      // Heavy Barding — Detailed golden hay bale with straw texture & twine bindings
      ctx.fillStyle = '#eab308';
      ctx.strokeStyle = '#854d0e';
      ctx.lineWidth = 1.2;
      ctx.fillRect(-7, -4, 14, 8.5);
      ctx.strokeRect(-7, -4, 14, 8.5);
      // Warm straw texture lines
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-5.5, -2);
      ctx.lineTo(-3.5, -1.2);
      ctx.moveTo(-1, 1.8);
      ctx.lineTo(1.5, 2.6);
      ctx.moveTo(3.5, -1.8);
      ctx.lineTo(5.8, -0.8);
      ctx.moveTo(-5, 2.4);
      ctx.lineTo(-2.8, 1.6);
      ctx.stroke();
      // Twin binding ropes
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-3, -4);
      ctx.lineTo(-3, 4.5);
      ctx.moveTo(3, -4);
      ctx.lineTo(3, 4.5);
      ctx.stroke();
    } else if (perkId === 'counter_mastery') {
      // Master Tactician — Oak war table with detailed parchment map, river & tactical pins
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.2;
      ctx.fillRect(-8, -5, 16, 10.5);
      ctx.strokeRect(-8, -5, 16, 10.5);
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(-6.2, -3.5, 12.4, 7.6);
      // Subtle map terrain line
      ctx.strokeStyle = 'rgba(180, 83, 9, 0.45)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-5, 1.5);
      ctx.quadraticCurveTo(0, -1.5, 5, 1);
      ctx.stroke();
      // Tiny tactical pins with highlights
      ctx.fillStyle = '#2563eb';
      ctx.beginPath();
      ctx.arc(-2.6, 0.5, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(2.6, -0.6, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(0, 1.6, 1.1, 0, Math.PI * 2);
      ctx.fill();
    } else if (perkId === 'forged_armor') {
      // Forged Armor — Oak stump base + beveled iron anvil + glowing ember horseshoe
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1;
      ctx.fillRect(-5.5, 2.5, 11, 4.2);
      ctx.strokeRect(-5.5, 2.5, 11, 4.2);

      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-7.5, -3.2);
      ctx.lineTo(6.5, -3.2);
      ctx.lineTo(9.5, -0.5);
      ctx.lineTo(4.5, 2.5);
      ctx.lineTo(5.5, 4.5);
      ctx.lineTo(-5.5, 4.5);
      ctx.lineTo(-4.5, 2.5);
      ctx.lineTo(-7.5, 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Metallic top bevel
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-5, -2.4, 9.5, 1.6);
      // Tiny hot-forged orange spark glint on anvil face
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(-1, -3.5, 1.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (perkId === 'swift_muster') {
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1;
      ctx.fillRect(-6, -8, 12, 2.4);
      ctx.strokeRect(-6, -8, 12, 2.4);
      ctx.fillRect(-6, 5.6, 12, 2.4);
      ctx.strokeRect(-6, 5.6, 12, 2.4);
      ctx.fillStyle = 'rgba(224, 242, 254, 0.85)';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-4.5, -5.6);
      ctx.lineTo(4.5, -5.6);
      ctx.lineTo(0.8, 0);
      ctx.lineTo(4.5, 5.6);
      ctx.lineTo(-4.5, 5.6);
      ctx.lineTo(-0.8, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      const sandLevel = (time * 0.5) % 1;
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(-3.6 * (1 - sandLevel), -5 + sandLevel * 4.4);
      ctx.lineTo(3.6 * (1 - sandLevel), -5 + sandLevel * 4.4);
      ctx.lineTo(0, -0.4);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-3.8, 5);
      ctx.lineTo(3.8, 5);
      ctx.lineTo(0, 5 - sandLevel * 3.6);
      ctx.closePath();
      ctx.fill();
    } else if (perkId === 'war_drums') {
      // War Drums — Pulsing crimson & gold drum with rim lacing & crossed drumsticks
      const beat = 1 + 0.1 * Math.abs(Math.sin(time * 6));
      ctx.fillStyle = '#dc2626';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, 6.4 * beat, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fef3c7';
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(0, 0, 4.3 * beat, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Tiny crossed wooden drumsticks resting on drumhead
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-3.2, -3.2);
      ctx.lineTo(3.2, 2.2);
      ctx.moveTo(3.2, -3.2);
      ctx.lineTo(-3.2, 2.2);
      ctx.stroke();
    } else if (perkId === 'castle_repair') {
      // Stonework & Repair — Hewn beveled ashlar stone blocks
      ctx.fillStyle = '#94a3b8';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.1;
      ctx.fillRect(-7, 0.5, 7, 5.5);
      ctx.strokeRect(-7, 0.5, 7, 5.5);
      ctx.fillRect(0, 0.5, 7, 5.5);
      ctx.strokeRect(0, 0.5, 7, 5.5);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-3.8, -4.5, 7.6, 5);
      ctx.strokeRect(-3.8, -4.5, 7.6, 5);
      // Top bevel highlight
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(-3.2, -3.9, 6.4, 1.2);
    } else if (perkId === 'tax_collectors') {
      // Royal Treasury — Iron-banded oak treasure chest overflowing with gold coins
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.3;
      ctx.fillRect(-7, -2.5, 14, 8.5);
      ctx.strokeRect(-7, -2.5, 14, 8.5);
      // Gleaming coin mound
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(-3, -1.8, 2.1, 0, Math.PI * 2);
      ctx.arc(0, -2.4, 2.3, 0, Math.PI * 2);
      ctx.arc(3, -1.8, 2.1, 0, Math.PI * 2);
      ctx.fill();
      // Golden lock clasp
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-1.5, 0.5, 3, 2.6);
    } else if (perkId === 'quartermaster') {
      // Quartermaster — Braced wooden supply crate + iron-hooped barrel
      ctx.fillStyle = '#b45309';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.1;
      ctx.fillRect(-8, -4, 8, 8);
      ctx.strokeRect(-8, -4, 8, 8);
      // Diagonal crate brace
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-7.5, -3.5);
      ctx.lineTo(-0.5, 3.5);
      ctx.stroke();
      // Oak barrel beside crate with steel hoop
      ctx.fillStyle = '#92400e';
      ctx.strokeStyle = '#451a03';
      ctx.beginPath();
      ctx.arc(4.5, 0, 4.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(4.5, 0, 2.8, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Subtle living environmental ground vignette drawn around each placed perk on the castle grounds
  function drawPerkEnvironment(perkId) {
    if (perkId === 'archer_power') {
      // Trampled archery range patch + leather quiver + stray arrow in grass
      ctx.fillStyle = 'rgba(120, 96, 62, 0.34)';
      ctx.beginPath();
      ctx.ellipse(0, 3, 16, 11, -0.2, 0, Math.PI * 2);
      ctx.fill();
      // Tiny leather quiver beside stand
      ctx.fillStyle = '#7c2d12';
      ctx.strokeStyle = '#431407';
      ctx.lineWidth = 0.8;
      ctx.fillRect(-11, 0, 3.2, 6);
      ctx.strokeRect(-11, 0, 3.2, 6);
      // Stray arrow stuck in grass nearby
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(9, 5);
      ctx.lineTo(13, 1);
      ctx.stroke();
    } else if (perkId === 'volley_drills') {
      // Sandy sparring yard ring + practice dummy post
      ctx.fillStyle = 'rgba(180, 148, 96, 0.32)';
      ctx.strokeStyle = 'rgba(120, 96, 62, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, 2, 16, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Tiny wooden sparring post
      ctx.fillStyle = '#78350f';
      ctx.fillRect(10, -5, 2.4, 9);
      ctx.fillRect(7.5, -3, 7.4, 2);
    } else if (perkId === 'melee_power') {
      // Cobblestone armory pad + spinning whetstone wheel
      ctx.fillStyle = 'rgba(71, 85, 105, 0.4)';
      ctx.beginPath();
      ctx.ellipse(0, 2, 16, 11, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(-11, 3, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Occasional whetstone glint
      if (Math.sin(time * 9) > 0.65) {
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(-10, 0.5, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (perkId === 'cavalry_power') {
      // Straw-strewn paddock + wooden fence posts + tiny water trough
      ctx.fillStyle = 'rgba(133, 94, 48, 0.36)';
      ctx.beginPath();
      ctx.ellipse(0, 2, 17, 12, 0.15, 0, Math.PI * 2);
      ctx.fill();
      // Scattered golden straw wisps
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(-12, 6);
      ctx.lineTo(-8, 7.5);
      ctx.moveTo(8, -5);
      ctx.lineTo(12, -3.5);
      ctx.moveTo(6, 7);
      ctx.lineTo(10, 6);
      ctx.stroke();
      // Tiny water trough
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-13, -5, 6, 3.5);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-12, -4.2, 4, 1.9);
    } else if (perkId === 'counter_mastery') {
      // Command ground mat + fluttering blue & gold pennant + warm lantern glow
      ctx.fillStyle = 'rgba(30, 58, 138, 0.24)';
      ctx.beginPath();
      ctx.ellipse(0, 2, 16, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      // Tiny fluttering banner flag on pole
      const waveFlag = Math.sin(time * 6) * 1.4;
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(11, 6);
      ctx.lineTo(11, -8);
      ctx.stroke();
      ctx.fillStyle = '#2563eb';
      ctx.beginPath();
      ctx.moveTo(11, -8);
      ctx.lineTo(17, -6 + waveFlag);
      ctx.lineTo(11, -3.5);
      ctx.closePath();
      ctx.fill();
      // Warm glowing lantern on table corner
      ctx.fillStyle = 'rgba(253, 224, 71, 0.35)';
      ctx.beginPath();
      ctx.arc(-10, -4, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(-10, -4, 1.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (perkId === 'forged_armor') {
      // Charred smithy cinder pad + glowing mini brick forge hearth + quench bucket
      ctx.fillStyle = 'rgba(30, 41, 59, 0.48)';
      ctx.beginPath();
      ctx.ellipse(0, 2, 17, 12, -0.1, 0, Math.PI * 2);
      ctx.fill();
      // Mini brick hearth with flickering orange coals
      const coal = 0.72 + 0.28 * Math.sin(time * 12);
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.9;
      ctx.fillRect(-14, -5, 6.5, 6.5);
      ctx.strokeRect(-14, -5, 6.5, 6.5);
      ctx.fillStyle = `rgba(249, 115, 22, ${coal})`;
      ctx.beginPath();
      ctx.arc(-10.8, -1.8, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(253, 224, 71, ${coal})`;
      ctx.beginPath();
      ctx.arc(-10.8, -1.8, 1.1, 0, Math.PI * 2);
      ctx.fill();
      // Quench water bucket
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.arc(11.5, 3, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(11.5, 3, 1.7, 0, Math.PI * 2);
      ctx.fill();
    } else if (perkId === 'war_drums') {
      // Ceremonial stone circle + rippling soundwave ring + twin red war pennants
      ctx.fillStyle = 'rgba(127, 29, 29, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 1, 14, 0, Math.PI * 2);
      ctx.fill();
      const waveR = 9 + ((time * 16) % 10);
      const waveA = Math.max(0, 1 - (waveR - 9) / 10) * 0.45;
      ctx.strokeStyle = `rgba(251, 191, 36, ${waveA})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, waveR, 0, Math.PI * 2);
      ctx.stroke();
      // Tiny crimson pennant beside drum
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-11, 5);
      ctx.lineTo(-11, -7);
      ctx.stroke();
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(-11, -7);
      ctx.lineTo(-6, -5 + Math.sin(time * 7) * 1.1);
      ctx.lineTo(-11, -3);
      ctx.closePath();
      ctx.fill();
    } else if (perkId === 'castle_repair') {
      // Pale quarry dust patch + timber plank + scattered chiseled stone chips
      ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 2, 16, 11, 0.2, 0, Math.PI * 2);
      ctx.fill();
      // Timber scaffold plank
      ctx.fillStyle = '#92400e';
      ctx.fillRect(-13, 4.5, 9, 2.2);
      // Chiseled stone chips
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(9, -3, 2.6, 2);
      ctx.fillRect(11, 3, 2.2, 1.8);
      ctx.fillRect(-10, -5, 2.2, 1.8);
    } else if (perkId === 'tax_collectors') {
      // Royal crimson rug under the chest + spilled glinting gold coins on the grass
      ctx.fillStyle = 'rgba(153, 27, 27, 0.45)';
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
      ctx.lineWidth = 0.9;
      ctx.fillRect(-12, -6, 24, 15);
      ctx.strokeRect(-12, -6, 24, 15);
      // Stray gold coins glinting nearby
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(-10, 7, 1.5, 0, Math.PI * 2);
      ctx.arc(10.5, -4, 1.4, 0, Math.PI * 2);
      ctx.arc(11.5, 6, 1.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (perkId === 'quartermaster') {
      // Packed dirt supply pad + stacked flour sacks + coiled rope
      ctx.fillStyle = 'rgba(120, 96, 62, 0.34)';
      ctx.beginPath();
      ctx.ellipse(0, 2, 17, 12, -0.15, 0, Math.PI * 2);
      ctx.fill();
      // Twin little grain sacks
      ctx.fillStyle = '#d6d3d1';
      ctx.strokeStyle = '#78716c';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.ellipse(-11, 3, 3.2, 2.3, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-9.5, -0.5, 2.8, 2.1, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Coiled rope ring
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(11, 4, 2.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Helper: feathered organic ground patch + worn dirt footpath connecting a structure to the castle
  function drawOrganicGroundBlend(rx, ry, radiusX, radiusY, rotAngle, innerColor, midColor) {
    // 1. Subtle worn footpath linking the castle wall out to this site
    const pathAngle = Math.atan2(ry - centerY, rx - centerX);
    const startR = CASTLE_RADIUS + Math.min(3, activePerks.castle_repair || 0) * 13 - 2;
    const endR = Math.hypot(rx - centerX, ry - centerY) - 12;
    if (endR > startR) {
      ctx.save();
      ctx.strokeStyle = 'rgba(104, 94, 68, 0.15)';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(centerX + Math.cos(pathAngle) * startR, centerY + Math.sin(pathAngle) * startR);
      const midR = (startR + endR) * 0.5;
      const curveOff = Math.sin(pathAngle * 3) * 0.08;
      ctx.quadraticCurveTo(
        centerX + Math.cos(pathAngle + curveOff) * midR,
        centerY + Math.sin(pathAngle + curveOff) * midR,
        centerX + Math.cos(pathAngle) * endR,
        centerY + Math.sin(pathAngle) * endR
      );
      ctx.stroke();

      ctx.strokeStyle = 'rgba(122, 110, 78, 0.12)';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.restore();
    }

    // 2. Softly feathered radial earth blend (zero hard box edges!)
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(rotAngle);
    ctx.scale(1, radiusY / Math.max(1, radiusX));
    const g = ctx.createRadialGradient(0, 0, radiusX * 0.15, 0, 0, radiusX);
    g.addColorStop(0, innerColor);
    g.addColorStop(0.58, midColor);
    g.addColorStop(1, 'rgba(54, 77, 50, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, radiusX, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Helper: tiny meadow grass tufts & pebbles tucked around structure edges so they sit IN the grass
  function drawEdgeTufts(points) {
    ctx.save();
    ctx.strokeStyle = 'rgba(120, 178, 96, 0.42)';
    ctx.lineWidth = 1.2;
    ctx.lineCap = 'round';
    for (const [tx, ty] of points) {
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx - 2.2, ty - 3.8);
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx + 2.0, ty - 3.4);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 1. ARCHERY RANGE — Feathered earthen shooting lane tucked into the meadow with timber awning & straw berm
  function drawArcheryRange() {
    const angle = PERK_ANGLES.archer_power;
    const baseDist = getCastlePropRadius() + 44;
    const rx = centerX + Math.cos(angle) * baseDist;
    const ry = centerY + Math.sin(angle) * baseDist;
    const popLeft = perkPopTimers.archer_power || 0;
    const bounce = popLeft > 0 ? 1 + Math.sin((1 - popLeft / 0.3) * Math.PI) * 0.12 : 1;

    drawOrganicGroundBlend(rx, ry, 52, 30, angle, 'rgba(122, 104, 68, 0.42)', 'rgba(98, 92, 58, 0.22)');

    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(angle);
    ctx.scale(bounce, bounce);

    const len = 70;
    const halfL = len / 2;
    const halfW = 21;

    // Subtle worn foot-trampled shooting lanes (soft, no hard rectangle)
    [-11, 0, 11].forEach((ly) => {
      ctx.strokeStyle = 'rgba(146, 126, 86, 0.22)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-halfL + 6, ly);
      ctx.lineTo(halfL - 8, ly);
      ctx.stroke();
    });

    // Natural timber stake & slack rope boundaries
    [-halfW, halfW].forEach((fy) => {
      ctx.strokeStyle = 'rgba(168, 134, 86, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-halfL + 5, fy);
      ctx.lineTo(halfL - 5, fy);
      ctx.stroke();
      ctx.fillStyle = '#6b4220';
      ctx.strokeStyle = '#3b1f0b';
      ctx.lineWidth = 0.8;
      [-halfL + 5, -10, 10, halfL - 5].forEach((px) => {
        ctx.beginPath();
        ctx.arc(px, fy, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
    });

    // Timber firing shelter with weathered cedar/slate pitched roof & soft drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.roundRect(-halfL - 2, -halfW + 4, 11, (halfW - 4) * 2 + 2, 2);
    ctx.fill();
    ctx.fillStyle = '#5c4028';
    ctx.strokeStyle = '#291a0e';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(-halfL - 4, -halfW + 3, 9.5, (halfW - 3) * 2, 2);
    ctx.fill();
    ctx.stroke();
    // Roof ridge line
    ctx.strokeStyle = '#8b6340';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-halfL + 0.8, -halfW + 4);
    ctx.lineTo(-halfL + 0.8, halfW - 4);
    ctx.stroke();

    // Small arrow barrel beside firing line
    ctx.fillStyle = '#78350f';
    ctx.strokeStyle = '#3b1f0b';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(-halfL + 8, 2, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Grassy earthen backstop berm behind the targets (blends into meadow)
    ctx.fillStyle = 'rgba(42, 62, 38, 0.78)';
    ctx.beginPath();
    ctx.ellipse(halfL + 4, 0, 8, halfW + 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#b4832c';
    ctx.strokeStyle = '#6b4714';
    ctx.lineWidth = 1;
    [-11, 0, 11].forEach((sy) => {
      ctx.fillRect(halfL - 1, sy - 4.8, 6.5, 9.6);
      ctx.strokeRect(halfL - 1, sy - 4.8, 6.5, 9.6);
    });

    // 3 Archery straw targets
    const targetYs = [-11, 0, 11];
    targetYs.forEach((ty, ti) => {
      ctx.save();
      ctx.translate(halfL - 6, ty);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath();
      ctx.ellipse(2, 2, 4.5, 5.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c4902e';
      ctx.strokeStyle = '#6b4714';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.ellipse(0, 0, 4.0, 5.0, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f1f5f9';
      ctx.beginPath();
      ctx.ellipse(-0.5, 0, 2.9, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.ellipse(-0.7, 0, 1.8, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.ellipse(-0.9, 0, 0.8, 1.1, 0, 0, Math.PI * 2);
      ctx.fill();
      // Stuck practice arrows
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-0.8, ti === 1 ? -0.4 : 0.5);
      ctx.lineTo(-6.5, ti === 1 ? -1.8 : 1.5);
      ctx.stroke();
      ctx.restore();
    });

    // Ambient practice arrow flying down the range
    const cycle = (time * 0.42) % 1;
    if (cycle < 0.24) {
      const t = cycle / 0.24;
      const ay = targetYs[Math.floor(time * 0.42) % 3];
      const ax = -halfL + 9 + t * (len - 17);
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(ax - 6, ay);
      ctx.lineTo(ax + 3, ay);
      ctx.stroke();
    }

    drawEdgeTufts([[-halfL - 6, -halfW + 1], [halfL + 9, -12], [halfL + 10, 8], [2, halfW + 4]]);
    ctx.restore();
  }

  // 2. CAVALRY STABLES & PADDOCK — Soft muddy-grass paddock with thatched stable, grazing horse & trough
  function drawCavalryStables() {
    const angle = PERK_ANGLES.cavalry_power;
    const baseDist = getCastlePropRadius() + 44;
    const rx = centerX + Math.cos(angle) * baseDist;
    const ry = centerY + Math.sin(angle) * baseDist;
    const popLeft = perkPopTimers.cavalry_power || 0;
    const bounce = popLeft > 0 ? 1 + Math.sin((1 - popLeft / 0.3) * Math.PI) * 0.12 : 1;

    drawOrganicGroundBlend(rx, ry, 46, 36, angle, 'rgba(112, 86, 52, 0.44)', 'rgba(84, 78, 48, 0.2)');

    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(angle);
    ctx.scale(bounce, bounce);

    // Organic polygonal timber fence around the paddock
    const fencePts = [
      [-14, -20], [10, -22], [28, -14], [30, 6], [20, 21], [-6, 22], [-14, 16],
    ];
    ctx.strokeStyle = '#7c4a21';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    fencePts.forEach(([fx, fy], i) => (i === 0 ? ctx.moveTo(fx, fy) : ctx.lineTo(fx, fy)));
    ctx.stroke();
    ctx.fillStyle = '#5c3415';
    ctx.strokeStyle = '#2e1808';
    ctx.lineWidth = 0.8;
    fencePts.forEach(([fx, fy]) => {
      ctx.beginPath();
      ctx.arc(fx, fy, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    // Weathered timber-and-thatch stable barn with directional shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.beginPath();
    ctx.roundRect(-30, -17, 19, 36, 3);
    ctx.fill();
    ctx.fillStyle = '#8b5e2e';
    ctx.strokeStyle = '#3b240c';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-32, -19, 18, 36, 3);
    ctx.fill();
    ctx.stroke();
    // Pitched thatch ridge + subtle thatch texture lines
    ctx.strokeStyle = '#c4903e';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-23, -18);
    ctx.lineTo(-23, 16);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(59, 36, 12, 0.35)';
    ctx.lineWidth = 0.8;
    for (let y = -13; y <= 12; y += 5) {
      ctx.beginPath();
      ctx.moveTo(-31, y);
      ctx.lineTo(-15, y);
      ctx.stroke();
    }

    // Grazing brown warhorse inside the paddock! (gently swaying head)
    const sway = Math.sin(time * 2.2) * 0.08;
    ctx.save();
    ctx.translate(6, -3);
    ctx.rotate(0.45 + sway);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.ellipse(1.5, 2, 9, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7c4a21';
    ctx.strokeStyle = '#291709';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-7, -3.6, 13, 7.2, 3.6);
    ctx.fill();
    ctx.stroke();
    // Horse head
    ctx.beginPath();
    ctx.ellipse(7.2, 0, 3.2, 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Small hay bale & wooden water trough
    ctx.fillStyle = '#ca9a24';
    ctx.strokeStyle = '#6b4c0e';
    ctx.lineWidth = 0.9;
    ctx.fillRect(14, -15, 9, 6);
    ctx.strokeRect(14, -15, 9, 6);

    ctx.fillStyle = '#5c3415';
    ctx.strokeStyle = '#291709';
    ctx.lineWidth = 0.9;
    ctx.fillRect(0, 12, 14, 5.2);
    ctx.strokeRect(0, 12, 14, 5.2);
    ctx.fillStyle = '#4f7d8c';
    ctx.fillRect(1.4, 13.3, 11.2, 2.6);

    drawEdgeTufts([[-34, -10], [26, -18], [26, 15], [-16, 23]]);
    ctx.restore();
  }

  // 3. WAR DRUM STAGE — Weathered circular stone plinth blended with grass, twin flickering braziers & battle drum
  function drawWarDrumStage() {
    const angle = PERK_ANGLES.war_drums;
    const baseDist = getCastlePropRadius() + 40;
    const rx = centerX + Math.cos(angle) * baseDist;
    const ry = centerY + Math.sin(angle) * baseDist;
    const popLeft = perkPopTimers.war_drums || 0;
    const bounce = popLeft > 0 ? 1 + Math.sin((1 - popLeft / 0.3) * Math.PI) * 0.12 : 1;

    drawOrganicGroundBlend(rx, ry, 34, 34, 0, 'rgba(92, 82, 62, 0.36)', 'rgba(66, 74, 50, 0.16)');

    ctx.save();
    ctx.translate(rx, ry);
    ctx.scale(bounce, bounce);

    // Subtle rippling soundwave ring over the grass
    const waveR = 14 + ((time * 20) % 22);
    const waveA = Math.max(0, 1 - (waveR - 14) / 22) * 0.32;
    ctx.strokeStyle = `rgba(251, 191, 36, ${waveA})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, waveR, 0, Math.PI * 2);
    ctx.stroke();

    // Soft stone ring shadow + weathered cobblestone plinth
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.arc(2.5, 3, 19.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#525f70';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 18.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Radial flagstone joints on plinth
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.32)';
    ctx.lineWidth = 0.9;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 10, Math.sin(a) * 10);
      ctx.lineTo(Math.cos(a) * 18, Math.sin(a) * 18);
      ctx.stroke();
    }

    // Central crimson & gold battle drum
    const beat = 1 + 0.09 * Math.abs(Math.sin(time * 6));
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.arc(1.5, 2, 9.5 * beat, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8c2d2d';
    ctx.strokeStyle = '#b47824';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 9 * beat, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#cbbd9c';
    ctx.strokeStyle = '#78481c';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(0, 0, 6.2 * beat, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#6b3e18';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-4, -4); ctx.lineTo(4, 3);
    ctx.moveTo(4, -4); ctx.lineTo(-4, 3);
    ctx.stroke();

    // Twin iron braziers casting warm amber glow onto the grass
    [-19, 19].forEach((bx, bi) => {
      const flick = 0.78 + 0.22 * Math.sin(time * 13 + bi * 2.1);
      ctx.fillStyle = `rgba(249, 115, 22, ${0.18 * flick})`;
      ctx.beginPath();
      ctx.arc(bx, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(bx, 0, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = `rgba(249, 115, 22, ${0.9 * flick})`;
      ctx.beginPath();
      ctx.arc(bx, 0, 2.2 * flick, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(bx, -0.4, 1.0 * flick, 0, Math.PI * 2);
      ctx.fill();
    });

    drawEdgeTufts([[-14, -15], [14, -16], [12, 16], [-13, 15]]);
    ctx.restore();
  }

  // 4. SUPPLY DEPOT — Soft dirt wagon-yard with pitched canvas pavilion, supply cart, crates & barrels
  function drawSupplyDepot() {
    const angle = PERK_ANGLES.quartermaster;
    const baseDist = getCastlePropRadius() + 44;
    const rx = centerX + Math.cos(angle) * baseDist;
    const ry = centerY + Math.sin(angle) * baseDist;
    const popLeft = perkPopTimers.quartermaster || 0;
    const bounce = popLeft > 0 ? 1 + Math.sin((1 - popLeft / 0.3) * Math.PI) * 0.12 : 1;

    drawOrganicGroundBlend(rx, ry, 44, 34, angle + Math.PI / 2, 'rgba(116, 98, 66, 0.4)', 'rgba(84, 82, 52, 0.18)');

    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(angle + Math.PI / 2);
    ctx.scale(bounce, bounce);

    // Pitched weathered canvas pavilion with soft shadow & guy-ropes
    ctx.strokeStyle = 'rgba(214, 211, 209, 0.35)';
    ctx.lineWidth = 0.8;
    [[-27, -18, -32, -22], [-27, 12, -32, 16], [-4, -18, 1, -22]].forEach(([x1, y1, x2, y2]) => {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    });
    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    ctx.beginPath();
    ctx.roundRect(-25, -14, 23, 29, 2);
    ctx.fill();
    ctx.fillStyle = '#9e9786';
    ctx.strokeStyle = '#4c4940';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-27, -16, 23, 29, 2);
    ctx.fill();
    ctx.stroke();
    // Soft roof shading on one slope + subtle muted slate-blue trim
    ctx.fillStyle = 'rgba(0, 0, 0, 0.1)';
    ctx.fillRect(-15.5, -15.5, 11, 28);
    ctx.fillStyle = '#3b557a';
    ctx.fillRect(-26.5, -3.5, 22, 3.2);

    // Wooden supply crates & oak barrels loosely clustered on the dirt
    [[4, -12], [14, -9], [7, 0]].forEach(([cx, cy], i) => {
      ctx.save();
      ctx.translate(cx + 4, cy + 4);
      ctx.rotate((i - 1) * 0.12);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.fillRect(-3, -2.5, 8.5, 8.5);
      ctx.fillStyle = '#9a5a22';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1;
      ctx.fillRect(-4.2, -4.2, 8.4, 8.4);
      ctx.strokeRect(-4.2, -4.2, 8.4, 8.4);
      ctx.strokeStyle = '#6b3a12';
      ctx.beginPath();
      ctx.moveTo(-3.5, -3.5);
      ctx.lineTo(3.5, 3.5);
      ctx.stroke();
      ctx.restore();
    });

    [[19, 5], [12, 11], [21, 13]].forEach(([bx, by]) => {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      ctx.beginPath();
      ctx.arc(bx + 1.2, by + 1.5, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7c3f14';
      ctx.strokeStyle = '#3b1c08';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(bx, by, 4.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(bx, by, 2.6, 0, Math.PI * 2);
      ctx.stroke();
    });

    drawEdgeTufts([[-29, 15], [24, -12], [25, 16], [0, 16]]);
    ctx.restore();
  }

  // 5. SPARRING ARENA — Feathered sandy training circle with wooden posts, sparring dummies & timber bench
  function drawSparringArena() {
    const angle = PERK_ANGLES.volley_drills;
    const baseDist = getCastlePropRadius() + 44;
    const rx = centerX + Math.cos(angle) * baseDist;
    const ry = centerY + Math.sin(angle) * baseDist;
    const popLeft = perkPopTimers.volley_drills || 0;
    const bounce = popLeft > 0 ? 1 + Math.sin((1 - popLeft / 0.3) * Math.PI) * 0.12 : 1;

    drawOrganicGroundBlend(rx, ry, 38, 38, 0, 'rgba(164, 136, 92, 0.44)', 'rgba(116, 106, 68, 0.22)');

    ctx.save();
    ctx.translate(rx, ry);
    ctx.scale(bounce, bounce);

    // Rope-and-post circular sparring ring
    ctx.strokeStyle = 'rgba(168, 134, 86, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 23, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#6b3e18';
    ctx.strokeStyle = '#361e0a';
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 8; i++) {
      const pa = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(pa) * 23, Math.sin(pa) * 23, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Two wooden straw-stuffed sparring dummies inside the sand ring
    [[-8, -5], [8, 6]].forEach(([dx, dy]) => {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      ctx.beginPath();
      ctx.ellipse(dx + 2, dy + 2.5, 5, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(dx - 5.5, dy);
      ctx.lineTo(dx + 5.5, dy);
      ctx.stroke();
      ctx.fillStyle = '#ca9a24';
      ctx.strokeStyle = '#5c3415';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(dx, dy, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    // Small timber weapons rack leaning on upper rim
    ctx.fillStyle = '#5c3415';
    ctx.fillRect(-8, -20, 16, 3.2);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-4, -17); ctx.lineTo(-4, -24);
    ctx.moveTo(0, -17); ctx.lineTo(0, -25);
    ctx.moveTo(4, -17); ctx.lineTo(4, -24);
    ctx.stroke();

    drawEdgeTufts([[-24, -12], [23, -14], [22, 16], [-21, 18]]);
    ctx.restore();
  }

  // 6. BLACKSMITH FORGE — Sooty-earth smithy clearing, stone furnace with warm firelight, anvil & quench barrel
  function drawBlacksmithForge() {
    const angle = PERK_ANGLES.forged_armor;
    const baseDist = getCastlePropRadius() + 44;
    const rx = centerX + Math.cos(angle) * baseDist;
    const ry = centerY + Math.sin(angle) * baseDist;
    const popLeft = perkPopTimers.forged_armor || 0;
    const bounce = popLeft > 0 ? 1 + Math.sin((1 - popLeft / 0.3) * Math.PI) * 0.12 : 1;

    drawOrganicGroundBlend(rx, ry, 42, 34, angle + Math.PI / 2, 'rgba(42, 46, 52, 0.5)', 'rgba(54, 62, 50, 0.22)');

    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(angle + Math.PI / 2);
    ctx.scale(bounce, bounce);

    // Warm orange firelight pool on the dark smithy dirt
    const coal = 0.74 + 0.26 * Math.sin(time * 12);
    ctx.fillStyle = `rgba(249, 115, 22, ${0.18 * coal})`;
    ctx.beginPath();
    ctx.arc(-8, -2, 19, 0, Math.PI * 2);
    ctx.fill();

    // Stone masonry forge furnace & chimney stack
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.roundRect(-23, -13, 19, 27, 3);
    ctx.fill();
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(-25, -15, 19, 27, 3);
    ctx.fill();
    ctx.stroke();
    // Square stone chimney cap
    ctx.fillStyle = '#334155';
    ctx.fillRect(-23, -12, 9, 9);
    ctx.strokeRect(-23, -12, 9, 9);

    // Glowing furnace hearth opening
    ctx.fillStyle = `rgba(249, 115, 22, ${coal})`;
    ctx.beginPath();
    ctx.arc(-11, -1, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(253, 224, 71, ${coal})`;
    ctx.beginPath();
    ctx.arc(-11, -1, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Heavy iron anvil on an oak stump
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(8, 3, 7, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6b4220';
    ctx.beginPath();
    ctx.arc(6.5, 1, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, -1.5);
    ctx.lineTo(10.5, -1.5);
    ctx.lineTo(14, 0.5);
    ctx.lineTo(10, 2.8);
    ctx.lineTo(0, 2.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(2, -0.8, 7.5, 1.3);

    // Quench water barrel & coal heap
    ctx.fillStyle = '#6b3e18';
    ctx.strokeStyle = '#291709';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(18, 9, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#4f7d8c';
    ctx.beginPath();
    ctx.arc(18, 9, 2.9, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(17, -10, 4.8, 0, Math.PI * 2);
    ctx.fill();

    drawEdgeTufts([[-28, 12], [23, -12], [22, 15]]);
    ctx.restore();
  }

  // 7. PIKE ARMORY — Feathered cobblestone yard with royal-blue slate barracks shed & grounded pike racks
  function drawPikeArmory() {
    const angle = PERK_ANGLES.melee_power;
    const baseDist = getCastlePropRadius() + 44;
    const rx = centerX + Math.cos(angle) * baseDist;
    const ry = centerY + Math.sin(angle) * baseDist;
    const popLeft = perkPopTimers.melee_power || 0;
    const bounce = popLeft > 0 ? 1 + Math.sin((1 - popLeft / 0.3) * Math.PI) * 0.12 : 1;

    drawOrganicGroundBlend(rx, ry, 44, 32, angle + Math.PI / 2, 'rgba(84, 94, 106, 0.42)', 'rgba(64, 78, 66, 0.18)');

    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(angle + Math.PI / 2);
    ctx.scale(bounce, bounce);

    // Subtle scattered cobblestone pavers in the yard
    ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
    [[-14, 6], [-4, 9], [8, 7], [16, 4], [-10, 12], [3, 13]].forEach(([px, py]) => {
      ctx.fillRect(px, py, 5.5, 3.5);
    });

    // Muted weathered slate armory shed blending into the grounds
    ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
    ctx.beginPath();
    ctx.roundRect(-22, -14, 46, 15, 2.5);
    ctx.fill();
    ctx.fillStyle = '#3a4e6b';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(-24, -16, 46, 14, 2.5);
    ctx.fill();
    ctx.stroke();
    // Pitched roof ridge & lighter upper slope
    ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.fillRect(-23, -15, 44, 6);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-23, -9);
    ctx.lineTo(21, -9);
    ctx.stroke();

    // Two timber spear-and-shield racks standing out front
    [-11, 10].forEach((sx) => {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.fillRect(sx - 6, 4.5, 13, 3.2);
      ctx.fillStyle = '#6b3e18';
      ctx.fillRect(sx - 6.5, 3, 13, 2.8);
      // 3 upright weathered steel pikes
      [-4, 0, 4].forEach((ox) => {
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(sx + ox, 5);
        ctx.lineTo(sx + ox, -4);
        ctx.stroke();
      });
      // Muted slate-blue kite shield leaning on rack
      ctx.fillStyle = '#3b557a';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.ellipse(sx, 5.5, 3.4, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    drawEdgeTufts([[-26, -10], [24, -8], [22, 11], [-22, 12]]);
    ctx.restore();
  }

  function drawMusterYard() {
    const angle = PERK_ANGLES.swift_muster;
    const baseDist = getCastlePropRadius() + 42;
    const rx = centerX + Math.cos(angle) * baseDist;
    const ry = centerY + Math.sin(angle) * baseDist;
    const popLeft = perkPopTimers.swift_muster || 0;
    const bounce = popLeft > 0 ? 1 + Math.sin((1 - popLeft / 0.3) * Math.PI) * 0.12 : 1;

    drawOrganicGroundBlend(rx, ry, 36, 30, angle + Math.PI / 2, 'rgba(146, 120, 82, 0.42)', 'rgba(100, 96, 62, 0.2)');

    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(angle + Math.PI / 2);
    ctx.scale(bounce, bounce);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.fillRect(-15, -12, 22, 15);
    ctx.fillStyle = '#7c4a1e';
    ctx.strokeStyle = '#3b1f0a';
    ctx.lineWidth = 1.2;
    ctx.fillRect(-17, -14, 22, 15);
    ctx.strokeRect(-17, -14, 22, 15);
    ctx.strokeStyle = 'rgba(59, 31, 10, 0.55)';
    ctx.lineWidth = 0.8;
    for (let plank = -11.5; plank < 5; plank += 5.5) {
      ctx.beginPath();
      ctx.moveTo(plank, -14);
      ctx.lineTo(plank, 1);
      ctx.stroke();
    }
    ctx.strokeStyle = '#3b1f0a';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-17, -6.5);
    ctx.lineTo(5, -6.5);
    ctx.stroke();

    const flagWave = Math.sin(time * 4) * 1.4;
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(13, 8);
    ctx.lineTo(13, -14);
    ctx.stroke();
    ctx.fillStyle = '#2563eb';
    ctx.beginPath();
    ctx.moveTo(13, -14);
    ctx.lineTo(21, -11.5 + flagWave);
    ctx.lineTo(13, -8.5);
    ctx.closePath();
    ctx.fill();

    ctx.save();
    ctx.translate(-4, 9);
    ctx.scale(0.8, 0.8);
    drawPerkArt('swift_muster');
    ctx.restore();

    drawEdgeTufts([[-22, -10], [22, -12], [20, 12], [-20, 13]]);
    ctx.restore();
  }

  function drawCastlePerkLandscape() {
    // Soft atmospheric opacity so landscape structures sit naturally in the meadow beneath active combat
    ctx.save();
    ctx.globalAlpha = 0.74;
    if (activePerks.archer_power) drawArcheryRange();
    if (activePerks.cavalry_power) drawCavalryStables();
    if (activePerks.war_drums) drawWarDrumStage();
    if (activePerks.quartermaster) drawSupplyDepot();
    if (activePerks.volley_drills) drawSparringArena();
    if (activePerks.forged_armor) drawBlacksmithForge();
    if (activePerks.swift_muster) drawMusterYard();
    if (activePerks.melee_power) drawPikeArmory();
    ctx.restore();
  }

  function renderPerkBar() {
    const entries = Object.entries(activePerks);
    if (entries.length === 0) {
      perkBarEl.innerHTML = '';
      return;
    }
    perkBarEl.innerHTML = entries
      .map(([id, count]) => {
        const perk = PERK_POOL.find((p) => p.id === id);
        if (!perk) return '';
        const countHtml = count > 1 ? `<span class="perk-chip-count">×${count}</span>` : '';
        const levelSuffix = count > 1 ? ` (×${count})` : '';
        return `
          <div class="perk-chip">
            <span>${perk.icon}</span>${countHtml}
            <div class="perk-tooltip">
              <div class="perk-tooltip-title">${perk.name}${levelSuffix}</div>
              <div class="perk-tooltip-desc">${perk.desc}</div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function drawGoldPile() {
    ctx.save();

    // Diegetic Royal Treasury upgrade directly beneath & around the keep's gold pile!
    if (activePerks.tax_collectors) {
      const popLeft = perkPopTimers.tax_collectors || 0;
      const bounce = popLeft > 0 ? 1 + Math.sin((1 - popLeft / 0.3) * Math.PI) * 0.2 : 1;
      ctx.save();
      ctx.translate(0, 27);
      ctx.scale(bounce, bounce);
      // Ornate royal crimson velvet treasury rug with double gold trim
      ctx.fillStyle = 'rgba(153, 27, 27, 0.72)';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, 34, 17.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.45)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.ellipse(0, 0, 30, 14.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      // Tiny gilded corner strongbox accents left & right
      [-26, 26].forEach((cx) => {
        ctx.fillStyle = '#78350f';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1;
        ctx.fillRect(cx - 4, -3, 8, 6);
        ctx.strokeRect(cx - 4, -3, 8, 6);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(cx - 1, -0.5, 2, 2);
      });
      ctx.restore();
    }

    // Strong red warning pulse on treasury floor if player tries to spend without enough gold
    if (castle.goldFlash > 0.05) {
      ctx.fillStyle = `rgba(239, 68, 68, ${castle.goldFlash * 0.55})`;
      ctx.strokeStyle = `rgba(248, 113, 113, ${castle.goldFlash * 0.95})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, 27, 36, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 1 coin = 1 gold = 1 troop (up to 46 coins)
    const visibleCoins = Math.min(TOPDOWN_COINS.length, Math.floor(Math.max(0, gold)));
    if (visibleCoins === 0) {
      ctx.font = '800 11px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = castle.goldFlash > 0.05 ? '#fecaca' : 'rgba(248, 113, 113, 0.78)';
      ctx.fillText(castle.goldFlash > 0.05 ? 'NO GOLD' : '0g', 0, 27);
      ctx.restore();
      return;
    }

    // Draw outer coins first, inner center coins on top so it reads as a raised top-down mound
    const fills = ['#f59e0b', '#fbbf24', '#fde047'];
    for (let i = visibleCoins - 1; i >= 0; i--) {
      const c = TOPDOWN_COINS[i];

      // Coin drop shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath();
      ctx.arc(c.x + 0.9, c.y + 1.1, c.r, 0, Math.PI * 2);
      ctx.fill();

      // Round top-down gold coin body
      ctx.fillStyle = fills[c.shade];
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner stamped coin rim
      ctx.strokeStyle = 'rgba(180, 83, 9, 0.55)';
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r * 0.64, 0, Math.PI * 2);
      ctx.stroke();

      // Specular glint on top-left of coin
      ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
      ctx.beginPath();
      ctx.arc(c.x - c.r * 0.28, c.y - c.r * 0.28, c.r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawUnitSprite(type, team, radius, hitFlash, targetCtx = ctx) {
    const c = targetCtx;
    const spec = UNIT_TYPES[type];
    const teamFill = hitFlash > 0 ? '#ffffff' : team === 'player' ? spec.playerColor : spec.enemyColor;
    const teamHighlight = hitFlash > 0 ? '#ffffff' : team === 'player' ? spec.playerAccent : spec.enemyAccent;

    if (type === 'melee') {
      // PIKEMAN: Team-colored soldier circle first, with extra-long silver-grey pike layered ON TOP starting at their right side
      c.fillStyle = teamFill;
      c.strokeStyle = '#0f172a';
      c.lineWidth = 1.8;
      c.beginPath();
      c.arc(0, 0, radius, 0, Math.PI * 2);
      c.fill();
      c.stroke();

      c.fillStyle = teamHighlight;
      c.beginPath();
      c.arc(0, 0, radius * 0.44, 0, Math.PI * 2);
      c.fill();

      const tipX = radius + 25;
      const pikeY = radius * 0.85;
      c.strokeStyle = '#cbd5e1';
      c.lineWidth = 2.6;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(0, pikeY);
      c.lineTo(tipX - 5, pikeY);
      c.stroke();

      c.fillStyle = '#f8fafc';
      c.strokeStyle = '#0f172a';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(tipX + 2.5, pikeY);
      c.lineTo(tipX - 6, pikeY - 3);
      c.lineTo(tipX - 6, pikeY + 3);
      c.closePath();
      c.fill();
      c.stroke();
    } else if (type === 'ranged') {
      // ARCHER: Clean round team-colored soldier body + ONE iconic bold curved white bow
      c.strokeStyle = 'rgba(203, 213, 225, 0.85)';
      c.lineWidth = 1.1;
      c.beginPath();
      c.moveTo(radius * 0.65, -radius * 1.18);
      c.lineTo(radius * 0.65, radius * 1.18);
      c.stroke();

      c.strokeStyle = '#f8fafc';
      c.lineWidth = 3;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(radius * 0.65, -radius * 1.18);
      c.quadraticCurveTo(radius * 1.65, 0, radius * 0.65, radius * 1.18);
      c.stroke();

      c.fillStyle = teamFill;
      c.strokeStyle = '#0f172a';
      c.lineWidth = 1.8;
      c.beginPath();
      c.arc(0, 0, radius, 0, Math.PI * 2);
      c.fill();
      c.stroke();

      c.fillStyle = teamHighlight;
      c.beginPath();
      c.arc(0, 0, radius * 0.44, 0, Math.PI * 2);
      c.fill();
    } else {
      // CAVALRY: Larger warhorse (noticeably bigger than infantry) with tail, ears, tapered head & team rider
      const horseBody = hitFlash > 0 ? '#ffffff' : team === 'player' ? '#8b5a2b' : '#4a2c18';
      const horseEar = hitFlash > 0 ? '#ffffff' : team === 'player' ? '#6b4220' : '#321c0f';
      const horseMane = team === 'player' ? '#3b1f0b' : '#1c1008';

      // Flowing tail
      c.strokeStyle = horseMane;
      c.lineWidth = 3;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(-radius * 1.05, 0);
      c.quadraticCurveTo(-radius * 1.5, -radius * 0.22, -radius * 1.65, radius * 0.16);
      c.stroke();

      // Big rounded horse body
      c.fillStyle = horseBody;
      c.strokeStyle = '#0f172a';
      c.lineWidth = 1.9;
      c.beginPath();
      c.roundRect(-radius * 1.15, -radius * 0.48, radius * 1.95, radius * 0.96, radius * 0.48);
      c.fill();
      c.stroke();

      // Distinct horse head & snout extending forward
      c.fillStyle = horseBody;
      c.beginPath();
      c.ellipse(radius * 1.08, 0, radius * 0.46, radius * 0.28, 0, 0, Math.PI * 2);
      c.fill();
      c.stroke();

      // Pointed horse ears
      c.fillStyle = horseEar;
      c.strokeStyle = '#0f172a';
      c.lineWidth = 1.1;
      c.beginPath();
      c.moveTo(radius * 0.68, -radius * 0.28);
      c.lineTo(radius * 0.94, -radius * 0.56);
      c.lineTo(radius * 1.06, -radius * 0.22);
      c.closePath();
      c.fill();
      c.stroke();

      c.beginPath();
      c.moveTo(radius * 0.68, radius * 0.28);
      c.lineTo(radius * 0.94, radius * 0.56);
      c.lineTo(radius * 1.06, radius * 0.22);
      c.closePath();
      c.fill();
      c.stroke();

      // Dark mane along neck
      c.strokeStyle = horseMane;
      c.lineWidth = 2.6;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(radius * 0.36, 0);
      c.lineTo(radius * 0.92, 0);
      c.stroke();

      // Golden-yellow saddlecloth / barding blanket across the horse's back (distinct from Pikemen's spear!)
      c.fillStyle = '#facc15';
      c.strokeStyle = '#0f172a';
      c.lineWidth = 1.2;
      c.beginPath();
      c.roundRect(-radius * 0.62, -radius * 0.5, radius * 0.9, radius * 1.0, radius * 0.2);
      c.fill();
      c.stroke();

      // Team-colored rider seated on saddle
      c.fillStyle = teamFill;
      c.strokeStyle = '#0f172a';
      c.lineWidth = 1.7;
      c.beginPath();
      c.arc(-radius * 0.18, 0, radius * 0.4, 0, Math.PI * 2);
      c.fill();
      c.stroke();

      c.fillStyle = teamHighlight;
      c.beginPath();
      c.arc(-radius * 0.18, 0, radius * 0.17, 0, Math.PI * 2);
      c.fill();

      // Small steel-rimmed knight shield held on the rider's left side
      c.fillStyle = teamFill;
      c.strokeStyle = '#e2e8f0';
      c.lineWidth = 1.4;
      c.beginPath();
      c.ellipse(radius * 0.08, -radius * 0.44, radius * 0.28, radius * 0.16, -0.25, 0, Math.PI * 2);
      c.fill();
      c.stroke();

      // Short steel cavalry sword held out to the right side
      c.save();
      c.translate(radius * 0.05, radius * 0.36);
      c.rotate(0.45);
      // Compact blade
      c.fillStyle = '#f8fafc';
      c.strokeStyle = '#0f172a';
      c.lineWidth = 0.9;
      c.beginPath();
      c.moveTo(0, -1.5);
      c.lineTo(radius * 0.42, -1.1);
      c.lineTo(radius * 0.58, 0);
      c.lineTo(radius * 0.42, 1.1);
      c.lineTo(0, 1.5);
      c.closePath();
      c.fill();
      c.stroke();
      // Tiny gold crossguard
      c.strokeStyle = '#facc15';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(0, -3.2);
      c.lineTo(0, 3.2);
      c.stroke();
      c.restore();
    }
  }

  function drawPendingMusters() {
    for (const m of pendingMusters) {
      const spec = UNIT_TYPES[m.type];
      const progress = Math.max(0, Math.min(1, 1 - m.timer / m.maxTimer));
      const r = Math.max(11, spec.radius + 3);

      ctx.save();
      ctx.translate(m.x, m.y);

      // Subtle translucent ghost silhouette of the troop being mustered
      ctx.save();
      ctx.globalAlpha = 0.28 + progress * 0.48;
      ctx.rotate(m.angle);
      const popScale = 0.72 + progress * 0.28;
      ctx.scale(popScale, popScale);
      drawUnitSprite(m.type, 'player', spec.radius, 0);
      ctx.restore();

      // Crisp radial build progress ring around the mustering troop
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.7)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
      ctx.stroke();

      ctx.restore();
    }
  }

  function drawUnits() {
    for (const u of units) {
      ctx.save();
      ctx.translate(u.x, u.y);
      if (u.spawnAnim !== undefined && u.spawnAnim < 1) {
        const t = Math.max(0, Math.min(1, u.spawnAnim));
        // Smooth ease-out-back pop-in matching the game's muster scale-up feel
        const c1 = 1.70158;
        const c3 = c1 + 1;
        const easeScale = 0.2 + 0.8 * (1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2));
        ctx.globalAlpha = 0.2 + 0.8 * t;
        ctx.scale(easeScale, easeScale);
      }

      if (u.isBoss) {
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, u.radius + 5, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
      ctx.beginPath();
      ctx.ellipse(2, 3, u.radius, u.radius * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(u.facing);
      drawUnitSprite(u.type, u.team, u.radius, u.hitFlash);
      ctx.restore();

      if (u.hp < u.maxHp) {
        const bw = u.radius * 2.2;
        const bh = 3.5;
        const bx = u.x - bw / 2;
        const by = u.y - u.radius - 8;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = u.team === 'player' ? '#4ade80' : '#f87171';
        ctx.fillRect(bx, by, bw * Math.max(0, u.hp / u.maxHp), bh);
      }
    }
  }

  function drawCoins() {
    for (const c of coins) {
      const bob = c.collecting ? 0 : Math.sin(time * 5.5 + c.x * 0.1) * 2;
      const pulse = 0.55 + 0.45 * Math.sin(time * 6 + c.y * 0.1);
      const r = 7.2;

      ctx.save();
      ctx.translate(c.x, c.y + bob);

      // Warm golden glow halo so coins pop against the grass
      ctx.fillStyle = `rgba(250, 204, 21, ${0.18 + pulse * 0.16})`;
      ctx.beginPath();
      ctx.arc(0, 0, r + 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Drop shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.beginPath();
      ctx.ellipse(1.2, 4.5 - bob * 0.4, r * 0.85, r * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();

      // Coin body
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner stamped rim
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
      ctx.stroke();

      // Specular glint
      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.beginPath();
      ctx.arc(-r * 0.3, -r * 0.3, r * 0.22, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  function drawProjectiles() {
    ctx.lineCap = 'round';
    for (const p of projectiles) {
      const angle = Math.atan2(p.vy, p.vx);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);
      ctx.strokeStyle = p.team === 'player' ? '#fef08a' : '#fdba74';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-7, 0);
      ctx.lineTo(5, 0);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(6, 0);
      ctx.lineTo(2, -2.5);
      ctx.lineTo(2, 2.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function drawParticles() {
    for (const pt of particles) {
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (pt.kind === 'brick') {
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot);
        ctx.fillStyle = pt.color;
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 0.8;
        ctx.fillRect(-pt.w / 2, -pt.h / 2, pt.w, pt.h);
        ctx.strokeRect(-pt.w / 2, -pt.h / 2, pt.w, pt.h);
      } else {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // Prominent 6.5s Early Warning scout badges on the screen perimeter
  function drawSpawnWarnings() {
    for (const sp of pendingSpawns) {
      if (sp.timer > EARLY_WARNING_LEAD) continue;
      const pos = getEdgePointForAngle(sp.angle, 42, 42);
      const wx = pos.x;
      const wy = pos.y;

      const urgency = 1 - sp.timer / EARLY_WARNING_LEAD;
      const pulse = 0.72 + 0.28 * Math.sin(time * (6 + urgency * 8));
      const spec = UNIT_TYPES[sp.type];
      const r = sp.isBoss ? 29 : 25;

      ctx.save();
      ctx.translate(wx, wy);

      // Outer countdown ring
      ctx.fillStyle = `rgba(15, 23, 42, 0.88)`;
      ctx.strokeStyle = `rgba(248, 113, 113, ${0.45 * pulse})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Countdown progress arc
      ctx.strokeStyle = sp.isBoss ? '#fbbf24' : '#ef4444';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * urgency);
      ctx.stroke();

      // Enemy actual unit sprite inside the warning badge (zero basic emojis!)
      ctx.save();
      ctx.translate(0, -4);
      ctx.rotate(-0.45);
      const badgeScale = sp.type === 'cavalry' ? 0.45 : sp.type === 'melee' ? 0.62 : 0.72;
      ctx.scale(badgeScale, badgeScale);
      drawUnitSprite(sp.type, 'enemy', spec.radius, 0);
      ctx.restore();

      // Tiny drawn golden crown at top of badge if boss squad
      if (sp.isBoss) {
        ctx.fillStyle = '#fbbf24';
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(-6, -r + 4);
        ctx.lineTo(-5, -r - 2);
        ctx.lineTo(-2, -r + 1);
        ctx.lineTo(0, -r - 4);
        ctx.lineTo(2, -r + 1);
        ctx.lineTo(5, -r - 2);
        ctx.lineTo(6, -r + 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 10.5px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillStyle = '#fef2f2';
      ctx.fillText(`×${sp.count}`, 0, 12);

      // Waves 1-3 friendly counter helper pill with actual player counter unit sprite!
      const isNewWaveUnit =
        (wave === 1 && sp.type === 'cavalry') ||
        (wave === 2 && sp.type === 'melee') ||
        (wave === 3 && sp.type === 'ranged');
      if (isNewWaveUnit || (tutorialPause && tutorialPause.spawn === sp)) {
        const counterType = spec.losesTo;
        const counterSpec = UNIT_TYPES[counterType];
        const helperLabel = spec.counterAction;
        ctx.font = '800 10.5px -apple-system, BlinkMacSystemFont, sans-serif';
        const textW = ctx.measureText(helperLabel).width;
        const spriteW = 24;
        const tw = textW + spriteW + 16;

        // Clamp pill inside viewport bounds so it never gets cut off near left/right/top/bottom edges
        const pillCenterX = Math.max(tw / 2 + 12, Math.min(width - tw / 2 - 12, wx));
        const pillOx = pillCenterX - wx;
        const rawPillY = wy > height - 96 ? -r - 18 : r + 16;
        const clampedWorldY = Math.max(22, Math.min(height - 22, wy + rawPillY));
        const pillY = clampedWorldY - wy;

        ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.roundRect(pillOx - tw / 2, pillY - 11, tw, 22, 11);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fef08a';
        ctx.textAlign = 'left';
        ctx.fillText(helperLabel, pillOx - tw / 2 + 8, pillY + 0.5);

        ctx.save();
        ctx.translate(pillOx + tw / 2 - 14, pillY);
        ctx.rotate(-0.45);
        const cScale = counterType === 'cavalry' ? 0.36 : counterType === 'melee' ? 0.52 : 0.62;
        ctx.scale(cScale, cScale);
        drawUnitSprite(counterType, 'player', counterSpec.radius, 0);
        ctx.restore();
      }

      ctx.restore();
    }
  }

  function drawFloatingTexts() {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const ft of floatingTexts) {
      const alpha = Math.max(0, ft.life / ft.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${ft.size}px -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  function drawTutorialPauseCallout() {
    if (!tutorialPause || !tutorialPause.active || state !== 'playing') return;
    const sp = tutorialPause.spawn;
    const enemySpec = UNIT_TYPES[sp.type];
    const pos = getEdgePointForAngle(sp.angle, 42, 42);
    const pulse = 0.65 + 0.35 * Math.sin(time * 6.5);

    ctx.save();

    // Pulsing golden highlight ring around the incoming Wave 1 enemy warning badge
    ctx.strokeStyle = `rgba(250, 204, 21, ${pulse})`;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 33 + (1 - pulse) * 5, 0, Math.PI * 2);
    ctx.stroke();

    // Dashed guide line from castle toward the incoming threat
    const dirAngle = Math.atan2(pos.y - centerY, pos.x - centerX);
    ctx.strokeStyle = `rgba(250, 204, 21, ${0.35 + pulse * 0.25})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.moveTo(centerX + Math.cos(dirAngle) * (CASTLE_RADIUS + 20), centerY + Math.sin(dirAngle) * (CASTLE_RADIUS + 20));
    ctx.lineTo(pos.x - Math.cos(dirAngle) * 38, pos.y - Math.sin(dirAngle) * 38);
    ctx.stroke();
    ctx.setLineDash([]);

    const line2 =
      selectedUnit === tutorialPause.requiredType
        ? `${enemySpec.counterAction} — click toward them!`
        : `${enemySpec.counterAction}!`;
    drawTutorialBanner(`${enemySpec.name.toUpperCase()} INCOMING`, line2);

    ctx.restore();
  }

  function drawTutorialBanner(title, line2) {
    const bannerY = Math.max(92, centerY - CASTLE_RADIUS - 68);
    ctx.font = '800 12px -apple-system, BlinkMacSystemFont, sans-serif';
    const w1 = ctx.measureText(title).width;
    ctx.font = '700 12px -apple-system, BlinkMacSystemFont, sans-serif';
    const w2 = ctx.measureText(line2).width;
    const boxW = Math.min(width - 40, Math.max(w1, w2) + 34);
    const boxH = 50;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(centerX - boxW / 2, bannerY - boxH / 2, boxW, boxH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 12px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = '#fde047';
    ctx.fillText(title, centerX, bannerY - 9);

    ctx.font = '700 12px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(line2, centerX, bannerY + 10);
  }

  function drawCoinTutorialCallout() {
    if (!coinTutorial || (tutorialPause && tutorialPause.active) || state !== 'playing') return;
    const coin = coinTutorial.coin;
    const pulse = 0.65 + 0.35 * Math.sin(time * 6.5);

    ctx.save();
    ctx.strokeStyle = `rgba(250, 204, 21, ${pulse})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(coin.x, coin.y, 18 + (1 - pulse) * 6, 0, Math.PI * 2);
    ctx.stroke();

    drawTutorialBanner('GOLD DROPPED', 'Hover over or tap coins to collect them!');
    ctx.restore();
  }

  // =========================================================================
  // HUD UPDATES
  // =========================================================================
  function updateHUD() {
    const showVitals = state === 'playing' || state === 'perk' || state === 'paused';
    if (hudVitals) {
      hudVitals.classList.toggle('hidden', !showVitals);
    }

    const hpRatio = Math.max(0, Math.min(1, castle.hp / castle.maxHp));
    const hpPct = Math.ceil(hpRatio * 100);
    const hpColor = hpRatio > 0.6 ? '#4ade80' : hpRatio > 0.3 ? '#fbbf24' : '#f87171';
    const wholeGold = Math.floor(Math.max(0, gold));

    if (hudHpFill) {
      hudHpFill.style.width = `${hpPct}%`;
      hudHpFill.style.backgroundColor = hpColor;
    }
    if (hudHpVal) {
      hudHpVal.textContent = `${hpPct}%`;
      hudHpVal.style.color = hpColor;
    }
    if (hudGoldVal) {
      hudGoldVal.textContent = String(wholeGold);
    }
    if (hudGoldPill) {
      hudGoldPill.classList.toggle('gold-empty', wholeGold < 1);
      if (wholeGold >= 1) hudGoldPill.classList.remove('gold-shake');
    }

    // Keep between-round perk overlay vitals in sync
    if (perkHpFill) {
      perkHpFill.style.width = `${hpPct}%`;
      perkHpFill.style.backgroundColor = hpColor;
    }
    if (perkHpVal) {
      perkHpVal.textContent = `${hpPct}%`;
      perkHpVal.style.color = hpColor;
    }
    if (perkGoldVal) {
      perkGoldVal.textContent = `${wholeGold} gold`;
    }
    if (perkRerollBtn) {
      perkRerollBtn.disabled = gold < PERK_REROLL_COST;
    }
    updateAgeUI();
  }

  function selectUnit(type) {
    selectedUnit = type;
    updateHUD();
  }

  // =========================================================================
  // GAME LIFECYCLE
  // =========================================================================
  function resetGame() {
    menuAttractActive = false;
    castle.maxHp = CASTLE_MAX_HP;
    castle.hp = CASTLE_MAX_HP;
    castle.hitFlash = 0;
    gold = STARTING_GOLD;
    castleAge = 1;
    wave = 1;
    kills = 0;
    deployedTotal = 0;
    mods = createDefaultMods();
    activePerks = {};
    renderPerkBar();
    units = [];
    projectiles = [];
    particles = [];
    coins = [];
    enemyBountyBank = 0;
    floatingTexts = [];
    deployPulses = [];
    pendingMusters = [];
    pendingSpawns = [];
    perkBuildAnims = [];
    perkPopTimers = {};
    pendingNextWaveTimer = 0;
    tutorialPause = null;
    coinTutorial = null;
    hasShownCoinTutorial = false;
    seenEnemyTypes.clear();
    lastCastleDmgTextTime = -1;
    screenShake = 0;
    selectUnit('melee');

    const keepMenuMusic = state === 'start' && music.currentEra === 1 && music.tracks[1] && !music.tracks[1].paused;
    state = 'playing';
    const topHudEl = document.getElementById('top-hud');
    if (topHudEl) topHudEl.classList.remove('hidden');
    overlay.classList.remove('start-live-bg');
    overlay.classList.add('hidden');
    startCard.classList.add('hidden');
    gameoverCard.classList.add('hidden');
    victoryCard.classList.add('hidden');
    perkCard.classList.add('hidden');
    pauseCard.classList.add('hidden');

    if (!keepMenuMusic) {
      music.stopAll();
    }
    startWave(1);
    updateHUD();
  }

  function exitToMenu() {
    state = 'start';
    units = [];
    projectiles = [];
    particles = [];
    coins = [];
    enemyBountyBank = 0;
    floatingTexts = [];
    deployPulses = [];
    pendingMusters = [];
    pendingSpawns = [];
    perkBuildAnims = [];
    perkPopTimers = {};
    pendingNextWaveTimer = 0;
    tutorialPause = null;
    coinTutorial = null;
    hasShownCoinTutorial = false;
    seenEnemyTypes.clear();
    activePerks = {};
    renderPerkBar();
    castle.hp = CASTLE_MAX_HP;
    castle.maxHp = CASTLE_MAX_HP;
    castleAge = 1;
    gold = STARTING_GOLD;

    pauseCard.classList.add('hidden');
    perkCard.classList.add('hidden');
    gameoverCard.classList.add('hidden');
    victoryCard.classList.add('hidden');
    startCard.classList.remove('hidden');
    overlay.classList.add('start-live-bg');
    overlay.classList.remove('hidden');

    music.stopAll();
    music.playMenu();
    startDemoScene(0);
    menuBgState.initialized = false;
    updateHUD();
  }

  function togglePause() {
    if (state === 'playing') {
      state = 'paused';
      music.setPauseDuck(true);
      startCard.classList.add('hidden');
      gameoverCard.classList.add('hidden');
      victoryCard.classList.add('hidden');
      perkCard.classList.add('hidden');
      pauseCard.classList.remove('hidden');
      overlay.classList.remove('hidden');
      updateHUD();
    } else if (state === 'paused') {
      state = 'playing';
      music.setPauseDuck(false);
      music.resume();
      overlay.classList.add('hidden');
      updateHUD();
    }
  }

  // =========================================================================
  // INPUT HANDLERS
  // =========================================================================
  function screenToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left) / viewScale,
      y: (clientY - rect.top) / viewScale,
    };
  }

  function handleFieldPress(clientX, clientY) {
    if (state !== 'playing') return;
    const { x: cx, y: cy } = screenToWorld(clientX, clientY);
    mouse.x = cx;
    mouse.y = cy;
    mouse.inside = true;

    // Clicking/tapping inside the keep: switch unit if tapping a different slot, otherwise give clear feedback that you must click outside to deploy
    if (Math.hypot(cx - centerX, cy - centerY) <= CASTLE_RADIUS + 8) {
      sfx.init();
      let nearest = null;
      let bestD = Infinity;
      for (const slot of KEEP_SLOTS) {
        const d = Math.hypot(cx - (centerX + slot.ox), cy - (centerY + slot.oy));
        if (d <= slot.r + 12 && d < bestD) {
          bestD = d;
          nearest = slot;
        }
      }
      if (nearest && nearest.type !== selectedUnit) {
        selectUnit(nearest.type);
        sfx.playSelect();
        return;
      }
      // Clear feedback that you can't spawn inside the castle
      sfx.playError();
      castle.noSpawnFlash = 1;
      addFloatingText(centerX, centerY - CASTLE_RADIUS - 18, 'Click outside keep to send troops', '#fca5a5', 12);
      return;
    }

    // Clicking directly on dropped gold coins picks them up without spending gold to deploy a troop
    let pickedCoin = false;
    for (const c of coins) {
      if (!c.collecting && Math.hypot(cx - c.x, cy - c.y) <= 28) {
        sfx.init();
        collectCoin(c);
        pickedCoin = true;
      }
    }
    if (pickedCoin) {
      updateHUD();
      return;
    }

    deployTroopAt(cx, cy);
  }

  canvas.addEventListener('mousemove', (e) => {
    const pos = screenToWorld(e.clientX, e.clientY);
    mouse.x = pos.x;
    mouse.y = pos.y;
    mouse.inside = true;
  });

  canvas.addEventListener('mouseleave', () => {
    mouse.inside = false;
  });

  canvas.addEventListener('mousedown', (e) => {
    if (e.button === 0) {
      handleFieldPress(e.clientX, e.clientY);
    }
  });

  canvas.addEventListener(
    'touchstart',
    (e) => {
      if (state !== 'playing') return;
      e.preventDefault();
      if (e.touches.length > 0) {
        handleFieldPress(e.touches[0].clientX, e.touches[0].clientY);
      }
    },
    { passive: false }
  );

  window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    if (state === 'start' && (key === '1' || key === '2' || key === '3')) {
      handleDemoKeyPress(key);
      return;
    }
    if (key === '1') selectUnit('melee');
    else if (key === '2') selectUnit('ranged');
    else if (key === '3') selectUnit('cavalry');
    else if (key === 'p' || key === 'escape') {
      if (state === 'playing' || state === 'paused') togglePause();
    } else if (key === 'm') {
      toggleMuteAll();
    }
  });

  function toggleMuteAll() {
    sfx.init();
    sfx.muted = !sfx.muted;
    music.setMuted(sfx.muted);
    syncAudioSliders();
  }

  btnSound.addEventListener('click', (e) => {
    e.stopPropagation();
    sfx.init();
    if (soundPopover) {
      soundPopover.classList.toggle('hidden');
      syncAudioSliders();
    }
  });

  if (soundPopover) {
    soundPopover.addEventListener('mousedown', (e) => e.stopPropagation());
    soundPopover.addEventListener('touchstart', (e) => e.stopPropagation());
    soundPopover.addEventListener('click', (e) => e.stopPropagation());
  }

  document.addEventListener('pointerdown', (e) => {
    if (!soundPopover || soundPopover.classList.contains('hidden')) return;
    if (!soundPopover.contains(e.target) && e.target !== btnSound) {
      soundPopover.classList.add('hidden');
    }
  });

  if (btnMuteToggle) {
    btnMuteToggle.addEventListener('click', () => {
      toggleMuteAll();
    });
  }

  btnPause.addEventListener('click', togglePause);
  perkRerollBtn.addEventListener('click', rerollPerks);

  if (btnAgeUp) {
    btnAgeUp.addEventListener('click', upgradeCastleAge);
  }

  btnStart.addEventListener('click', () => {
    sfx.init();
    resetGame();
  });

  btnRestart.addEventListener('click', () => {
    sfx.init();
    resetGame();
  });

  btnPlayAgain.addEventListener('click', () => {
    sfx.init();
    resetGame();
  });

  btnResume.addEventListener('click', togglePause);

  btnRestartPause.addEventListener('click', () => {
    sfx.init();
    resetGame();
  });

  if (btnExitMenu) {
    btnExitMenu.addEventListener('click', () => {
      sfx.init();
      sfx.playSelect();
      exitToMenu();
    });
  }

  // Sync both Pause Menu and Top-Right Mini Popover Music & SFX sliders
  function syncAudioSliders() {
    const mPct = Math.round(music.musicVolume * 100);
    const sPct = Math.round(sfx.volume * 100);
    if (sliderMusic) sliderMusic.value = String(mPct);
    if (valMusic) valMusic.textContent = `${mPct}%`;
    if (miniSliderMusic) miniSliderMusic.value = String(mPct);
    if (miniValMusic) miniValMusic.textContent = `${mPct}%`;
    if (sliderSfx) sliderSfx.value = String(sPct);
    if (valSfx) valSfx.textContent = `${sPct}%`;
    if (miniSliderSfx) miniSliderSfx.value = String(sPct);
    if (miniValSfx) miniValSfx.textContent = `${sPct}%`;

    const effectivelyMuted = sfx.muted || (mPct === 0 && sPct === 0);
    btnSound.textContent = effectivelyMuted ? '🔇' : '🔊';
    if (btnMuteToggle) {
      btnMuteToggle.textContent = sfx.muted ? 'Unmute All (M)' : 'Mute All (M)';
      btnMuteToggle.classList.toggle('is-muted', sfx.muted);
    }
  }

  function handleMusicSliderInput(pct) {
    if (pct > 0 && sfx.muted) {
      sfx.muted = false;
      music.setMuted(false);
    }
    music.setMusicVolume(pct / 100);
    syncAudioSliders();
  }

  function handleSfxSliderInput(pct) {
    if (pct > 0 && sfx.muted) {
      sfx.muted = false;
      music.setMuted(false);
    }
    sfx.init();
    sfx.setVolume(pct / 100);
    music.setSfxVolume(pct / 100);
    syncAudioSliders();
  }

  [sliderMusic, miniSliderMusic].forEach((el) => {
    if (!el) return;
    el.addEventListener('input', () => handleMusicSliderInput(Number(el.value)));
  });

  [sliderSfx, miniSliderSfx].forEach((el) => {
    if (!el) return;
    el.addEventListener('input', () => handleSfxSliderInput(Number(el.value)));
    el.addEventListener('change', () => {
      sfx.init();
      sfx.playSelect();
    });
  });

  syncAudioSliders();

  // Start gentle menu music (and unlock immediately on first user interaction if browser blocks autoplay)
  music.playMenu();
  const unlockMenuMusic = () => {
    if (state === 'start') {
      music.playMenu();
    }
    window.removeEventListener('pointerdown', unlockMenuMusic);
    window.removeEventListener('keydown', unlockMenuMusic);
  };
  window.addEventListener('pointerdown', unlockMenuMusic);
  window.addEventListener('keydown', unlockMenuMusic);

  // =========================================================================
  // LIVE INTERACTIVE MINI-SANDBOX DEMO (Start Screen — Press 1/2/3 or click!)
  // =========================================================================
  const DEMO_SCENES = [
    {
      winner: 'melee',
      loser: 'cavalry',
      key: '1',
      prompt: 'Cavalry! Send Pikemen to halt them',
      winText: 'Pikemen halt Cavalry!',
    },
    {
      winner: 'ranged',
      loser: 'melee',
      key: '2',
      prompt: 'Pikemen! Send Archers to snipe them',
      winText: 'Archers snipe Pikemen!',
    },
    {
      winner: 'cavalry',
      loser: 'ranged',
      key: '3',
      prompt: 'Archers! Send Cavalry to rush them',
      winText: 'Cavalry rush Archers!',
    },
  ];

  const demoSim = {
    stepIdx: 0,
    units: [],
    arrows: [],
    sparks: [],
    countersSpawned: false,
    settleTimer: 0,
    elapsed: 0,
    feedback: '',
    feedbackColor: '#fef08a',
    feedbackTimer: 0,
  };

  function spawnDemoCounters() {
    if (demoSim.countersSpawned) return;
    demoSim.countersSpawned = true;
    const scene = DEMO_SCENES[demoSim.stepIdx];
    const rows = [28, 54, 80];
    rows.forEach((ry, i) => {
      demoSim.units.push(
        createUnit({
          team: 'player',
          type: scene.winner,
          x: 24 + (i === 1 ? 12 : 0),
          y: ry,
          marchAngle: 0,
        })
      );
    });
  }

  function handleDemoKeyPress(key) {
    sfx.init();
    const scene = DEMO_SCENES[demoSim.stepIdx];
    if (key === scene.key) {
      if (!demoSim.countersSpawned) {
        spawnDemoCounters();
        sfx.playUnitTrained();
        demoSim.feedback = `NICE! ${scene.winText}`;
        demoSim.feedbackColor = '#4ade80';
        demoSim.feedbackTimer = 2.0;
      }
    } else if (demoSim.countersSpawned) {
      const targetIdx = DEMO_SCENES.findIndex((s) => s.key === key);
      if (targetIdx !== -1) {
        sfx.playSelect();
        startDemoScene(targetIdx);
      }
    } else {
      sfx.playError();
      const winnerName = UNIT_TYPES[scene.winner].name;
      demoSim.feedback = `Try ${winnerName}!`;
      demoSim.feedbackColor = '#fca5a5';
      demoSim.feedbackTimer = 1.25;
    }
  }

  function startDemoScene(idx) {
    demoSim.stepIdx = ((idx % DEMO_SCENES.length) + DEMO_SCENES.length) % DEMO_SCENES.length;
    demoSim.units = [];
    demoSim.arrows = [];
    demoSim.sparks = [];
    demoSim.countersSpawned = false;
    demoSim.settleTimer = 0;
    demoSim.elapsed = 0;
    demoSim.feedback = '';
    demoSim.feedbackTimer = 0;

    demoPills.forEach((p, i) => p.classList.toggle('active', i === demoSim.stepIdx));

    // Spawn the 3 enemy troops first coming in from the RIGHT
    const scene = DEMO_SCENES[demoSim.stepIdx];
    const rows = [28, 54, 80];
    rows.forEach((ry, i) => {
      demoSim.units.push(
        createUnit({
          team: 'enemy',
          type: scene.loser,
          x: 414 - (i === 1 ? 12 : 0),
          y: ry,
          marchAngle: Math.PI,
        })
      );
    });
  }

  // Render crisp unit silhouettes inside the start-screen and pause-screen counter rows
  function renderRowSprites() {
    document.querySelectorAll('canvas.row-sprite').forEach((c) => {
      const rctx = c.getContext('2d');
      if (!rctx) return;
      const unitType = c.dataset.unit;
      const team = c.dataset.team;
      const spec = UNIT_TYPES[unitType];
      if (!spec) return;
      rctx.clearRect(0, 0, c.width, c.height);
      rctx.save();
      rctx.translate(c.width / 2 + (unitType === 'melee' ? -4 : 0), c.height / 2);
      if (team === 'player') rctx.rotate(-0.35);
      else rctx.rotate(0.2);
      const scale = unitType === 'cavalry' ? 0.56 : unitType === 'melee' ? 0.62 : 0.82;
      rctx.scale(scale, scale);
      drawUnitSprite(unitType, team, spec.radius, 0, rctx);
      rctx.restore();
    });
  }
  renderRowSprites();

  demoPills.forEach((pill, idx) => {
    pill.style.cursor = 'pointer';
    pill.addEventListener('click', () => {
      sfx.init();
      if (idx === demoSim.stepIdx && !demoSim.countersSpawned) {
        spawnDemoCounters();
        sfx.playUnitTrained();
        const scene = DEMO_SCENES[demoSim.stepIdx];
        demoSim.feedback = `NICE! ${scene.winText}`;
        demoSim.feedbackColor = '#4ade80';
        demoSim.feedbackTimer = 2.0;
      } else {
        sfx.playSelect();
        startDemoScene(idx);
      }
    });
  });

  if (demoCanvas) {
    demoCanvas.addEventListener('click', () => {
      sfx.init();
      sfx.playSelect();
      startDemoScene(demoSim.stepIdx + 1);
    });
  }

  function stepAndRenderDemo(dt) {
    if (!demoCtx || state !== 'start') return;
    if (demoSim.units.length === 0 && demoSim.elapsed === 0) {
      startDemoScene(0);
    }

    demoSim.elapsed += dt;
    if (demoSim.feedbackTimer > 0) demoSim.feedbackTimer = Math.max(0, demoSim.feedbackTimer - dt);
    const simDt = dt * 1.45; // Slightly brisk preview pace
    const scene = DEMO_SCENES[demoSim.stepIdx];

    // Give the player ~1.8s to press 1/2/3 themselves, then auto-deploy counters so the demo stays lively
    if (!demoSim.countersSpawned && demoSim.elapsed >= 1.8) {
      spawnDemoCounters();
    }

    // Step units using the exact same combat rules (speed, range, cooldown, 3.2× counter mult)
    for (const u of demoSim.units) {
      if (u.hp <= 0) continue;
      if (u.attackTimer > 0) u.attackTimer = Math.max(0, u.attackTimer - simDt);

      let target = null;
      let bestD = Infinity;
      for (const other of demoSim.units) {
        if (other.hp <= 0 || other.team === u.team) continue;
        const d = Math.hypot(other.x - u.x, other.y - u.y);
        if (d < bestD) {
          bestD = d;
          target = other;
        }
      }

      if (!target) {
        // Before counter troops arrive, enemies march steadily leftward from the right edge
        if (u.team === 'enemy' && !demoSim.countersSpawned) {
          u.facing = Math.PI;
          u.x -= u.speed * simDt;
        }
        continue;
      }

      const dx = target.x - u.x;
      const dy = target.y - u.y;
      const dist = Math.hypot(dx, dy) || 1;
      u.facing = Math.atan2(dy, dx);

      const effectiveRange = u.range + target.radius + u.radius;
      if (dist <= effectiveRange) {
        if (u.attackTimer <= 0) {
          u.attackTimer = u.attackCooldown;
          if (u.type === 'ranged') {
            demoSim.arrows.push({
              x: u.x,
              y: u.y,
              vx: (dx / dist) * 245,
              vy: (dy / dist) * 245,
              team: u.team,
              type: u.type,
              damage: u.damage,
              life: 1.0,
            });
          } else {
            const mult = getDamageMultiplier(u.type, target.type, u.team);
            target.hp -= u.damage * mult;
            if (target.hp <= 0) {
              for (let k = 0; k < 7; k++) {
                const a = Math.random() * Math.PI * 2;
                demoSim.sparks.push({
                  x: target.x,
                  y: target.y,
                  vx: Math.cos(a) * (30 + Math.random() * 55),
                  vy: Math.sin(a) * (30 + Math.random() * 55),
                  life: 0.4,
                  maxLife: 0.4,
                  color: '#fde047',
                });
              }
            }
          }
        }
      } else {
        u.x += (dx / dist) * u.speed * simDt;
        u.y += (dy / dist) * u.speed * simDt;
      }
    }

    // Step arrows
    for (let i = demoSim.arrows.length - 1; i >= 0; i--) {
      const p = demoSim.arrows[i];
      p.x += p.vx * simDt;
      p.y += p.vy * simDt;
      p.life -= simDt;
      let hit = false;
      for (const u of demoSim.units) {
        if (u.hp <= 0 || u.team === p.team) continue;
        if (Math.hypot(u.x - p.x, u.y - p.y) <= u.radius + 5) {
          const mult = getDamageMultiplier(p.type, u.type, p.team);
          u.hp -= p.damage * mult;
          if (u.hp <= 0) {
            for (let k = 0; k < 7; k++) {
              const a = Math.random() * Math.PI * 2;
              demoSim.sparks.push({
                x: u.x,
                y: u.y,
                vx: Math.cos(a) * (30 + Math.random() * 55),
                vy: Math.sin(a) * (30 + Math.random() * 55),
                life: 0.4,
                maxLife: 0.4,
                color: '#fde047',
              });
            }
          }
          hit = true;
          break;
        }
      }
      if (hit || p.life <= 0) demoSim.arrows.splice(i, 1);
    }

    // Step death sparks
    for (let i = demoSim.sparks.length - 1; i >= 0; i--) {
      const s = demoSim.sparks[i];
      s.x += s.vx * simDt;
      s.y += s.vy * simDt;
      s.life -= simDt;
      if (s.life <= 0) demoSim.sparks.splice(i, 1);
    }

    demoSim.units = demoSim.units.filter((u) => u.hp > 0);

    // Advance to next matchup shortly after all enemies fall (or after 6.5s max)
    const enemiesLeft = demoSim.units.some((u) => u.team === 'enemy');
    if (!enemiesLeft) {
      demoSim.settleTimer += dt;
      if (demoSim.settleTimer >= 0.9) {
        startDemoScene(demoSim.stepIdx + 1);
      }
    } else if (demoSim.elapsed > 6.5) {
      startDemoScene(demoSim.stepIdx + 1);
    }

    // Render mini-sandbox
    const w = demoCanvas.width;
    const h = demoCanvas.height;
    const dc = demoCtx;
    const bg = dc.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#2a3e28');
    bg.addColorStop(0.5, '#334b30');
    bg.addColorStop(1, '#243522');
    dc.fillStyle = bg;
    dc.fillRect(0, 0, w, h);

    for (const u of demoSim.units) {
      dc.save();
      dc.translate(u.x, u.y);
      dc.fillStyle = 'rgba(0, 0, 0, 0.28)';
      dc.beginPath();
      dc.ellipse(2, 3, u.radius, u.radius * 0.72, 0, 0, Math.PI * 2);
      dc.fill();
      dc.rotate(u.facing);
      drawUnitSprite(u.type, u.team, u.radius, 0, dc);
      dc.restore();

      if (u.hp < u.maxHp) {
        const bw = u.radius * 2.1;
        dc.fillStyle = 'rgba(0, 0, 0, 0.65)';
        dc.fillRect(u.x - bw / 2, u.y - u.radius - 7, bw, 3);
        dc.fillStyle = u.team === 'player' ? '#4ade80' : '#f87171';
        dc.fillRect(u.x - bw / 2, u.y - u.radius - 7, bw * Math.max(0, u.hp / u.maxHp), 3);
      }
    }

    dc.lineCap = 'round';
    for (const p of demoSim.arrows) {
      const a = Math.atan2(p.vy, p.vx);
      dc.save();
      dc.translate(p.x, p.y);
      dc.rotate(a);
      dc.strokeStyle = p.team === 'player' ? '#fef08a' : '#fdba74';
      dc.lineWidth = 2;
      dc.beginPath();
      dc.moveTo(-6, 0);
      dc.lineTo(5, 0);
      dc.stroke();
      dc.restore();
    }

    for (const s of demoSim.sparks) {
      dc.save();
      dc.globalAlpha = Math.max(0, s.life / s.maxLife);
      dc.fillStyle = s.color;
      dc.beginPath();
      dc.arc(s.x, s.y, 2.4, 0, Math.PI * 2);
      dc.fill();
      dc.restore();
    }

    dc.font = '800 11px -apple-system, BlinkMacSystemFont, sans-serif';
    dc.textAlign = 'center';
    dc.textBaseline = 'middle';
    dc.fillStyle = 'rgba(15, 23, 42, 0.78)';
    dc.fillRect(0, h - 22, w, 22);
    const caption =
      demoSim.feedbackTimer > 0
        ? demoSim.feedback
        : demoSim.countersSpawned
        ? scene.winText
        : scene.prompt;
    dc.fillStyle = demoSim.feedbackTimer > 0 ? demoSim.feedbackColor : '#fef08a';
    dc.fillText(caption, w / 2, h - 11);
  }

  // =========================================================================
  // MAIN ANIMATION LOOP
  // =========================================================================
  let lastTime = performance.now();

  const _initParams = new URLSearchParams(window.location.search);
  const _isLocalDev =
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    _initParams.has('speed') ||
    _initParams.has('ai') ||
    _initParams.has('tune');
  let gameSpeed = Math.max(0.5, Math.min(5, parseFloat(_initParams.get('speed')) || 1));

  // =========================================================================
  // LIVE WATCH-AI MODE (?ai=pro | ?ai=balanced | localhost 🤖 AI button / 'A' key)
  // =========================================================================
  const AI_PROFILES = {
    off: null,
    pro: {
      label: 'Pro',
      counterAccuracy: 1.0,
      overbuildRatio: 0.36,
      reactionDelay: 0.04,
      buyAges: true,
      perkMode: 'econ',
      ageReserve: 2,
      reuseTroops: true,
      tankChip: true,
      useRerolls: true,
      proV2: true,
    },
    balanced: {
      label: 'Bal',
      counterAccuracy: 0.95,
      overbuildRatio: 0.42,
      reactionDelay: 0.2,
      buyAges: true,
      perkMode: 'combat',
      ageReserve: 3,
      reuseTroops: true,
      tankChip: true,
      useRerolls: true,
    },
  };

  const _initAiParam = (_initParams.get('ai') || '').toLowerCase();
  let aiMode =
    _initAiParam === 'balanced' || _initAiParam === 'bal'
      ? 'balanced'
      : _initAiParam === '1' || _initAiParam === 'true' || _initAiParam === 'pro'
        ? 'pro'
        : 'off';

  const aiState = {
    cooldown: 0,
    perkTimer: 0,
    cursorX: 0,
    cursorY: 0,
    targetX: 0,
    targetY: 0,
    clickFlash: 0,
    lastAction: '',
    initialized: false,
    lastWave: 0,
    lastQueueAngle: null,
    lastQueueType: null,
    lastQueueIncomplete: false,
    lastQueueBurst: 0,
    lastQueueTarget: 2,
  };

  function angleDeltaAbs(a, b) {
    return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  }

  function stepLiveAI(dt) {
    const profile = AI_PROFILES[aiMode];
    if (!profile) return;

    if (!aiState.initialized) {
      aiState.cursorX = centerX;
      aiState.cursorY = centerY - CASTLE_RADIUS - 60;
      aiState.targetX = aiState.cursorX;
      aiState.targetY = aiState.cursorY;
      aiState.initialized = true;
    }

    if (aiState.clickFlash > 0) aiState.clickFlash = Math.max(0, aiState.clickFlash - dt * 3.5);

    // Smoothly glide virtual AI cursor toward target & hover-collect real coins along the way
    const cdx = aiState.targetX - aiState.cursorX;
    const cdy = aiState.targetY - aiState.cursorY;
    const cdist = Math.hypot(cdx, cdy);
    const cursorSpeed = profile.proV2 ? 2600 : 1250;
    if (cdist > 1) {
      const move = Math.min(cdist, cursorSpeed * dt);
      aiState.cursorX += (cdx / cdist) * move;
      aiState.cursorY += (cdy / cdist) * move;
    }

    if (state === 'playing') {
      // Collect any real dropped coins the AI cursor sweeps over (matches real 68px hoverRadius)
      for (let i = 0; i < coins.length; i++) {
        const c = coins[i];
        if (!c.collecting && Math.hypot(aiState.cursorX - c.x, aiState.cursorY - c.y) <= 68) {
          collectCoin(c);
          if (coinTutorial && coinTutorial.coin === c) coinTutorial = null;
        }
      }

      // Handle Wave 1-3 tutorial pauses
      if (tutorialPause && tutorialPause.active) {
        aiState.cooldown -= dt;
        if (aiState.cooldown <= 0) {
          selectedUnit = tutorialPause.requiredType;
          const sp = tutorialPause.spawn;
          const tx = centerX + Math.cos(sp.angle) * (CASTLE_RADIUS + 110);
          const ty = centerY + Math.sin(sp.angle) * (CASTLE_RADIUS + 110);
          aiState.targetX = tx;
          aiState.targetY = ty;
          aiState.cursorX = tx;
          aiState.cursorY = ty;
          aiState.clickFlash = 1;
          aiState.lastAction = `Deploy ${UNIT_TYPES[selectedUnit].name}`;
          deployTroopAt(tx, ty);
          aiState.lastQueueAngle = sp.angle;
          aiState.lastQueueType = selectedUnit;
          aiState.lastQueueBurst = 1;
          aiState.lastQueueTarget = 2;
          aiState.lastQueueIncomplete = true;
          aiState.cooldown = 0.08;
        }
        return;
      }

      // Handle coin tutorial pause
      if (coinTutorial && coinTutorial.coin) {
        const c = coinTutorial.coin;
        aiState.targetX = c.x;
        aiState.targetY = c.y;
        aiState.lastAction = 'Collect coin';
        if (Math.hypot(aiState.cursorX - c.x, aiState.cursorY - c.y) <= 44) {
          collectCoin(c);
          coinTutorial = null;
        }
        return;
      }

      if (waveState === 'returning') return;

      if (aiState.lastWave !== wave) {
        aiState.lastWave = wave;
        aiState.lastQueueAngle = null;
        aiState.lastQueueType = null;
        aiState.lastQueueIncomplete = false;
        aiState.lastQueueBurst = 0;
        aiState.lastQueueTarget = 2;
      }

      // Decide whether to deploy a troop or sweep a dropped coin
      aiState.cooldown = Math.max(0, aiState.cooldown - dt);
      let didDeploy = false;

      // Use the same 1-click muster buffer available to human players so cursor travel never leaves muster idle
      const aiMaxMusters = profile.proV2 ? MAX_CONCURRENT_MUSTERS + 1 : MAX_CONCURRENT_MUSTERS;
      if (pendingMusters.length < aiMaxMusters && gold >= 1 && aiState.cooldown <= 0) {
        let threatAngle = null;
        let threatType = null;
        const enemies = units.filter((u) => u.team === 'enemy' && u.hp > 0);
        const players = units.filter((u) => u.team === 'player' && u.hp > 0);
        const allSpawned = pendingSpawns.length === 0;
        const hasLiveBoss = enemies.some((e) => e.isBoss);
        const totalEnemyWeight = enemies.reduce(
          (acc, e) => acc + (e.isBoss ? 3.5 * (0.2 + 0.8 * (e.hp / e.maxHp)) : 0.25 + 0.75 * (e.hp / e.maxHp)),
          0
        );
        const healthyPlayers = players.filter((p) => p.hp >= p.maxHp * 0.25).length + pendingMusters.length;
        const uncontestedKeepThreat =
          allSpawned &&
          enemies.some((e) => {
            const d = Math.hypot(e.x - centerX, e.y - centerY);
            const reach =
              CASTLE_RADIUS +
              e.radius +
              (e.type === 'ranged' ? BALANCE.combat.archerCastleRange : BALANCE.combat.meleeCastleRange);
            const ttch = Math.max(0, d - reach) / Math.max(10, e.speed);
            return ttch < 2.2 && !players.some((p) => Math.hypot(p.x - e.x, p.y - e.y) < 150);
          });
        const waveAlreadyWon =
          profile.proV2 &&
          allSpawned &&
          !uncontestedKeepThreat &&
          castle.hp / castle.maxHp > 0.35 &&
          ((!hasLiveBoss &&
            healthyPlayers >= totalEnemyWeight * (wave === MAX_WAVES ? 0.62 : wave === MAX_WAVES - 1 ? 0.52 : 0.44)) ||
            (hasLiveBoss && healthyPlayers >= totalEnemyWeight * (wave === MAX_WAVES ? 1.22 : 1.10)) ||
            (wave <= 4 &&
              !hasLiveBoss &&
              castle.hp / castle.maxHp > 0.45 &&
              healthyPlayers >= totalEnemyWeight * 0.38 &&
              totalEnemyWeight <= 8));
        if (!waveAlreadyWon) {
        // Count troops currently mustering/buffered in the queue as committed friendlies so we never double-order
        const countPendingInArc = (targetAngle, arcWidth, counterType, enemyType) =>
          pendingMusters.reduce((acc, m) => {
            if (angleDeltaAbs(m.angle, targetAngle) >= arcWidth) return acc;
            if (profile.proV2) {
              return acc + (m.type === counterType ? 1.0 : m.type === enemyType ? 0.35 : 0.05);
            }
            return acc + (m.type === counterType ? 1.0 : 0.25);
          }, 0);
        const playerPowerFactor = Math.sqrt(
          mods.globalHpMult * mods.ageDmgMult * (1 / mods.attackCooldownMult)
        );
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
          ? castleAge >= 3 || wave === MAX_WAVES
            ? 0.55
            : profile.overbuildRatio / Math.pow(playerPowerFactor, 0.72)
          : profile.overbuildRatio;

        // Estimate expected leftover counter troops from other flanks (free troops + winning-duel surplus)
        const getExpectedHelpers = (counterType, targetAngle) => {
          let helpers = 0;
          const busyCounters = [];
          for (const p of players) {
            if (p.type !== counterType || p.hp < p.maxHp * 0.35) continue;
            const pa = Math.atan2(p.y - centerY, p.x - centerX);
            if (angleDeltaAbs(pa, targetAngle) < 0.95) continue;
            const nearEnemy = enemies.some((en) => {
              const enA = Math.atan2(en.y - centerY, en.x - centerX);
              return angleDeltaAbs(enA, targetAngle) >= 0.7 && Math.hypot(en.x - p.x, en.y - p.y) < 185;
            });
            if (p.isGuarding || !nearEnemy) {
              helpers += 0.95;
            } else {
              busyCounters.push(p);
            }
          }
          if (busyCounters.length > 0) {
            const otherEnemies = enemies.filter((en) => {
              const enA = Math.atan2(en.y - centerY, en.x - centerX);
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

        // True Lanchester Deathball Pooling (Waves 1-5): pool combined counter budget onto Squad 1 (e.g. 4-5 to #1, 0 to #2)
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
        if (profile.proV2 && aiState.lastQueueAngle !== null && aiState.lastQueueType) {
          const targetEnemyType = UNIT_TYPES[aiState.lastQueueType].beats;
          const sameFlankEnemies = enemies.filter(
            (e) => e.type === targetEnemyType && angleDeltaAbs(Math.atan2(e.y - centerY, e.x - centerX), aiState.lastQueueAngle) < 0.9
          );
          const sameFlankPending = pendingSpawns.some(
            (sp) => sp.type === targetEnemyType && sp.timer <= EARLY_WARNING_LEAD + 1.0 && angleDeltaAbs(sp.angle, aiState.lastQueueAngle) < 0.9
          );
          const stillActive = sameFlankEnemies.length > 0 || sameFlankPending;
          const nowCount =
            players.filter(
              (p) => p.type === aiState.lastQueueType && angleDeltaAbs(Math.atan2(p.y - centerY, p.x - centerX), aiState.lastQueueAngle) < 1.05
            ).length +
            pendingMusters.filter(
              (m) => m.type === aiState.lastQueueType && angleDeltaAbs(m.angle, aiState.lastQueueAngle) < 1.05
            ).length;
          const commitCap = wave >= 8 ? 4 : 3;
          const liveCap = sameFlankPending ? commitCap : Math.min(commitCap, Math.max(2, Math.ceil(sameFlankEnemies.length * 0.55)));
          const commitGoal = Math.min(liveCap, Math.max(2, aiState.lastQueueTarget));
          const needFullCommit =
            (wave >= 4 || players.length + pendingMusters.length <= 2) &&
            (aiState.lastQueueType === 'ranged' || aiState.lastQueueType === 'cavalry' || sameFlankPending || wave >= 5) &&
            nowCount < commitGoal &&
            aiState.lastQueueBurst < commitGoal;
          if (stillActive && ((aiState.lastQueueIncomplete && nowCount < 2) || needFullCommit)) {
            threatAngle = aiState.lastQueueAngle;
            threatType = targetEnemyType;
          }
        }

        let bestUrgency = -Infinity;
        let threatNeeded = 2;
        if (threatType === null) for (const e of enemies) {
          const d = Math.hypot(e.x - centerX, e.y - centerY);
          const ea = Math.atan2(e.y - centerY, e.x - centerX);
          const counterType = UNIT_TYPES[e.type].losesTo;
          const sectorWidth = profile.proV2 ? 1.05 : profile.reuseTroops ? 1.15 : 0.7;
          const inArcFriendlies =
            players.reduce((acc, p) => {
              const pa = Math.atan2(p.y - centerY, p.x - centerX);
              if (angleDeltaAbs(pa, ea) >= sectorWidth) return acc;
              if (profile.proV2) {
                const hpW = p.hp < p.maxHp * 0.25 ? 0.45 : 1.0;
                return acc + (p.type === counterType ? 1.0 : p.type === e.type ? 0.35 : 0.05) * hpW;
              }
              if (profile.reuseTroops) {
                return acc + (p.type === counterType ? 1.0 : p.type === e.type ? 0.45 : 0.15);
              }
              return acc + 1;
            }, 0) + countPendingInArc(ea, sectorWidth, counterType, e.type);
          const helpers = profile.reuseTroops ? getExpectedHelpers(counterType, ea) : 0;
          const helperWeight = profile.proV2
            ? wave <= 3
              ? 1.0
              : d > CASTLE_RADIUS + 170
                ? 0.65
                : 0.3
            : d > CASTLE_RADIUS + 145
              ? 1.0
              : 0.65;
          const sectorFriendlies = inArcFriendlies + helpers * helperWeight;

          const sectorEnemies = enemies.reduce((acc, o) => {
            if (profile.proV2 && o.type !== e.type) return acc;
            const oa = Math.atan2(o.y - centerY, o.x - centerX);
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

          const tooFarToPanic =
            profile.tankChip &&
            earlyEcon &&
            e.type !== 'ranged' &&
            !e.isBoss &&
            d > 265 &&
            (inArcFriendlies >= 2 || helpers >= 0.9);

          const effRatio = profile.proV2 ? typeRatios[e.type] : baseRatio;
          let needed = Math.max(1, Math.ceil(sectorEnemies * effRatio - (profile.tankChip && earlyEcon ? 0.14 : 0)));
          if (profile.proV2 && (sectorEnemies >= 2.4 || (e.type === 'ranged' && sectorEnemies >= 1.5)) && needed < 2) needed = 2;
          if (profile.proV2 && e.isBoss && needed < 3) needed = 3;
          const followupW = d > 220 && helpers < 0.8 ? getFollowupSameTypeWeight(e.type, ea, 0) : 0;
          if (followupW > 0) {
            const poolCap = e.type === 'cavalry' ? 3 : 4;
            const pooled = Math.min(poolCap, Math.ceil((sectorEnemies + followupW * 0.85) * effRatio));
            if (pooled > needed) needed = pooled;
          }
          if (!canTankChip && !tooFarToPanic && sectorFriendlies < needed) {
            let urgency;
            if (profile.proV2) {
              const reach =
                CASTLE_RADIUS +
                e.radius +
                (e.type === 'ranged' ? BALANCE.combat.archerCastleRange : BALANCE.combat.meleeCastleRange);
              const ttch = Math.max(0, d - reach) / Math.max(10, e.speed);
              const cavRush = e.type === 'cavalry' && d < 240 ? 16 : 0;
              const keepDangerBonus = ttch < 2.5 && inArcFriendlies < 1.0 ? 55 : 0;
              let counterTrapPenalty = 0;
              if (e.type === 'ranged') {
                const nearbyPikes = enemies.filter(
                  (en) => en.type === 'melee' && angleDeltaAbs(Math.atan2(en.y - centerY, en.x - centerX), ea) < 0.55
                ).length;
                if (nearbyPikes >= 4) counterTrapPenalty = -58;
              }
              const finishPair = inArcFriendlies >= 0.5 && inArcFriendlies < 2 && needed >= 2 ? 80 : 0;
              const burstSticky =
                aiState.lastQueueAngle !== null &&
                aiState.lastQueueType === counterType &&
                aiState.lastQueueBurst < (counterType === 'cavalry' ? 3 : 2) &&
                angleDeltaAbs(ea, aiState.lastQueueAngle) < 0.45
                  ? counterType === 'cavalry'
                    ? 68
                    : 48
                  : 0;
              urgency =
                120 -
                ttch * 12 +
                (e.type === 'ranged' ? 35 : 0) +
                cavRush +
                keepDangerBonus +
                counterTrapPenalty +
                finishPair +
                burstSticky +
                (e.isBoss ? 38 : 0) +
                (needed - sectorFriendlies) * 6;
            } else {
              urgency =
                1000 - d + (e.type === 'ranged' ? 140 : 0) + (e.isBoss && profile.reuseTroops ? 240 : 0);
            }
            if (urgency > bestUrgency) {
              bestUrgency = urgency;
              threatAngle = ea;
              threatType = e.type;
              threatNeeded = needed;
            }
          }
        }

        if (threatType === null) {
          let bestSpawnScore = -Infinity;
          for (const sp of pendingSpawns) {
            const leadWindow = profile.proV2
              ? wave <= 3
                ? players.length + pendingMusters.length <= 1
                  ? 4.2
                  : 1.5
                : EARLY_WARNING_LEAD + 1.0
              : profile.tankChip
                ? wave <= 3
                  ? 2.5
                  : 4.2
                : profile.reuseTroops
                  ? 3.8
                  : EARLY_WARNING_LEAD;
            if (sp.timer <= leadWindow) {
              const counterType = UNIT_TYPES[sp.type].losesTo;
              const spArc = profile.reuseTroops ? 1.0 : 0.7;
              const inArcFriendlies =
                players.reduce((acc, p) => {
                  const pa = Math.atan2(p.y - centerY, p.x - centerX);
                  if (angleDeltaAbs(pa, sp.angle) >= spArc) return acc;
                  if (profile.reuseTroops) return acc + (p.type === counterType ? 1.0 : 0.15);
                  return acc + 1;
                }, 0) + countPendingInArc(sp.angle, spArc, counterType, sp.type);
              const helpers = profile.reuseTroops ? getExpectedHelpers(counterType, sp.angle) : 0;
              const helperMult = profile.proV2 && wave >= 4 ? (wave >= 8 ? 0.2 : 0.45) : 1.0;
              const sectorFriendlies = inArcFriendlies + helpers * helperMult;
              const spWeight = sp.count + (sp.isBoss && profile.reuseTroops ? 3.5 : 0);
              const effRatio = profile.proV2
                ? typeRatios[sp.type] * (wave === MAX_WAVES ? 1.00 : 0.92)
                : baseRatio * 0.72;
              let needed = Math.max(1, Math.ceil(spWeight * effRatio));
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
                    aiState.lastQueueAngle !== null &&
                    aiState.lastQueueType === counterType &&
                    aiState.lastQueueBurst < (counterType === 'cavalry' ? 3 : 2) &&
                    angleDeltaAbs(sp.angle, aiState.lastQueueAngle) < 0.45
                      ? 40
                      : 0;
                  const score = 120 - sp.timer * 18 + finishPair + burstSticky + (sp.type === 'ranged' ? 24 : 0) + (sp.isBoss ? 18 : 0);
                  if (score > bestSpawnScore) {
                    bestSpawnScore = score;
                    threatAngle = sp.angle;
                    threatType = sp.type;
                    threatNeeded = needed;
                  }
                } else {
                  threatAngle = sp.angle;
                  threatType = sp.type;
                  break;
                }
              }
            }
          }
        }

        // Wave 10, Age III surplus, or emergency low-HP spending: stop surplus dumping once standing army already covers live + pending enemies!
        const pendingWeight = pendingSpawns.reduce((acc, sp) => acc + sp.count + (sp.isBoss ? 3.5 : 0), 0);
        const needSurplus =
          (!allSpawned && healthyPlayers < (totalEnemyWeight + pendingWeight) * (wave === MAX_WAVES ? 0.68 : wave === MAX_WAVES - 1 ? 0.54 : 0.44)) ||
          (wave >= 9
            ? totalEnemyWeight > Math.max(9, healthyPlayers * 0.90) || (hasLiveBoss && healthyPlayers < totalEnemyWeight * 1.22)
            : totalEnemyWeight > healthyPlayers * 1.12);
        if (
          threatType === null &&
          profile.proV2 &&
          needSurplus &&
          (wave === MAX_WAVES || (castleAge >= 3 && gold >= 10) || (emergencySpend && gold >= 8))
        ) {
          let bestDef = -Infinity;
          for (const e of enemies) {
            const d = Math.hypot(e.x - centerX, e.y - centerY);
            const ea = Math.atan2(e.y - centerY, e.x - centerX);
            const ct = UNIT_TYPES[e.type].losesTo;
            const inArc =
              players.reduce(
                (acc, p) => (angleDeltaAbs(Math.atan2(p.y - centerY, p.x - centerX), ea) < 1.0 && p.type === ct ? acc + 1 : acc),
                0
              ) + countPendingInArc(ea, 1.0, ct, e.type);
            const st = enemies.reduce((acc, o) => {
              if (o.type !== e.type || angleDeltaAbs(Math.atan2(o.y - centerY, o.x - centerX), ea) >= 0.65) return acc;
              const hpFrac = Math.max(0, Math.min(1, o.hp / o.maxHp));
              return acc + (o.isBoss ? 3.5 * (0.2 + 0.8 * hpFrac) : 0.25 + 0.75 * hpFrac);
            }, 0);
            if (!e.isBoss && (st < 5.0 || d > (wave >= 9 ? 310 : 280) || (allSpawned && enemies.length <= 10))) continue;
            const closeCounters = players.filter((p) => p.type === ct && Math.hypot(p.x - e.x, p.y - e.y) < 130).length;
            if (!e.isBoss && closeCounters >= Math.max(3, Math.ceil(st * 0.42))) continue;
            const surplusCap = wave === MAX_WAVES ? (e.isBoss ? 1.04 : 0.70) : wave === MAX_WAVES - 1 ? (e.isBoss ? 0.96 : 0.64) : (e.isBoss ? 0.86 : 0.48);
            if (inArc >= st * surplusCap) continue;
            const reach =
              CASTLE_RADIUS +
              e.radius +
              (e.type === 'ranged' ? BALANCE.combat.archerCastleRange : BALANCE.combat.meleeCastleRange);
            const ttch = Math.max(0, d - reach) / Math.max(10, e.speed);
            const cavTrap =
              e.type === 'ranged' &&
              enemies.filter((en) => en.type === 'melee' && angleDeltaAbs(Math.atan2(en.y - centerY, en.x - centerX), ea) < 0.55).length >= 4
                ? -55
                : 0;
            const burstSticky =
              aiState.lastQueueAngle !== null &&
              aiState.lastQueueType === ct &&
              aiState.lastQueueBurst < (ct === 'cavalry' ? 4 : 3) &&
              angleDeltaAbs(ea, aiState.lastQueueAngle) < 0.45
                ? ct === 'cavalry'
                  ? 58
                  : 38
                : 0;
            const s = (st * 0.72 - inArc) * 11 - ttch * 16 + cavTrap + burstSticky + (e.type === 'ranged' ? 24 : 0) + (e.isBoss ? 32 : 0);
            if (s > bestDef) {
              bestDef = s;
              threatAngle = ea;
              threatType = e.type;
              threatNeeded = Math.max(2, Math.ceil(st * 0.72));
            }
          }
          for (const sp of pendingSpawns) {
            if (sp.timer > (wave === MAX_WAVES ? 4.4 : 3.6)) continue;
            const ct = UNIT_TYPES[sp.type].losesTo;
            const inArc =
              players.reduce(
                (acc, p) => (angleDeltaAbs(Math.atan2(p.y - centerY, p.x - centerX), sp.angle) < 1.0 && p.type === ct ? acc + 1 : acc),
                0
              ) + countPendingInArc(sp.angle, 1.0, ct, sp.type);
            const st = sp.count + (sp.isBoss ? 3.5 : 0);
            if (inArc >= st * (wave === MAX_WAVES ? 0.68 : wave === MAX_WAVES - 1 ? 0.56 : 0.45)) continue;
            const s = (st * 0.65 - inArc) * 12 - sp.timer * 10 + (sp.type === 'ranged' ? 24 : 0) + (sp.isBoss ? 22 : 0);
            if (s > bestDef) {
              bestDef = s;
              threatAngle = sp.angle;
              threatType = sp.type;
              threatNeeded = Math.max(2, Math.ceil(st * 0.65));
            }
          }
          if (threatType === null && pendingSpawns.length > 0 && wave === MAX_WAVES) {
            const sp = pendingSpawns.reduce((a, b) => (a.timer < b.timer ? a : b));
            const ct = UNIT_TYPES[sp.type].losesTo;
            const inArc =
              players.reduce(
                (acc, p) => (angleDeltaAbs(Math.atan2(p.y - centerY, p.x - centerX), sp.angle) < 1.0 && p.type === ct ? acc + 1 : acc),
                0
              ) + countPendingInArc(sp.angle, 1.0, ct, sp.type);
            const st = sp.count + (sp.isBoss ? 3.5 : 0);
            if (sp.timer <= 5.5 && inArc < st * 0.68) {
              threatAngle = sp.angle;
              threatType = sp.type;
              threatNeeded = Math.max(2, Math.ceil(st * 0.65));
            }
          }
        }

        if (threatType) {
          let chooseType = UNIT_TYPES[threatType].losesTo;
          if (Math.random() > profile.counterAccuracy) {
            chooseType = UNIT_KEYS[Math.floor(Math.random() * 3)];
          }
          // Flank-Offsetting on mixed flanks: offset ~10° (0.18 rad) away from live enemy counters within 0.5 rad (stays 100% inside lane-lock)
          // Never re-offset a locked pair/burst angle so full squads stay tightly grouped together!
          let deployAngle = threatAngle;
          if (profile.proV2 && !(aiState.lastQueueAngle !== null && aiState.lastQueueAngle === threatAngle)) {
            const myCounter = UNIT_TYPES[chooseType].losesTo;
            let leftDanger = 0;
            let rightDanger = 0;
            for (const en of enemies) {
              if (en.type !== myCounter) continue;
              const enA = Math.atan2(en.y - centerY, en.x - centerX);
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
          selectedUnit = chooseType;
          // Side-by-side formation spread (~24px lateral spacing at rally ring) so pairs stand shoulder-to-shoulder instead of single-file
          const sideSpread =
            profile.proV2 &&
            aiState.lastQueueAngle !== null &&
            aiState.lastQueueType === chooseType &&
            angleDeltaAbs(deployAngle, aiState.lastQueueAngle) < 0.45
              ? aiState.lastQueueBurst % 2 === 1
                ? 0.16
                : -0.16
              : 0;
          const clickAngle = deployAngle + sideSpread;
          const tx = centerX + Math.cos(clickAngle) * (CASTLE_RADIUS + 95);
          const ty = centerY + Math.sin(clickAngle) * (CASTLE_RADIUS + 95);
          aiState.targetX = tx;
          aiState.targetY = ty;
          const clickSnap = profile.proV2 ? 68 : 46;
          if (Math.hypot(aiState.cursorX - tx, aiState.cursorY - ty) <= clickSnap) {
            aiState.clickFlash = 1;
            aiState.lastAction = `${UNIT_TYPES[chooseType].icon} ${UNIT_TYPES[chooseType].name}`;
            deployTroopAt(tx, ty);
            aiState.cooldown = profile.reactionDelay;
            const nowInArc =
              players.filter((p) => p.type === chooseType && angleDeltaAbs(Math.atan2(p.y - centerY, p.x - centerX), deployAngle) < 1.05).length +
              pendingMusters.filter((m) => m.type === chooseType && angleDeltaAbs(m.angle, deployAngle) < 1.05).length;
            if (
              aiState.lastQueueAngle !== null &&
              aiState.lastQueueType === chooseType &&
              angleDeltaAbs(deployAngle, aiState.lastQueueAngle) < 0.45
            ) {
              aiState.lastQueueBurst++;
            } else {
              aiState.lastQueueBurst = 1;
              aiState.lastQueueTarget = threatNeeded;
            }
            aiState.lastQueueAngle = deployAngle;
            aiState.lastQueueType = chooseType;
            aiState.lastQueueIncomplete = nowInArc < 2;
            didDeploy = true;
          }
        }
        }
      }

      // Smart Coin-Sweep Pathing: swoop for dropped coin clusters whenever not actively clicking to deploy
      if (!didDeploy) {
        let bestCoin = null;
        let bestScore = -Infinity;
        // Estimate next flank anchor for path-aware sweeping
        let nextX = centerX;
        let nextY = centerY;
        if (pendingSpawns.length > 0) {
          const sp = pendingSpawns.reduce((a, b) => (a.timer < b.timer ? a : b));
          nextX = centerX + Math.cos(sp.angle) * (CASTLE_RADIUS + 95);
          nextY = centerY + Math.sin(sp.angle) * (CASTLE_RADIUS + 95);
        }
        for (let i = 0; i < coins.length; i++) {
          const c = coins[i];
          if (c.collecting) continue;
          const dCursor = Math.hypot(c.x - aiState.cursorX, c.y - aiState.cursorY);
          if (!profile.proV2) {
            if (-dCursor > bestScore) {
              bestScore = -dCursor;
              bestCoin = c;
            }
            continue;
          }
          let cluster = 0;
          for (let j = 0; j < coins.length; j++) {
            if (i === j || coins[j].collecting) continue;
            if (Math.hypot(coins[j].x - c.x, coins[j].y - c.y) <= 85) cluster++;
          }
          const dNext = Math.hypot(c.x - nextX, c.y - nextY);
          const score = cluster * 95 - dCursor - dNext * 0.3;
          if (score > bestScore) {
            bestScore = score;
            bestCoin = c;
          }
        }
        if (bestCoin) {
          aiState.targetX = bestCoin.x;
          aiState.targetY = bestCoin.y;
          aiState.lastAction = '🪙 Sweeping coins';
        }
      }
    } else if (state === 'perk') {
      aiState.perkTimer += dt;
      if (aiState.perkTimer >= 0.75 && !perkChoicesEl.classList.contains('perk-locked')) {
        aiState.perkTimer = 0;
        const nextAge = AGES[castleAge];
        const emergencyHeal = castle.hp / castle.maxHp < 0.5;
        const effReserve = profile.proV2
          ? wave === MAX_WAVES - 1
            ? 0
            : emergencyHeal
              ? 1
              : 4
          : profile.ageReserve ?? 4;
        if (nextAge && Math.floor(gold) >= nextAge.cost + effReserve && profile.buyAges) {
          upgradeCastleAge();
          aiState.lastAction = `Age ${nextAge.roman}!`;
        }
        if (perkChoices.length > 0) {
          const taxCount = activePerks.tax_collectors || 0;
          const qmCount = activePerks.quartermaster || 0;
          const swiftCount = activePerks.swift_muster || 0;
          const cmCount = activePerks.counter_mastery || 0;
          const cavPowCount = activePerks.cavalry_power || 0;
          const needPreW10Repair = wave === MAX_WAVES - 1 && castle.hp / castle.maxHp < 0.88;
          const prio = profile.proV2
            ? castle.hp / castle.maxHp < 0.42 || needPreW10Repair
              ? ['castle_repair', 'volley_drills', 'swift_muster', 'cavalry_power', 'counter_mastery', 'forged_armor']
              : wave <= 4 && taxCount + qmCount < 2
                ? ['tax_collectors', 'quartermaster', 'counter_mastery', 'swift_muster', 'cavalry_power', 'archer_power', 'melee_power', 'volley_drills', 'forged_armor', 'war_drums']
                : cmCount < 1
                  ? ['counter_mastery', 'swift_muster', 'volley_drills', 'cavalry_power', 'archer_power', 'melee_power', 'forged_armor', 'war_drums', 'tax_collectors', 'quartermaster']
                  : swiftCount < 3
                    ? ['swift_muster', 'volley_drills', 'cavalry_power', 'archer_power', 'melee_power', 'forged_armor', 'counter_mastery', 'war_drums', 'tax_collectors', 'quartermaster']
                    : cavPowCount < 1
                      ? ['cavalry_power', 'volley_drills', 'archer_power', 'melee_power', 'forged_armor', 'counter_mastery', 'war_drums', 'swift_muster', 'castle_repair']
                      : ['volley_drills', 'archer_power', 'melee_power', 'forged_armor', 'cavalry_power', 'counter_mastery', 'war_drums', 'swift_muster', 'castle_repair']
            : castle.hp / castle.maxHp < 0.45
              ? ['castle_repair', 'swift_muster', 'volley_drills', 'forged_armor', 'tax_collectors']
              : profile.perkMode === 'econ' && wave <= 5
                ? ['tax_collectors', 'quartermaster', 'swift_muster', 'volley_drills', 'forged_armor', 'counter_mastery']
                : ['swift_muster', 'volley_drills', 'forged_armor', 'counter_mastery', 'melee_power', 'cavalry_power'];
          const topTier = new Set(
            prio.slice(0, profile.proV2 ? (needPreW10Repair || (castleAge >= 3 && swiftCount < 2) ? 1 : castleAge >= 3 ? (swiftCount < 3 ? 2 : 3) : 2) : 3)
          );
          const nextA = AGES[castleAge];
          const canReroll =
            profile.useRerolls &&
            gold >= PERK_REROLL_COST &&
            (profile.proV2
              ? !nextA
                ? gold >= 10
                : (needPreW10Repair && gold >= 12) || gold >= nextA.cost + 8
              : !nextA
                ? gold >= 8
                : gold >= nextA.cost + 10);
          if (canReroll && !perkChoices.some((c) => topTier.has(c.id))) {
            rerollPerks();
            return;
          }
          const ranked = [...perkChoices].sort(
            (a, b) =>
              (prio.indexOf(a.id) === -1 ? 99 : prio.indexOf(a.id)) -
              (prio.indexOf(b.id) === -1 ? 99 : prio.indexOf(b.id))
          );
          selectPerk(ranked[0]);
        }
      }
    } else {
      aiState.perkTimer = 0;
    }
  }

  function drawAiCursor() {
    if (aiMode === 'off' || state !== 'playing' || !aiState.initialized) return;
    ctx.save();
    ctx.translate(aiState.cursorX, aiState.cursorY);

    // Subtle click ripple
    if (aiState.clickFlash > 0) {
      const r = 9 + (1 - aiState.clickFlash) * 20;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(56, 189, 248, ${aiState.clickFlash * 0.35})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Translucent targeting ring
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.38)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Soft center dot
    ctx.beginPath();
    ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(224, 242, 254, 0.45)';
    ctx.fill();

    ctx.restore();
  }

  if (_isLocalDev && _initParams.get('hidebar') !== '1') {
    const hudRight = document.querySelector('.hud-right');
    if (hudRight) {
      const speedSteps = [1, 1.5, 2, 3];
      const speedBtn = document.createElement('button');
      speedBtn.type = 'button';
      speedBtn.className = 'icon-btn';
      speedBtn.title = 'Cycle Game Speed (F)';
      speedBtn.style.cssText = 'width:auto;padding:0 10px;font-size:12px;font-weight:800;letter-spacing:0.02em;';
      const renderSpeedBtn = () => {
        speedBtn.textContent = `⏩ ${gameSpeed}×`;
        speedBtn.style.color = gameSpeed > 1 ? '#fde047' : '';
        speedBtn.style.borderColor = gameSpeed > 1 ? 'rgba(251, 191, 36, 0.7)' : '';
      };
      const cycleSpeed = () => {
        const idx = speedSteps.indexOf(gameSpeed);
        gameSpeed = speedSteps[(idx + 1) % speedSteps.length];
        renderSpeedBtn();
      };
      speedBtn.addEventListener('click', cycleSpeed);
      window.addEventListener('keydown', (e) => {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
        if (e.key === 'f' || e.key === 'F') cycleSpeed();
      });
      renderSpeedBtn();
      hudRight.insertBefore(speedBtn, hudRight.firstChild);

      // Watch-AI toggle button
      const aiModes = ['off', 'pro', 'balanced'];
      const aiBtn = document.createElement('button');
      aiBtn.type = 'button';
      aiBtn.className = 'icon-btn';
      aiBtn.title = 'Toggle Live Watch-AI (A)';
      aiBtn.style.cssText = 'width:auto;padding:0 10px;font-size:12px;font-weight:800;letter-spacing:0.02em;';
      const renderAiBtn = () => {
        const active = aiMode !== 'off';
        aiBtn.textContent = active ? `🤖 ${AI_PROFILES[aiMode].label}` : '🤖 AI';
        aiBtn.style.color = active ? '#38bdf8' : '';
        aiBtn.style.borderColor = active ? 'rgba(56, 189, 248, 0.75)' : '';
      };
      const cycleAi = () => {
        const idx = aiModes.indexOf(aiMode);
        aiMode = aiModes[(idx + 1) % aiModes.length];
        aiState.cooldown = 0;
        aiState.perkTimer = 0;
        renderAiBtn();
      };
      aiBtn.addEventListener('click', cycleAi);
      window.addEventListener('keydown', (e) => {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
        if (e.key === 'a' || e.key === 'A') cycleAi();
      });
      renderAiBtn();
      hudRight.insertBefore(aiBtn, hudRight.firstChild);

      // =====================================================================
      // LIVE TESTER / BALANCE TUNER PANEL (⚙️ Tune button or 'T' key / ?tune=1)
      // =====================================================================
      const STORAGE_KEY = 'fortress_balance_overrides_v2';
      const deepMerge = (target, src) => {
        if (!src || typeof src !== 'object') return;
        for (const [k, v] of Object.entries(src)) {
          if (Array.isArray(v) && Array.isArray(target[k])) {
            v.forEach((item, idx) => {
              if (item && typeof item === 'object' && target[k][idx]) deepMerge(target[k][idx], item);
            });
          } else if (v && typeof v === 'object' && target[k] && typeof target[k] === 'object') {
            deepMerge(target[k], v);
          } else if (v !== undefined) {
            target[k] = v;
          }
        }
      };

      // Restore any saved tester overrides from localStorage
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          deepMerge(BALANCE, JSON.parse(saved));
          syncBalanceFromConfig();
          castle.maxHp = CASTLE_MAX_HP;
          castle.hp = CASTLE_MAX_HP;
          gold = STARTING_GOLD;
        }
      } catch (_) {}

      const saveOverrides = () => {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(BALANCE));
        } catch (_) {}
      };

      const tunerPanel = document.createElement('div');
      tunerPanel.id = 'tester-tuner-panel';
      tunerPanel.style.cssText =
        'position:fixed;top:58px;right:14px;width:300px;max-height:calc(100vh - 76px);overflow-y:auto;' +
        'background:rgba(15,23,42,0.95);border:1px solid rgba(148,163,184,0.35);border-radius:12px;' +
        'padding:12px 14px;color:#e2e8f0;font:600 12px/1.35 -apple-system,BlinkMacSystemFont,sans-serif;' +
        'z-index:9999;box-shadow:0 14px 36px rgba(0,0,0,0.55);display:none;';

      const FIELDS = [
        { section: 'Combat' },
        { label: 'Homing Arrows', path: ['combat', 'homingArrows'], type: 'bool' },
        { label: 'Counter Mult', path: ['combat', 'baseCounterMult'], min: 1.5, max: 5, step: 0.1 },
        { label: 'Disadvantage Mult', path: ['combat', 'disadvantageMult'], min: 0.2, max: 1.0, step: 0.02 },
        { label: 'Arrow Speed', path: ['combat', 'arrowSpeed'], min: 150, max: 500, step: 10 },
        { label: 'Archer Castle Range', path: ['combat', 'archerCastleRange'], min: 20, max: 140, step: 5 },
        { section: 'Economy & Keep' },
        { label: 'Starting Gold', path: ['economy', 'startingGold'], min: 4, max: 30, step: 1 },
        { label: 'Castle Max HP', path: ['economy', 'castleMaxHp'], min: 300, max: 1500, step: 50 },
        { label: 'Wave Regen %', path: ['economy', 'waveRegenPct'], min: 0, max: 0.5, step: 0.05 },
        { label: 'Max Concurrent Musters', path: ['economy', 'maxConcurrentMusters'], min: 1, max: 4, step: 1 },
        { label: 'Age II Cost', path: ['ages', 1, 'cost'], min: 8, max: 40, step: 1 },
        { label: 'Age III Cost', path: ['ages', 2, 'cost'], min: 20, max: 100, step: 2 },
        { section: 'Troops (Build / HP / DMG)' },
        { label: 'Pikeman Build (s)', path: ['units', 'melee', 'buildTime'], min: 0.3, max: 2.0, step: 0.05 },
        { label: 'Archer Build (s)', path: ['units', 'ranged', 'buildTime'], min: 0.3, max: 2.0, step: 0.05 },
        { label: 'Cavalry Build (s)', path: ['units', 'cavalry', 'buildTime'], min: 0.3, max: 2.0, step: 0.05 },
        { label: 'Pikeman HP', path: ['units', 'melee', 'hp'], min: 60, max: 260, step: 5 },
        { label: 'Archer HP', path: ['units', 'ranged', 'hp'], min: 40, max: 180, step: 4 },
        { label: 'Cavalry HP', path: ['units', 'cavalry', 'hp'], min: 60, max: 220, step: 4 },
        { label: 'Pikeman DMG', path: ['units', 'melee', 'damage'], min: 8, max: 40, step: 1 },
        { label: 'Archer DMG', path: ['units', 'ranged', 'damage'], min: 6, max: 35, step: 1 },
        { label: 'Cavalry DMG', path: ['units', 'cavalry', 'damage'], min: 8, max: 40, step: 1 },
        { section: 'Wave Scaling' },
        { label: 'Count Scale Mult', path: ['waves', 'countScaleMult'], min: 0.5, max: 2.5, step: 0.05 },
        { label: 'Count Scale Power', path: ['waves', 'countScalePower'], min: 1.0, max: 2.4, step: 0.05 },
        { label: 'Stagger Base (s)', path: ['waves', 'staggerBase'], min: 2.0, max: 7.0, step: 0.2 },
        { label: 'Stagger Min (s)', path: ['waves', 'staggerMin'], min: 0.5, max: 2.5, step: 0.05 },
      ];

      const getAt = (obj, p) => p.reduce((acc, key) => acc[key], obj);
      const setAt = (obj, p, val) => {
        let cur = obj;
        for (let i = 0; i < p.length - 1; i++) cur = cur[i === p.length - 1 ? p[i] : p[i]];
        cur[p[p.length - 1]] = val;
      };

      const renderTunerContents = () => {
        tunerPanel.innerHTML = '';
        const hdr = document.createElement('div');
        hdr.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid rgba(148,163,184,0.2);';
        hdr.innerHTML = '<span style="font-size:13px;font-weight:800;color:#fde047;">⚙️ Balance Tester</span><span style="font-size:10px;color:#94a3b8;">shared w/ balance.js</span>';
        tunerPanel.appendChild(hdr);

        for (const f of FIELDS) {
          if (f.section) {
            const sec = document.createElement('div');
            sec.textContent = f.section.toUpperCase();
            sec.style.cssText = 'margin:10px 0 4px;font-size:10px;letter-spacing:0.08em;color:#94a3b8;font-weight:800;';
            tunerPanel.appendChild(sec);
            continue;
          }
          const row = document.createElement('label');
          row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px;margin:4px 0;';
          const lbl = document.createElement('span');
          lbl.textContent = f.label;
          lbl.style.cssText = 'color:#cbd5e1;flex:1;';
          row.appendChild(lbl);

          const curVal = getAt(BALANCE, f.path);
          if (f.type === 'bool') {
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = !!curVal;
            cb.style.cssText = 'width:16px;height:16px;accent-color:#38bdf8;cursor:pointer;';
            cb.addEventListener('change', () => {
              setAt(BALANCE, f.path, cb.checked);
              syncBalanceFromConfig();
              saveOverrides();
            });
            row.appendChild(cb);
          } else {
            const num = document.createElement('input');
            num.type = 'number';
            num.min = String(f.min);
            num.max = String(f.max);
            num.step = String(f.step);
            num.value = String(curVal);
            num.style.cssText =
              'width:72px;padding:3px 6px;border-radius:6px;border:1px solid rgba(148,163,184,0.35);' +
              'background:#0f172a;color:#f8fafc;font:700 12px monospace;text-align:right;';
            num.addEventListener('change', () => {
              const v = parseFloat(num.value);
              if (!Number.isFinite(v)) return;
              setAt(BALANCE, f.path, v);
              syncBalanceFromConfig();
              saveOverrides();
              updateHUD();
            });
            row.appendChild(num);
          }
          tunerPanel.appendChild(row);
        }

        const btnRow = document.createElement('div');
        btnRow.style.cssText = 'display:flex;gap:6px;margin-top:12px;padding-top:8px;border-top:1px solid rgba(148,163,184,0.2);';
        const mkBtn = (text, bg, onClick) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = text;
          b.style.cssText = `flex:1;padding:6px 6px;border-radius:7px;border:none;background:${bg};color:#0f172a;font:800 11px -apple-system,sans-serif;cursor:pointer;`;
          b.addEventListener('click', onClick);
          return b;
        };

        btnRow.appendChild(
          mkBtn('Restart', '#38bdf8', () => {
            syncBalanceFromConfig();
            sfx.init();
            resetGame();
          })
        );
        const copyBtn = mkBtn('Copy JSON', '#fde047', () => {
          const text = JSON.stringify(BALANCE, null, 2);
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => {
              copyBtn.textContent = 'Copied!';
              setTimeout(() => (copyBtn.textContent = 'Copy JSON'), 1200);
            });
          } else {
            console.log(text);
          }
        });
        btnRow.appendChild(copyBtn);
        btnRow.appendChild(
          mkBtn('Reset', '#94a3b8', () => {
            if (typeof window.createDefaultFortressBalance === 'function') {
              deepMerge(BALANCE, window.createDefaultFortressBalance());
            }
            try {
              localStorage.removeItem(STORAGE_KEY);
            } catch (_) {}
            syncBalanceFromConfig();
            renderTunerContents();
            updateHUD();
          })
        );
        tunerPanel.appendChild(btnRow);
      };

      document.body.appendChild(tunerPanel);

      const tuneBtn = document.createElement('button');
      tuneBtn.type = 'button';
      tuneBtn.className = 'icon-btn';
      tuneBtn.title = 'Toggle Balance Tester (T)';
      tuneBtn.style.cssText = 'width:auto;padding:0 10px;font-size:12px;font-weight:800;letter-spacing:0.02em;';
      let tunerOpen = _initParams.get('tune') === '1';
      const renderTuneBtn = () => {
        tuneBtn.textContent = '⚙️ Tune';
        tuneBtn.style.color = tunerOpen ? '#fde047' : '';
        tuneBtn.style.borderColor = tunerOpen ? 'rgba(251, 191, 36, 0.7)' : '';
        tunerPanel.style.display = tunerOpen ? 'block' : 'none';
        if (tunerOpen) renderTunerContents();
      };
      const toggleTuner = () => {
        tunerOpen = !tunerOpen;
        renderTuneBtn();
      };
      tuneBtn.addEventListener('click', toggleTuner);
      window.addEventListener('keydown', (e) => {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
        if (e.key === 't' || e.key === 'T') toggleTuner();
      });
      renderTuneBtn();
      hudRight.insertBefore(tuneBtn, hudRight.firstChild);
    }
  }

  // Auto-start immediately when launched with ?ai=pro or ?ai=balanced
  if (_initParams.has('ai') && aiMode !== 'off' && !_initParams.has('sandbox')) {
    setTimeout(() => {
      if (state === 'start') {
        btnStart.click();
      }
    }, 150);
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (state === 'playing') {
      const totalDt = dt * gameSpeed;
      const steps = Math.max(1, Math.ceil(gameSpeed));
      const subDt = totalDt / steps;
      for (let s = 0; s < steps; s++) {
        if (state !== 'playing') break;
        if (aiMode !== 'off') stepLiveAI(subDt);
        update(subDt);
      }
    } else {
      time += dt;
      if (state === 'perk') {
        if (aiMode !== 'off') stepLiveAI(dt);
        for (let i = particles.length - 1; i >= 0; i--) {
          const pt = particles[i];
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vx *= 0.94;
          pt.vy *= 0.94;
          pt.life -= dt;
          if (pt.life <= 0) particles.splice(i, 1);
        }
        for (let i = floatingTexts.length - 1; i >= 0; i--) {
          const ft = floatingTexts[i];
          ft.y += ft.vy * dt;
          ft.life -= dt;
          if (ft.life <= 0) floatingTexts.splice(i, 1);
        }
      } else if (state === 'start') {
        stepMenuBackgroundBattle(dt);
        stepAndRenderDemo(dt);
      }
    }

    render();
    requestAnimationFrame(loop);
  }

  // =========================================================================
  // HOME SCREEN LIVE BACKGROUND BATTLES (real update() engine, visible outer flanks)
  // =========================================================================
  let menuAttractActive = false;
  const menuBgState = {
    initialized: false,
    spawnTimer: 0,
  };

  function spawnVisibleMenuBattle(side, immediate = false) {
    // Pick random battleground points anywhere across the visible left/right/top/bottom regions of the map
    const pad = 65;
    let cx, cy;
    if (side === 'left') {
      cx = pad + Math.random() * Math.max(80, width * 0.28 - pad);
      cy = pad + Math.random() * Math.max(80, height - pad * 2);
    } else if (side === 'right') {
      cx = width - pad - Math.random() * Math.max(80, width * 0.28 - pad);
      cy = pad + Math.random() * Math.max(80, height - pad * 2);
    } else {
      cx = pad + Math.random() * Math.max(80, width - pad * 2);
      cy = Math.random() < 0.5 ? pad + Math.random() * 70 : height - pad - Math.random() * 70;
    }

    // Check which side is currently winning in THIS region (left vs right) so neither flank snowballs
    let playerAlive = 0;
    let enemyAlive = 0;
    const playerTypes = { melee: 0, ranged: 0, cavalry: 0 };
    const enemyTypes = { melee: 0, ranged: 0, cavalry: 0 };
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.hp <= 0) continue;
      if (side === 'left' && u.x >= centerX) continue;
      if (side === 'right' && u.x < centerX) continue;
      if (u.team === 'player') {
        playerAlive++;
        playerTypes[u.type]++;
      } else {
        enemyAlive++;
        enemyTypes[u.type]++;
      }
    }

    const dominantOf = (counts) =>
      UNIT_KEYS.reduce((best, k) => (counts[k] > counts[best] ? k : best), UNIT_KEYS[Math.floor(Math.random() * 3)]);

    const clashAngle = Math.random() * Math.PI * 2;
    const tx = -Math.sin(clashAngle);
    const ty = Math.cos(clashAngle);
    const sep = immediate ? 48 : 88;

    let enemyType = UNIT_KEYS[Math.floor(Math.random() * 3)];
    let playerType = UNIT_KEYS[Math.floor(Math.random() * 3)];
    let eCount = 3 + Math.floor(Math.random() * 2);
    let pCount = 3 + Math.floor(Math.random() * 2);

    if (!immediate && playerAlive >= enemyAlive + 3) {
      // Blue is snowballing -> spawn red counter reinforcements only (or heavier red wave)
      enemyType = UNIT_TYPES[dominantOf(playerTypes)].losesTo;
      eCount = Math.min(7, 4 + Math.floor((playerAlive - enemyAlive) / 2));
      pCount = 0;
    } else if (!immediate && enemyAlive >= playerAlive + 3) {
      // Red is snowballing -> spawn blue counter reinforcements only (or heavier blue wave)
      playerType = UNIT_TYPES[dominantOf(enemyTypes)].losesTo;
      pCount = Math.min(7, 4 + Math.floor((enemyAlive - playerAlive) / 2));
      eCount = 0;
    }

    const eSpec = UNIT_TYPES[enemyType];
    const pSpec = UNIT_TYPES[playerType];

    for (let i = 0; i < eCount; i++) {
      const spread = (i - (eCount - 1) / 2) * 18;
      const radial = (i % 2) * 14;
      const ex = Math.max(24, Math.min(width - 24, cx + Math.cos(clashAngle) * (sep + radial) + tx * spread));
      const ey = Math.max(24, Math.min(height - 24, cy + Math.sin(clashAngle) * (sep + radial) + ty * spread));
      const eu = createUnit({
        team: 'enemy',
        type: enemyType,
        x: ex,
        y: ey,
        hp: eSpec.hp * 1.15,
        damage: eSpec.damage,
        marchAngle: clashAngle + Math.PI,
      });
      eu.spawnAnim = immediate ? 1 : 0;
      units.push(eu);
    }

    for (let i = 0; i < pCount; i++) {
      const spread = (i - (pCount - 1) / 2) * 18;
      const radial = (i % 2) * 14;
      const px = Math.max(24, Math.min(width - 24, cx - Math.cos(clashAngle) * (sep + radial) + tx * spread));
      const py = Math.max(24, Math.min(height - 24, cy - Math.sin(clashAngle) * (sep + radial) + ty * spread));
      const pu = createUnit({
        team: 'player',
        type: playerType,
        x: px,
        y: py,
        hp: pSpec.hp * 1.15,
        damage: pSpec.damage,
        marchAngle: clashAngle,
      });
      pu.age = 4.5;
      pu.spawnAnim = immediate ? 1 : 0;
      units.push(pu);
    }
  }

  function stepMenuBackgroundBattle(dt) {
    const prevSfxMuted = sfx.muted;
    const prevWaveEndMuted = music.waveEndAudio ? music.waveEndAudio.muted : false;
    sfx.muted = true;
    if (music.waveEndAudio) music.waveEndAudio.muted = true;

    try {
      if (!menuBgState.initialized) {
        menuBgState.initialized = true;
        menuAttractActive = true;
        menuBgState.spawnTimer = 1.6;
        castle.maxHp = CASTLE_MAX_HP;
        castle.hp = CASTLE_MAX_HP;
        castle.hitFlash = 0;
        gold = STARTING_GOLD;
        castleAge = 2;
        wave = 3;
        mods = createDefaultMods();
        activePerks = {};
        units = [];
        projectiles = [];
        particles = [];
        coins = [];
        floatingTexts = [];
        deployPulses = [];
        pendingMusters = [];
        pendingSpawns = [];
        tutorialPause = null;
        coinTutorial = null;
        waveState = 'fighting';
        const topHudEl = document.getElementById('top-hud');
        if (topHudEl) topHudEl.classList.add('hidden');
        overlay.classList.add('start-live-bg');

        // Seed immediate battles on both visible left & right flanks around the modal
        spawnVisibleMenuBattle('left', true);
        spawnVisibleMenuBattle('right', true);
        spawnVisibleMenuBattle('left', false);
        spawnVisibleMenuBattle('right', false);
      }

      menuBgState.spawnTimer -= dt;
      if (menuBgState.spawnTimer <= 0) {
        menuBgState.spawnTimer = 2.0;
        const leftCount = units.filter((u) => u.hp > 0 && u.x < centerX).length;
        const rightCount = units.filter((u) => u.hp > 0 && u.x >= centerX).length;
        if (leftCount < 14) spawnVisibleMenuBattle('left', false);
        if (rightCount < 14) spawnVisibleMenuBattle('right', false);
      }

      // Keep real wave engine in endless fighting state & castle full HP
      waveState = 'fighting';
      castle.hp = castle.maxHp;
      tutorialPause = null;
      coinTutorial = null;
      if (pendingSpawns.length === 0) {
        // Prevent update() from triggering wave-cleared return sequence
        pendingSpawns.push({ angle: 0, type: 'melee', count: 1, timer: 999, isBoss: false });
      } else {
        pendingSpawns[0].timer = 999;
      }

      for (let i = 0; i < units.length; i++) {
        if (units[i].spawnAnim !== undefined && units[i].spawnAnim < 1) {
          units[i].spawnAnim = Math.min(1, units[i].spawnAnim + dt / 0.34);
        }
      }
      state = 'playing';
      update(dt);
      state = 'start';
      screenShake = 0;
      castle.hitFlash = 0;
      coins = []; // keep background clean of uncollected coins
    } finally {
      sfx.muted = prevSfxMuted;
      if (music.waveEndAudio) music.waveEndAudio.muted = prevWaveEndMuted;
    }
  }

  // =========================================================================
  // VISUAL SANDBOX MODE (?sandbox=1) FOR FAST ITERATION & SCREENSHOTS
  // =========================================================================
  function initSandboxIfRequested() {
    const params = new URLSearchParams(window.location.search);
    if (!params.has('sandbox')) return;

    state = 'playing';
    waveState = 'preparing';
    pendingNextWaveTimer = 0;
    overlay.classList.add('hidden');
    startCard.classList.add('hidden');
    gameoverCard.classList.add('hidden');
    victoryCard.classList.add('hidden');
    perkCard.classList.add('hidden');
    pauseCard.classList.add('hidden');
    music.stopAll();

    gold = Number(params.get('gold') ?? 12);
    castleAge = Math.max(1, Math.min(3, Number(params.get('age') ?? 1) || 1));
    const hpPct = Math.max(1, Math.min(100, Number(params.get('hp') ?? 100)));
    castle.maxHp = CASTLE_MAX_HP;
    castle.hp = (hpPct / 100) * castle.maxHp;

    const perksParam = params.get('perks');
    if (perksParam === 'all') {
      PERK_POOL.forEach((p) => {
        activePerks[p.id] = 1;
      });
    } else if (perksParam) {
      perksParam.split(',').forEach((id) => {
        const clean = id.trim();
        if (clean) activePerks[clean] = (activePerks[clean] || 0) + 1;
      });
    }

    if (params.has('walls')) {
      const w = Math.max(0, Math.min(3, Number(params.get('walls')) || 0));
      if (w > 0) activePerks.castle_repair = w;
      else delete activePerks.castle_repair;
    }

    renderPerkBar();

    if (params.get('units') === '1') {
      const ring = CASTLE_RADIUS + 95;
      ['melee', 'ranged', 'cavalry'].forEach((t, i) => {
        const a = -0.7 + i * 0.7;
        units.push(
          createUnit({
            team: 'player',
            type: t,
            x: centerX + Math.cos(a) * ring,
            y: centerY + Math.sin(a) * ring,
            marchAngle: a,
          })
        );
        const ea = a + Math.PI;
        units.push(
          createUnit({
            team: 'enemy',
            type: t,
            x: centerX + Math.cos(ea) * (ring + 45),
            y: centerY + Math.sin(ea) * (ring + 45),
            marchAngle: ea + Math.PI,
          })
        );
      });
      for (let c = 0; c < 4; c++) {
        const ca = 0.6 + c * 0.35;
        coins.push({
          x: centerX + Math.cos(ca) * (ring + 35),
          y: centerY + Math.sin(ca) * (ring + 35),
          vx: 0,
          vy: 0,
          value: 1,
          age: 0,
          collecting: false,
          awarded: false,
        });
      }
    }

    if (params.get('mode') === 'perk') {
      openPerkPicker();
    }

    // Clean grouped floating sandbox toolbar (hidden during ?hidebar=1 for clean screenshots)
    if (params.get('hidebar') !== '1') {
      const bar = document.createElement('div');
      bar.style.cssText =
        'position:fixed;bottom:14px;left:50%;transform:translateX(-50%);z-index:50;display:flex;align-items:center;flex-wrap:wrap;justify-content:center;gap:8px;padding:8px 12px;background:rgba(15,23,42,0.92);border:1px solid rgba(148,163,184,0.28);border-radius:14px;box-shadow:0 12px 30px rgba(0,0,0,0.45);backdrop-filter:blur(10px);font-family:inherit;';

      const mkGroup = (title) => {
        const g = document.createElement('div');
        g.style.cssText =
          'display:flex;align-items:center;gap:4px;padding:3px 6px;background:rgba(30,41,59,0.75);border:1px solid rgba(148,163,184,0.18);border-radius:9px;';
        if (title) {
          const lbl = document.createElement('span');
          lbl.textContent = title;
          lbl.style.cssText =
            'font-size:10px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;color:#94a3b8;margin-right:2px;';
          g.appendChild(lbl);
        }
        bar.appendChild(g);
        return g;
      };

      const mkVal = (parent, text) => {
        const s = document.createElement('span');
        s.textContent = text;
        s.style.cssText =
          'font-size:11px;font-weight:800;color:#fde047;min-width:22px;text-align:center;font-variant-numeric:tabular-nums;';
        parent.appendChild(s);
        return s;
      };

      const mkBtn = (parent, label, fn, accent = false) => {
        const b = document.createElement('button');
        b.textContent = label;
        b.style.cssText = accent
          ? 'padding:4px 8px;font-size:11px;font-weight:800;color:#0f172a;background:#fbbf24;border:none;border-radius:6px;cursor:pointer;'
          : 'padding:4px 8px;font-size:11px;font-weight:700;color:#e2e8f0;background:rgba(51,65,85,0.85);border:1px solid rgba(148,163,184,0.28);border-radius:6px;cursor:pointer;';
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          fn();
          syncSandboxBar();
          updateHUD();
        });
        parent.appendChild(b);
        return b;
      };

      // Age group (- / label / +)
      const gAge = mkGroup('Age');
      mkBtn(gAge, '−', () => { castleAge = Math.max(1, castleAge - 1); });
      const ageValEl = mkVal(gAge, 'I');
      mkBtn(gAge, '+', () => { castleAge = Math.min(AGES.length, castleAge + 1); });

      // Walls group (- / count / +)
      const gWalls = mkGroup('Walls');
      mkBtn(gWalls, '−', () => {
        const next = Math.max(0, (activePerks.castle_repair || 0) - 1);
        if (next > 0) activePerks.castle_repair = next;
        else delete activePerks.castle_repair;
        renderPerkBar();
      });
      const wallValEl = mkVal(gWalls, '0');
      mkBtn(gWalls, '+', () => {
        activePerks.castle_repair = Math.min(3, (activePerks.castle_repair || 0) + 1);
        renderPerkBar();
      });

      // HP group
      const gHp = mkGroup('HP');
      mkBtn(gHp, '100%', () => { castle.hp = castle.maxHp; });
      mkBtn(gHp, '60%', () => { castle.hp = castle.maxHp * 0.6; });
      mkBtn(gHp, '25%', () => { castle.hp = castle.maxHp * 0.25; });
      mkBtn(gHp, 'Hit', () => { damageCastle(castle.maxHp * 0.12); });

      // Economy & Perks group
      const gPerks = mkGroup('Perks');
      mkBtn(gPerks, '+20g', () => { gold += 20; });
      mkBtn(gPerks, 'All', () => {
        PERK_POOL.forEach((p) => { activePerks[p.id] = activePerks[p.id] || 1; });
        renderPerkBar();
      });
      mkBtn(gPerks, 'Clear', () => {
        activePerks = {};
        renderPerkBar();
      });
      mkBtn(gPerks, 'Perk Modal', () => { openPerkPicker(); }, true);

      function syncSandboxBar() {
        ageValEl.textContent = (AGES[castleAge - 1] || AGES[0]).roman;
        wallValEl.textContent = String(Math.min(3, activePerks.castle_repair || 0));
      }
      syncSandboxBar();

      bar.addEventListener('mousedown', (e) => e.stopPropagation());
      document.body.appendChild(bar);
    }

    updateHUD();
  }

  initSandboxIfRequested();
  updateHUD();
  requestAnimationFrame(loop);

  // Localhost-only auto-reload (opt-in via ?sandbox=1 or ?reload=1; off by default while playtesting)
  const _reloadParams = new URLSearchParams(window.location.search);
  if (
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
    _reloadParams.get('hidebar') !== '1' &&
    _reloadParams.get('noreload') !== '1' &&
    (_reloadParams.get('sandbox') === '1' || _reloadParams.get('reload') === '1')
  ) {
    const watchFiles = ['game.js', 'style.css', 'index.html'];
    const stamps = {};
    const checkHotReload = async () => {
      try {
        for (const f of watchFiles) {
          const res = await fetch(f, { method: 'HEAD', cache: 'no-store' });
          const tag = res.headers.get('last-modified') || res.headers.get('etag') || res.headers.get('content-length');
          if (!tag) continue;
          if (stamps[f] && stamps[f] !== tag) {
            window.location.reload();
            return;
          }
          stamps[f] = tag;
        }
      } catch {}
    };
    checkHotReload();
    setInterval(checkHotReload, 800);
  }
})();
