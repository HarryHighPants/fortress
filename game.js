(() => {
  'use strict';

  // =========================================================================
  // CONFIGURATION & CONSTANTS
  // =========================================================================
  const UNIT_TYPES = {
    melee: {
      id: 'melee',
      name: 'Pikemen',
      icon: '🛡️',
      cost: 1,
      hp: 125,
      speed: 32,
      damage: 18,
      range: 24,
      attackCooldown: 0.95,
      radius: 9,
      bounty: 0.3,
      beats: 'cavalry',
      losesTo: 'ranged',
      critCallout: 'HALTED!',
      counteredByKey: '2',
      counteredByName: 'Archers',
      counteredByVerb: 'snipe them',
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
      cost: 1,
      hp: 78,
      speed: 28,
      damage: 15,
      range: 145,
      attackCooldown: 1.12,
      radius: 8,
      bounty: 0.3,
      beats: 'melee',
      losesTo: 'cavalry',
      critCallout: 'SNIPED!',
      counteredByKey: '3',
      counteredByName: 'Cavalry',
      counteredByVerb: 'rush them',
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
      cost: 1,
      hp: 112,
      speed: 58,
      damage: 22,
      range: 24,
      attackCooldown: 0.88,
      radius: 14.5,
      bounty: 0.4,
      beats: 'ranged',
      losesTo: 'melee',
      critCallout: 'TRAMPLED!',
      counteredByKey: '1',
      counteredByName: 'Pikemen',
      counteredByVerb: 'halt them',
      counteredByIcon: '🛡️',
      playerColor: '#2563eb',
      playerAccent: '#93c5fd',
      enemyColor: '#dc2626',
      enemyAccent: '#fca5a5',
    },
  };

  const UNIT_KEYS = ['melee', 'ranged', 'cavalry'];
  const BASE_COUNTER_MULT = 3.2;   // Huge bonus when attacking your favored matchup
  const DISADVANTAGE_MULT = 0.35;  // 65% damage reduction when hitting a counter
  const EARLY_WARNING_LEAD = 6.5;  // Seconds of early warning before a squad enters
  const MAX_WAVES = 10;
  const STARTING_GOLD = 5;
  const CASTLE_RADIUS = 72;
  const CASTLE_MAX_HP = 500;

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

  const PERK_POOL = [
    {
      id: 'melee_power',
      icon: '🛡️',
      name: 'Sharpened Spears',
      desc: 'Pikemen gain +25% damage and +20% max HP.',
      apply: (m) => {
        m.meleeDmg *= 1.25;
        m.meleeHpMult *= 1.2;
      },
    },
    {
      id: 'archer_power',
      icon: '🎯',
      name: 'Bodkin Arrows',
      desc: 'Archers gain +25% damage and +20% attack range.',
      apply: (m) => {
        m.rangedDmg *= 1.25;
        m.rangedRangeMult *= 1.2;
      },
    },
    {
      id: 'cavalry_power',
      icon: '🌾',
      name: 'Heavy Barding',
      desc: 'Cavalry gain +25% damage and +25% max HP.',
      apply: (m) => {
        m.cavalryDmg *= 1.25;
        m.cavalryHpMult *= 1.25;
      },
    },
    {
      id: 'counter_mastery',
      icon: '🗺️',
      name: 'Master Tactician',
      desc: 'Counter-matchup damage bonus increases by +60%.',
      apply: (m) => {
        m.counterBonus += 0.6;
      },
    },
    {
      id: 'swift_muster',
      icon: '⚒️',
      name: 'Forged Armor',
      desc: 'All friendly troops gain +20% max HP.',
      apply: (m) => {
        m.globalHpMult *= 1.2;
      },
    },
    {
      id: 'war_drums',
      icon: '🥁',
      name: 'War Drums',
      desc: 'All friendly troops march +18% faster.',
      apply: (m) => {
        m.speedMult *= 1.18;
      },
    },
    {
      id: 'volley_drills',
      icon: '⚔️',
      name: 'Relentless Drills',
      desc: 'All friendly troops attack +16% faster.',
      apply: (m) => {
        m.attackCooldownMult *= 0.84;
      },
    },
    {
      id: 'castle_repair',
      icon: '🧱',
      name: 'Stonework & Repair',
      desc: 'Repair Castle by +25% HP and increase max HP by +10%.',
      apply: () => {
        castle.maxHp = Math.round(castle.maxHp * 1.1);
        castle.hp = Math.min(castle.maxHp, castle.hp + castle.maxHp * 0.25);
      },
    },
    {
      id: 'tax_collectors',
      icon: '💰',
      name: 'Royal Treasury',
      desc: '+35% passive gold income and +30% enemy kill bounties.',
      apply: (m) => {
        m.passiveGoldMult *= 1.35;
        m.bountyMult *= 1.3;
      },
    },
    {
      id: 'quartermaster',
      icon: '📦',
      name: 'Quartermaster',
      desc: 'Returning surviving troops refund +25% more of their cost.',
      apply: (m) => {
        m.refundRate = Math.min(1.0, m.refundRate + 0.25);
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
  const MUSIC_MAX_GAIN = 0.42;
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
      return Math.max(
        0,
        Math.min(1, this.musicVolume * MUSIC_MAX_GAIN * this.duckFactor * this.menuDuck * this.pauseDuck)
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
  }

  const sfx = new SoundEngine();

  // =========================================================================
  // DOM ELEMENTS
  // =========================================================================
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  const btnSound = document.getElementById('btn-sound');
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
  const perkChoicesEl = document.getElementById('perk-choices');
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
  const WAVE_REGEN_HP = 40;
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
  let wave = 1;
  let kills = 0;
  let deployedTotal = 0;
  let selectedUnit = 'melee';

  function createDefaultMods() {
    return {
      meleeDmg: 1,
      meleeHpMult: 1,
      rangedDmg: 1,
      rangedRangeMult: 1,
      cavalryDmg: 1,
      cavalryHpMult: 1,
      globalHpMult: 1,
      counterBonus: 0,
      speedMult: 1,
      attackCooldownMult: 1,
      passiveGoldMult: 1,
      bountyMult: 1,
      refundRate: 0.25,
    };
  }

  let mods = createDefaultMods();
  let activePerks = {}; // { perkId: count }

  let units = [];
  let projectiles = [];
  let particles = [];
  let floatingTexts = [];
  let deployPulses = [];
  let pendingSpawns = []; // { angle, type, count, timer, maxTimer, isBoss, alerted }
  let scenery = [];

  let waveState = 'spawning'; // 'spawning' | 'clearing' | 'returning'
  let returnTimer = 0;
  let waveRefundTotal = 0;
  let waveSurvivorsReturned = 0;
  let screenShake = 0;
  let waveBanner = null; // { title, subtitle, life, maxLife }
  let tutorialPause = null; // { spawn, requiredType, delayTimer, active }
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

    const squadCount = Math.min(3 + Math.floor(wave * 0.8), 10);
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

      const baseSize = type === 'cavalry' ? 3 : 4;
      const count = Math.round(baseSize + wave * 0.8 + Math.random() * 2);
      // Generous early warning lead time + staggered flanks for tactical planning
      const stagger = Math.max(2.2, 4.4 - wave * 0.22);
      const delay = EARLY_WARNING_LEAD + i * stagger;
      const isBoss = (wave >= 4 && i === squadCount - 1) || (wave === MAX_WAVES && i >= squadCount - 2);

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
    const hpScale = 1 + (wave - 1) * 0.1;
    const dmgScale = 1 + (wave - 1) * 0.06;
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
          hp: spec.hp * hpScale,
          damage: spec.damage * dmgScale,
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
          hp: spec.hp * hpScale * 2.5,
          damage: spec.damage * dmgScale * 1.4,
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
    let finalSpeed = spec.speed * (isBoss ? 0.88 : 1);
    let finalRange = spec.range;
    let finalCooldown = spec.attackCooldown;

    if (team === 'player') {
      if (type === 'melee') {
        finalHp *= mods.meleeHpMult;
        finalDamage *= mods.meleeDmg;
      } else if (type === 'ranged') {
        finalDamage *= mods.rangedDmg;
        finalRange *= mods.rangedRangeMult;
      } else if (type === 'cavalry') {
        finalHp *= mods.cavalryHpMult;
        finalDamage *= mods.cavalryDmg;
      }
      finalHp *= mods.globalHpMult;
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
      guardDist: CASTLE_RADIUS + 115 + (Math.random() - 0.5) * 28,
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

    const spec = UNIT_TYPES[selectedUnit];
    if (gold < spec.cost) {
      triggerOutOfGoldFeedback(targetX, targetY);
      return;
    }

    gold -= spec.cost;
    const angle = Math.atan2(targetY - centerY, targetX - centerX);
    const spawnRing = CASTLE_RADIUS + 18;
    const spreadA = angle + (Math.random() - 0.5) * 0.08;
    const x = centerX + Math.cos(spreadA) * spawnRing;
    const y = centerY + Math.sin(spreadA) * spawnRing;

    units.push(
      createUnit({
        team: 'player',
        type: selectedUnit,
        x,
        y,
        marchAngle: angle + (Math.random() - 0.5) * 0.07,
      })
    );

    deployedTotal++;

    deployPulses.push({
      angle,
      radius: CASTLE_RADIUS + 6,
      life: 0.35,
      maxLife: 0.35,
      color: spec.playerColor,
    });

    addFloatingText(targetX, targetY - 12, `-${spec.cost}g`, '#fbbf24', 13.5);
    sfx.playUnitTrained();

    if (tutorialPause && tutorialPause.active) {
      const enemySpec = UNIT_TYPES[tutorialPause.spawn.type];
      tutorialPause = null;
      addFloatingText(
        centerX,
        centerY - CASTLE_RADIUS - 26,
        `${enemySpec.counteredByName} deployed!`,
        '#4ade80',
        14
      );
    }

    updateHUD();
  }

  // =========================================================================
  // COMBAT & PROJECTILES (High-Impact RPS Bonuses)
  // =========================================================================
  function getDamageMultiplier(attackerType, defenderType, attackerTeam) {
    const spec = UNIT_TYPES[attackerType];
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
      const baseReward = spec.bounty * (u.isBoss ? 3 : 1);
      const reward = baseReward * mods.bountyMult;
      const prevWhole = Math.floor(gold);
      gold += reward;
      const gainedWhole = Math.floor(gold) - prevWhole;
      if (gainedWhole > 0) {
        addFloatingText(u.x, u.y - 8, `+${gainedWhole}g`, '#fbbf24', u.isBoss ? 14 : 11);
      }
    }
  }

  function fireArrow(attacker, target) {
    const dx = target.x - attacker.x;
    const dy = target.y - attacker.y;
    const dist = Math.hypot(dx, dy) || 1;
    const speed = 245;
    sfx.playArrow();

    projectiles.push({
      x: attacker.x,
      y: attacker.y,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      team: attacker.team,
      attackerType: attacker.type,
      damage: attacker.damage,
      life: Math.min(1.1, dist / speed + 0.22),
      targetId: target.id,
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

    // Passive gold income scaled to 1g-per-troop economy (paused during end-of-wave troop return)
    if (waveState !== 'returning') {
      gold += (0.22 + wave * 0.025) * mods.passiveGoldMult * dt;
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

    // Check wave transitions
    const enemyCount = units.reduce((acc, u) => acc + (u.team === 'enemy' ? 1 : 0), 0);
    if (waveState === 'spawning' && pendingSpawns.length === 0) {
      waveState = 'clearing';
    }
    if (waveState === 'clearing' && enemyCount === 0 && pendingSpawns.length === 0) {
      music.playWaveEnd();

      if (wave >= MAX_WAVES) {
        triggerVictory();
        return;
      }

      const clearBonus = Math.round(1.5 + wave * 0.3);
      gold += clearBonus;
      // Gentle castle HP regeneration between rounds
      if (castle.hp < castle.maxHp) {
        const healed = Math.min(WAVE_REGEN_HP, castle.maxHp - castle.hp);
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
      addFloatingText(centerX, centerY - CASTLE_RADIUS - 22, `Wave ${wave} Cleared! +${clearBonus}g`, '#4ade80', 15);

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

      // Once all surviving troops have returned, show the 1-of-3 Perk Picker!
      const remainingPlayers = units.some((u) => u.team === 'player');
      if (!remainingPlayers && returnTimer >= 0.45) {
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

      // Player troops commit to their spawned direction for the first 5s before looking globally
      const isLanePhase = u.team === 'player' && u.age < 5.0;
      const aggroRange = u.team === 'player' ? (isLanePhase ? 290 : Infinity) : 175;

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

      // Score candidate targets; during first 5s, restrict player troops to their spawned lane
      const scoreTarget = (other) => {
        const d = Math.hypot(other.x - u.x, other.y - u.y);
        if (u.team !== 'player') return d;
        const enemySectorAngle = Math.atan2(other.y - centerY, other.x - centerX);
        const angleDiff = Math.abs(
          Math.atan2(Math.sin(enemySectorAngle - u.marchAngle), Math.cos(enemySectorAngle - u.marchAngle))
        );
        // For the first 1.2s after spawning, march firmly outward unless an enemy is right in front
        if (u.age < 1.2 && d > 85) return Infinity;
        if (isLanePhase) {
          // Stay committed to spawned direction unless an enemy is practically touching us
          if (angleDiff > 0.78 && d > 65) return Infinity;
          return d + angleDiff * 160;
        }
        // After 5s: look globally across the whole battlefield (slight preference for own lane)
        return d + angleDiff * 35;
      };

      // Acquire immediately if no target; only swap away from a live target once every 1.0s max
      if (!currentTarget || u.retargetTimer <= 0) {
        let bestTarget = currentTarget;
        let bestScore = currentTarget ? scoreTarget(currentTarget) - 24 : Infinity;

        for (let j = 0; j < units.length; j++) {
          const other = units[j];
          if (other.hp <= 0 || other.team === u.team) continue;
          const d = Math.hypot(other.x - u.x, other.y - u.y);
          if (d > aggroRange) continue;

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
          u.facing = Math.atan2(dy, dx);
          if (u.attackTimer <= 0) {
            u.attackTimer = u.attackCooldown;
            if (u.type === 'ranged') {
              fireArrow(u, currentTarget);
            } else {
              applyDamage(u, currentTarget);
            }
          }
        } else {
          // Steer cleanly around the central castle if it lies between this unit and its target
          let moveAngle = Math.atan2(dy, dx);
          const toCastleX = centerX - u.x;
          const toCastleY = centerY - u.y;
          const dirX = dx / dist;
          const dirY = dy / dist;
          const proj = toCastleX * dirX + toCastleY * dirY;
          if (proj > 0 && proj < dist) {
            const closestX = u.x + dirX * proj;
            const closestY = u.y + dirY * proj;
            const perpDist = Math.hypot(closestX - centerX, closestY - centerY);
            const avoidRadius = CASTLE_RADIUS + u.radius + 14;
            if (perpDist < avoidRadius) {
              // Orbit around the shorter side of the castle wall
              const myAngle = Math.atan2(u.y - centerY, u.x - centerX);
              const targetAngle = Math.atan2(currentTarget.y - centerY, currentTarget.x - centerX);
              const delta = Math.atan2(Math.sin(targetAngle - myAngle), Math.cos(targetAngle - myAngle));
              const tangentSign = delta >= 0 ? 1 : -1;
              moveAngle = myAngle + tangentSign * (Math.PI / 2);
            }
          }

          desiredVx = Math.cos(moveAngle) * u.speed;
          desiredVy = Math.sin(moveAngle) * u.speed;
          u.facing = moveAngle;
        }
      } else if (u.team === 'enemy') {
        const dx = centerX - u.x;
        const dy = centerY - u.y;
        const dist = Math.hypot(dx, dy) || 1;
        u.facing = Math.atan2(dy, dx);

        const castleReach = CASTLE_RADIUS + u.radius + (u.type === 'ranged' ? 95 : 8);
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
                damage: u.damage * 0.7,
                life: 0.7,
                hitsCastle: true,
              });
              sfx.playArrow();
            } else {
              damageCastle(u.damage * 0.75);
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
        // Player unit with no enemy in sight: walk to guard area near castle, then settle completely still
        u.inAttackStance = false;
        const guardX = centerX + Math.cos(u.marchAngle) * u.guardDist;
        const guardY = centerY + Math.sin(u.marchAngle) * u.guardDist;
        const gdx = guardX - u.x;
        const gdy = guardY - u.y;
        const gdist = Math.hypot(gdx, gdy);

        if (gdist <= 20) {
          u.isGuarding = true;
        } else if (gdist > 52) {
          u.isGuarding = false;
        }

        if (!u.isGuarding) {
          desiredVx = (gdx / (gdist || 1)) * u.speed * 0.85;
          desiredVy = (gdy / (gdist || 1)) * u.speed * 0.85;
          u.facing = Math.atan2(gdy, gdx);
        } else {
          // Rock-solid guard stance facing outward — zero jitter
          u.facing = u.marchAngle;
        }
      }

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
          if (overlapDist < 0.8) continue; // Deadzone prevents micro-jitter
          const aStill = a.inAttackStance || a.isGuarding;
          const bStill = b.inAttackStance || b.isGuarding;
          const factor = aStill && bStill ? 0.08 : 0.25;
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

    // Projectiles
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;

      let hit = false;

      if (p.hitsCastle) {
        const dCastle = Math.hypot(p.x - centerX, p.y - centerY);
        if (dCastle <= CASTLE_RADIUS + 4) {
          damageCastle(p.damage);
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

      if (hit || p.life <= 0) {
        projectiles.splice(i, 1);
      }
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.94;
      pt.vy *= 0.94;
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

    updateHUD();
  }

  function damageCastle(amount) {
    castle.hp = Math.max(0, castle.hp - amount);
    castle.hitFlash = 1;
    screenShake = Math.min(10, screenShake + 4.5);
    sfx.playCastleHit();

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

  function openPerkPicker() {
    state = 'perk';
    perkWaveBadge.textContent = `WAVE ${wave} CLEARED`;
    perkSubtitle.textContent = `Pick 1 upgrade before Wave ${wave + 1} begins!`;

    // Pick 3 random distinct perks
    const shuffled = [...PERK_POOL].sort(() => Math.random() - 0.5);
    const choices = shuffled.slice(0, 3);

    // Brief input blocker prevents accidental clicks the instant the perk screen appears
    if (perkUnlockTimer) clearTimeout(perkUnlockTimer);
    perkChoicesEl.classList.add('perk-locked');
    perkChoicesEl.innerHTML = '';

    choices.forEach((perk) => {
      const btn = document.createElement('button');
      btn.className = 'perk-btn';
      btn.innerHTML = `
        <span class="perk-icon">${perk.icon}</span>
        <span class="perk-name">${perk.name}</span>
        <span class="perk-desc">${perk.desc}</span>
      `;
      btn.addEventListener('click', () => {
        if (perkChoicesEl.classList.contains('perk-locked')) return;
        perk.apply(mods);
        activePerks[perk.id] = (activePerks[perk.id] || 0) + 1;
        renderPerkBar();
        sfx.playQueueOrder();
        perkCard.classList.add('hidden');
        overlay.classList.add('hidden');
        state = 'playing';
        startWave(wave + 1);
        updateHUD();
      });
      perkChoicesEl.appendChild(btn);
    });

    perkUnlockTimer = setTimeout(() => {
      perkChoicesEl.classList.remove('perk-locked');
      perkUnlockTimer = null;
    }, 650);

    startCard.classList.add('hidden');
    pauseCard.classList.add('hidden');
    gameoverCard.classList.add('hidden');
    victoryCard.classList.add('hidden');
    perkCard.classList.remove('hidden');
    overlay.classList.remove('hidden');
    updateHUD();
  }

  function triggerGameOver() {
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
    drawDeployPulses();
    drawAimIndicator();
    drawScenery();
    drawCastle();
    drawUnits();
    drawProjectiles();
    drawParticles();
    drawSpawnWarnings();
    drawFloatingTexts();
    drawWaveBanner();
    drawTutorialPauseCallout();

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
    const canAfford = gold >= spec.cost;
    const indicatorColor = canAfford ? spec.playerColor : '#f87171';

    ctx.save();
    ctx.strokeStyle = indicatorColor;
    ctx.globalAlpha = canAfford ? 0.52 : 0.42;
    ctx.lineWidth = 3;
    if (!canAfford) ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(centerX, centerY, CASTLE_RADIUS + 18, angle - 0.26, angle + 0.26);
    ctx.stroke();
    ctx.setLineDash([]);

    const tipX = centerX + Math.cos(angle) * (CASTLE_RADIUS + 30);
    const tipY = centerY + Math.sin(angle) * (CASTLE_RADIUS + 30);
    ctx.fillStyle = indicatorColor;
    ctx.globalAlpha = canAfford ? 0.88 : 0.55;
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
    // 0: pristine (>75%), 1: cracked (51-75%), 2: breached & smoking (26-50%), 3: burning & critical (<=25%)
    const dmgStage = hpRatio > 0.75 ? 0 : hpRatio > 0.5 ? 1 : hpRatio > 0.25 ? 2 : 3;

    // Ground drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.44)';
    ctx.beginPath();
    ctx.arc(5, 7, CASTLE_RADIUS + 5, 0, Math.PI * 2);
    ctx.fill();

    // Outer sloped stone foundation skirt
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(0, 0, CASTLE_RADIUS + 3, 0, Math.PI * 2);
    ctx.fill();

    // Scattered stone rubble around base once damaged
    if (dmgStage >= 1) {
      const rubbleCount = dmgStage * 5;
      ctx.fillStyle = '#475569';
      for (let i = 0; i < rubbleCount; i++) {
        const a = i * 2.399 + 0.4;
        const r = CASTLE_RADIUS + 5 + (i % 3) * 4;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 2.5 + (i % 3), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Outer stone curtain wall — darkens & chars through damage stages
    const wallColors = ['#64748b', '#5b6778', '#4b5563', '#3f3f46'];
    const parapetColors = ['#94a3b8', '#8391a3', '#6b7280', '#52525b'];
    ctx.fillStyle = castle.hitFlash > 0.1 ? '#fca5a5' : wallColors[dmgStage];
    ctx.strokeStyle = dmgStage === 3 ? '#7f1d1d' : '#1e293b';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, CASTLE_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Crenellated stone merlons (battlements) around the outer parapet
    const merlonCount = 24;
    for (let i = 0; i < merlonCount; i++) {
      // Skip merlons right where the 4 corner turrets sit
      const a = (i / merlonCount) * Math.PI * 2;
      const nearTurret = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75].some(
        (ta) => Math.abs(Math.atan2(Math.sin(a - ta), Math.cos(a - ta))) < 0.18
      );
      if (nearTurret) continue;
      // In damaged stages, knock out a few merlons for jagged battle-scarred walls
      if (dmgStage >= 2 && (i === 5 || i === 17)) continue;
      if (dmgStage >= 3 && (i === 11 || i === 23)) continue;

      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = castle.hitFlash > 0.1 ? '#fecaca' : parapetColors[dmgStage];
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1;
      ctx.fillRect(CASTLE_RADIUS - 5.5, -3.5, 6.5, 7);
      ctx.strokeRect(CASTLE_RADIUS - 5.5, -3.5, 6.5, 7);
      ctx.restore();
    }

    // 4 Arched Fortress Gates (N, E, S, W) with oak doors & iron bands
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.save();
      ctx.rotate(a);
      // Stone gatehouse frame
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.fillRect(CASTLE_RADIUS - 11, -8, 12, 16);
      ctx.strokeRect(CASTLE_RADIUS - 11, -8, 12, 16);
      // Timber gate
      ctx.fillStyle = '#78350f';
      ctx.fillRect(CASTLE_RADIUS - 7, -5.5, 7.5, 11);
      // Iron portcullis bars
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(CASTLE_RADIUS - 7, -2);
      ctx.lineTo(CASTLE_RADIUS + 0.5, -2);
      ctx.moveTo(CASTLE_RADIUS - 7, 2);
      ctx.lineTo(CASTLE_RADIUS + 0.5, 2);
      ctx.stroke();
      ctx.restore();
    }

    // Expanding red warning ring if player clicks inside the keep trying to spawn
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

    // Inner keep courtyard floor with subtle flagstone paving
    const floorR = CASTLE_RADIUS - 11;
    const floorGrad = ctx.createRadialGradient(-8, -8, 4, 0, 0, floorR);
    if (dmgStage >= 3) {
      floorGrad.addColorStop(0, '#3a3432');
      floorGrad.addColorStop(1, '#262220');
    } else {
      floorGrad.addColorStop(0, '#44546a');
      floorGrad.addColorStop(1, '#2c384a');
    }
    ctx.fillStyle = floorGrad;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, floorR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Subtle concentric flagstone mortar seams inside courtyard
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

    // Wall cracks scaling with damage stage
    if (dmgStage >= 1) {
      const crackAngles = [0.2, 1.9, 3.6, 5.1, 0.95, 2.75, 4.4, 5.85];
      const crackCount = dmgStage === 1 ? 3 : dmgStage === 2 ? 6 : 8;
      ctx.strokeStyle = dmgStage === 3 ? 'rgba(239, 68, 68, 0.78)' : 'rgba(15, 23, 42, 0.8)';
      ctx.lineWidth = dmgStage >= 2 ? 2.2 : 1.6;
      for (let i = 0; i < crackCount; i++) {
        const a = crackAngles[i];
        const r1 = CASTLE_RADIUS;
        const r2 = CASTLE_RADIUS - (dmgStage >= 2 ? 12 : 8);
        const midA = a + (i % 2 === 0 ? 0.08 : -0.08);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
        ctx.lineTo(Math.cos(midA) * ((r1 + r2) / 2), Math.sin(midA) * ((r1 + r2) / 2));
        ctx.lineTo(Math.cos(a - 0.04) * r2, Math.sin(a - 0.04) * r2);
        ctx.stroke();
      }
    }

    // 4 Corner Watch Towers (detailed conical blue slate roofs + golden finials; crumble in stages 2 & 3)
    const turretOffset = CASTLE_RADIUS - 5;
    const crumbledCount = dmgStage === 3 ? 3 : dmgStage === 2 ? 1 : 0;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const tx = Math.cos(a) * turretOffset;
      const ty = Math.sin(a) * turretOffset;
      const isCrumbled = i < crumbledCount;

      ctx.save();
      ctx.translate(tx, ty);

      // Tower shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.beginPath();
      ctx.arc(2, 2.5, 12.5, 0, Math.PI * 2);
      ctx.fill();

      if (isCrumbled) {
        // Jagged crumbled masonry stump
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Broken inner stone blocks
        ctx.fillStyle = '#475569';
        ctx.fillRect(-5, -3, 4, 4);
        ctx.fillRect(1, 1, 4, 3.5);

        if (dmgStage === 3) {
          const flick = 0.75 + 0.25 * Math.sin(time * 16 + i * 2);
          ctx.fillStyle = `rgba(249, 115, 22, ${0.85 * flick})`;
          ctx.beginPath();
          ctx.arc(0, 0, 6 * flick, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = `rgba(253, 224, 71, ${0.9 * flick})`;
          ctx.beginPath();
          ctx.arc(0, -1, 3 * flick, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Stone machicolation base ring
        ctx.fillStyle = dmgStage >= 2 ? '#94a3b8' : '#cbd5e1';
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Conical royal blue roof
        const roofGrad = ctx.createRadialGradient(-2.5, -2.5, 1, 0, 0, 8.5);
        roofGrad.addColorStop(0, '#3b82f6');
        roofGrad.addColorStop(1, '#1e3a8a');
        ctx.fillStyle = roofGrad;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Radial roof shingle lines
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
        ctx.lineWidth = 0.8;
        for (let s = 0; s < 6; s++) {
          const sa = (s / 6) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(sa) * 8.5, Math.sin(sa) * 8.5);
          ctx.stroke();
        }

        // Golden roof finial tip
        ctx.fillStyle = '#fbbf24';
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(0, 0, 2.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Draw charming camp props around/beside the castle for each chosen perk
    drawCastlePerkAddons();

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

    // Crisp Castle Health Ring around outer parapet + percentage badge at bottom of keep
    const ringR = CASTLE_RADIUS + 6.5;
    const hpColor = hpRatio > 0.6 ? '#4ade80' : hpRatio > 0.3 ? '#fbbf24' : '#f87171';
    ctx.save();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.stroke();

    if (hpRatio > 0) {
      ctx.strokeStyle = castle.hitFlash > 0.15 ? '#ffffff' : hpColor;
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hpRatio);
      ctx.stroke();
    }

    // Compact percentage pill at bottom rim of keep
    const hpPct = Math.ceil(hpRatio * 100);
    const pillW = 42;
    const pillH = 16;
    const pillY = CASTLE_RADIUS - 1;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.strokeStyle = hpColor;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(-pillW / 2, pillY - pillH / 2, pillW, pillH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = hpColor;
    ctx.font = '800 10px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${hpPct}%`, 0, pillY + 0.5);
    ctx.restore();

    ctx.restore();
  }

  function drawCastlePerkAddons() {
    ctx.save();
    const propR = CASTLE_RADIUS + 22;

    const placeAt = (angle, drawFn) => {
      ctx.save();
      ctx.translate(Math.cos(angle) * propR, Math.sin(angle) * propR);
      // Subtle ground shadow under each prop
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath();
      ctx.ellipse(1, 5, 9, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      drawFn();
      ctx.restore();
    };

    // 1. Bodkin Arrows — Archery bullseye target stand with stuck arrows (ENE)
    if (activePerks.archer_power) {
      placeAt(-0.35, () => {
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 2);
        ctx.lineTo(-5, 9);
        ctx.moveTo(0, 2);
        ctx.lineTo(5, 9);
        ctx.stroke();

        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(0, 0, 4.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(0, 0, 1.1, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(6, -5);
        ctx.moveTo(-2, 2);
        ctx.lineTo(3, -3);
        ctx.stroke();
      });
    }

    // 2. Relentless Drills (⚔️) — Crossed steel swords on training stand (WNW)
    if (activePerks.volley_drills) {
      placeAt(Math.PI + 0.35, () => {
        // Wooden stand base
        ctx.fillStyle = '#78350f';
        ctx.fillRect(-6, 4, 12, 3.5);
        // Crossed steel blades
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-6, 4);
        ctx.lineTo(6, -8);
        ctx.moveTo(6, 4);
        ctx.lineTo(-6, -8);
        ctx.stroke();
        // Golden crossguards
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-7, 1);
        ctx.lineTo(-3, 5);
        ctx.moveTo(7, 1);
        ctx.lineTo(3, 5);
        ctx.stroke();
      });
    }

    // 3. Sharpened Spears (🛡️) — Shield & spear weapon rack (NNE)
    if (activePerks.melee_power) {
      placeAt(-1.05, () => {
        ctx.fillStyle = '#78350f';
        ctx.fillRect(-8, 1, 16, 4);
        [-5, 5].forEach((sx) => {
          ctx.strokeStyle = '#b45309';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(sx, 7);
          ctx.lineTo(sx, -6);
          ctx.stroke();
          ctx.fillStyle = '#e2e8f0';
          ctx.beginPath();
          ctx.moveTo(sx, -10);
          ctx.lineTo(sx - 2.2, -5);
          ctx.lineTo(sx + 2.2, -5);
          ctx.closePath();
          ctx.fill();
        });
        // Blue & silver kite shield mounted center
        ctx.fillStyle = '#3b82f6';
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, -6);
        ctx.lineTo(5, -3);
        ctx.lineTo(4, 3);
        ctx.lineTo(0, 7);
        ctx.lineTo(-4, 3);
        ctx.lineTo(-5, -3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      });
    }

    // 4. Heavy Barding — Hay bale & hitching rail for cavalry (SSE)
    if (activePerks.cavalry_power) {
      placeAt(1.05, () => {
        // Golden hay bale
        ctx.fillStyle = '#eab308';
        ctx.strokeStyle = '#a16207';
        ctx.lineWidth = 1.3;
        ctx.fillRect(-7, -4, 14, 9);
        ctx.strokeRect(-7, -4, 14, 9);
        // Binding ropes
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-3, -4);
        ctx.lineTo(-3, 5);
        ctx.moveTo(3, -4);
        ctx.lineTo(3, 5);
        ctx.stroke();
      });
    }

    // 5. Master Tactician — Strategy war table with battle map & pins (NNW)
    if (activePerks.counter_mastery) {
      placeAt(-2.1, () => {
        ctx.fillStyle = '#78350f';
        ctx.strokeStyle = '#451a03';
        ctx.lineWidth = 1.3;
        ctx.fillRect(-8, -5, 16, 11);
        ctx.strokeRect(-8, -5, 16, 11);
        // Parchment map
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(-6, -3.5, 12, 8);
        // Tiny tactical pins
        ctx.fillStyle = '#3b82f6';
        ctx.beginPath();
        ctx.arc(-2.5, 0.5, 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(2.5, -0.5, 1.5, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // 6. Swift Muster — Blacksmith anvil (ESE)
    if (activePerks.swift_muster) {
      placeAt(0.35, () => {
        ctx.fillStyle = '#475569';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(-8, -3);
        ctx.lineTo(7, -3);
        ctx.lineTo(10, 0);
        ctx.lineTo(5, 3);
        ctx.lineTo(6, 6);
        ctx.lineTo(-6, 6);
        ctx.lineTo(-5, 3);
        ctx.lineTo(-8, 1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Metallic sheen
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(-5, -2, 10, 2);
      });
    }

    // 7. War Drums — Pulsing red & gold war drum on stand (S)
    if (activePerks.war_drums) {
      placeAt(Math.PI / 2, () => {
        const beat = 1 + 0.12 * Math.abs(Math.sin(time * 6));
        ctx.fillStyle = '#dc2626';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 6.5 * beat, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fef3c7';
        ctx.beginPath();
        ctx.arc(0, 0, 4.2 * beat, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // 8. Stonework & Repair — Cut mason stone blocks (WSW)
    if (activePerks.castle_repair) {
      placeAt(Math.PI - 0.35, () => {
        ctx.fillStyle = '#94a3b8';
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.2;
        ctx.fillRect(-7, 0, 7, 6);
        ctx.strokeRect(-7, 0, 7, 6);
        ctx.fillRect(0, 0, 7, 6);
        ctx.strokeRect(0, 0, 7, 6);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(-3.5, -5, 7, 5);
        ctx.strokeRect(-3.5, -5, 7, 5);
      });
    }

    // 9. Royal Treasury — Open gold treasure chest (SSW)
    if (activePerks.tax_collectors) {
      placeAt(2.1, () => {
        ctx.fillStyle = '#78350f';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.4;
        ctx.fillRect(-7, -3, 14, 9);
        ctx.strokeRect(-7, -3, 14, 9);
        // Gleaming gold inside
        ctx.fillStyle = '#fde047';
        ctx.fillRect(-5, -2, 10, 4);
      });
    }

    // 10. Quartermaster — Supply crate & barrel cluster (N)
    if (activePerks.quartermaster) {
      placeAt(-Math.PI / 2, () => {
        ctx.fillStyle = '#b45309';
        ctx.strokeStyle = '#451a03';
        ctx.lineWidth = 1.2;
        ctx.fillRect(-8, -4, 8, 8);
        ctx.strokeRect(-8, -4, 8, 8);
        // Barrel beside crate
        ctx.fillStyle = '#92400e';
        ctx.beginPath();
        ctx.arc(4.5, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.arc(4.5, 0, 2.8, 0, Math.PI * 2);
        ctx.stroke();
      });
    }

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

  function drawUnits() {
    for (const u of units) {
      ctx.save();
      ctx.translate(u.x, u.y);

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
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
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
        const helperLabel = `[${spec.counteredByKey}] ${spec.counteredByName}`;
        const pillY = wy > height - 96 ? -r - 18 : r + 16;
        ctx.font = '800 10.5px -apple-system, BlinkMacSystemFont, sans-serif';
        const textW = ctx.measureText(helperLabel).width;
        const spriteW = 24;
        const tw = textW + spriteW + 16;

        ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.roundRect(-tw / 2, pillY - 11, tw, 22, 11);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fef08a';
        ctx.textAlign = 'left';
        ctx.fillText(helperLabel, -tw / 2 + 8, pillY + 0.5);

        ctx.save();
        ctx.translate(tw / 2 - 14, pillY);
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

    // Crisp, short 2-beat prompt banner above the castle
    const bannerY = Math.max(92, centerY - CASTLE_RADIUS - 68);
    const title = `NEW ENEMY • ${enemySpec.name.toUpperCase()}`;
    const line2 =
      selectedUnit === tutorialPause.requiredType
        ? `[${enemySpec.counteredByKey}] ${enemySpec.counteredByName.toUpperCase()} — click toward them to deploy!`
        : `[${enemySpec.counteredByKey}] ${enemySpec.counteredByName.toUpperCase()} — ${enemySpec.counteredByVerb}! (Press ${enemySpec.counteredByKey})`;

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
  }

  function selectUnit(type) {
    selectedUnit = type;
    updateHUD();
  }

  // =========================================================================
  // GAME LIFECYCLE
  // =========================================================================
  function resetGame() {
    castle.maxHp = CASTLE_MAX_HP;
    castle.hp = CASTLE_MAX_HP;
    castle.hitFlash = 0;
    gold = STARTING_GOLD;
    wave = 1;
    kills = 0;
    deployedTotal = 0;
    mods = createDefaultMods();
    activePerks = {};
    renderPerkBar();
    units = [];
    projectiles = [];
    particles = [];
    floatingTexts = [];
    deployPulses = [];
    pendingSpawns = [];
    tutorialPause = null;
    seenEnemyTypes.clear();
    lastCastleDmgTextTime = -1;
    screenShake = 0;
    selectUnit('melee');

    const keepMenuMusic = state === 'start' && music.currentEra === 1 && music.tracks[1] && !music.tracks[1].paused;
    state = 'playing';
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
    floatingTexts = [];
    deployPulses = [];
    pendingSpawns = [];
    tutorialPause = null;
    seenEnemyTypes.clear();
    activePerks = {};
    renderPerkBar();
    castle.hp = CASTLE_MAX_HP;
    castle.maxHp = CASTLE_MAX_HP;
    gold = STARTING_GOLD;

    pauseCard.classList.add('hidden');
    perkCard.classList.add('hidden');
    gameoverCard.classList.add('hidden');
    victoryCard.classList.add('hidden');
    startCard.classList.remove('hidden');
    overlay.classList.remove('hidden');

    music.stopAll();
    music.playMenu();
    startDemoScene(0);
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
      sfx.muted = !sfx.muted;
      music.setMuted(sfx.muted);
      btnSound.textContent = sfx.muted ? '🔇' : '🔊';
    }
  });

  btnSound.addEventListener('click', () => {
    sfx.init();
    sfx.muted = !sfx.muted;
    music.setMuted(sfx.muted);
    btnSound.textContent = sfx.muted ? '🔇' : '🔊';
  });

  btnPause.addEventListener('click', togglePause);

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

  // Pause menu Music & SFX volume sliders
  function syncAudioSliders() {
    const mPct = Math.round(music.musicVolume * 100);
    const sPct = Math.round(sfx.volume * 100);
    if (sliderMusic) sliderMusic.value = String(mPct);
    if (valMusic) valMusic.textContent = `${mPct}%`;
    if (sliderSfx) sliderSfx.value = String(sPct);
    if (valSfx) valSfx.textContent = `${sPct}%`;
  }

  if (sliderMusic) {
    sliderMusic.addEventListener('input', () => {
      const pct = Number(sliderMusic.value);
      if (pct > 0 && sfx.muted) {
        sfx.muted = false;
        music.setMuted(false);
        btnSound.textContent = '🔊';
      }
      music.setMusicVolume(pct / 100);
      if (valMusic) valMusic.textContent = `${pct}%`;
    });
  }

  if (sliderSfx) {
    sliderSfx.addEventListener('input', () => {
      const pct = Number(sliderSfx.value);
      if (pct > 0 && sfx.muted) {
        sfx.muted = false;
        music.setMuted(false);
        btnSound.textContent = '🔊';
      }
      sfx.init();
      sfx.setVolume(pct / 100);
      music.setSfxVolume(pct / 100);
      if (valSfx) valSfx.textContent = `${pct}%`;
    });
    sliderSfx.addEventListener('change', () => {
      sfx.init();
      sfx.playSelect();
    });
  }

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
          x: 414 - (i === 1 ? 12 : 0),
          y: ry,
          marchAngle: Math.PI,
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

    // Spawn the 3 enemy troops first coming in from the LEFT
    const scene = DEMO_SCENES[demoSim.stepIdx];
    const rows = [28, 54, 80];
    rows.forEach((ry, i) => {
      demoSim.units.push(
        createUnit({
          team: 'enemy',
          type: scene.loser,
          x: 24 + (i === 1 ? 12 : 0),
          y: ry,
          marchAngle: 0,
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
        // Before counter troops arrive, enemies march steadily rightward from the left edge
        if (u.team === 'enemy' && !demoSim.countersSpawned) {
          u.facing = 0;
          u.x += u.speed * simDt;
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

  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (state === 'playing') {
      update(dt);
    } else {
      time += dt;
      if (state === 'start') {
        stepAndRenderDemo(dt);
      }
    }

    render();
    requestAnimationFrame(loop);
  }

  updateHUD();
  requestAnimationFrame(loop);
})();
