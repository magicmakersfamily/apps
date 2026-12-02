// Learning Balls (forked from Star Ball Sky Run): all music and sound effects, made live with Web Audio (no sound files, nothing downloaded).
// The music is a small sequencer playing two original songs in a retro-pop / J-pop / city-pop style:
//   "Sky Pop"     bright major key, four-on-the-floor chorus over the IV-V-iii-vi progression
//   "Night Drive" city-pop groove over Fmaj7-E7-Am7-Gm7/C7 with a minor-key hook
// Each level picks a song, a key and a tempo (levels.js), so every world sounds a little different.
(function () {
  'use strict';

  // ---------------------------------------------------------------- note helpers
  const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function noteNum(name) {
    const m = /^([A-G])([#b]?)(\d)$/.exec(name);
    if (!m) throw new Error('music: bad note ' + name);
    return NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12;
  }
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const QUAL = {
    '': [0, 4, 7], m: [0, 3, 7], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], '7': [0, 4, 7, 10],
    sus4: [0, 5, 7], '7sus4': [0, 5, 7, 10], maj9: [0, 4, 7, 11, 14], m9: [0, 3, 7, 10, 14], '6': [0, 4, 7, 9]
  };
  function parseChord(sym) {
    const m = /^([A-G])([#b]?)(.*)$/.exec(sym);
    if (!m || !QUAL[m[3]]) throw new Error('music: bad chord ' + sym);
    return { root: NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0), tones: QUAL[m[3]] };
  }
  // A bar is 16 sixteenth-steps: "E5:2 -:1 G5:4 ..." (note:length, "-" is a rest). Must add up to 16.
  function parseBar(str) {
    const ev = [];
    let step = 0;
    str.trim().split(/\s+/).forEach(function (tok) {
      const parts = tok.split(':');
      const len = Number(parts[1]);
      if (parts[0] !== '-') ev.push({ step: step, m: noteNum(parts[0]), len: len });
      step += len;
    });
    if (step !== 16) throw new Error('music: bar has ' + step + ' steps: ' + str);
    return ev;
  }

  // ---------------------------------------------------------------- the songs
  const SONGS = {
    sky: {
      melOct: 0,
      sections: {
        intro: { chords: ['Fmaj7', 'G7', 'Em7', 'Am7'], drums: 'intro', bass: 'pulse', stabs: 'none', pad: true, arp: true },
        verse: {
          chords: ['Am7', 'Dm7', 'G7', 'Cmaj7', 'Am7', 'Dm7', 'Em7 A7', 'Dm7 G7'],
          drums: 'verse', bass: 'verse', stabs: 'verse',
          mel: ['E5:2 -:1 E5:1 D5:2 C5:2 D5:2 E5:2 -:4', 'F5:2 -:1 F5:1 E5:2 D5:2 C5:2 A4:2 -:4',
            'B4:2 C5:2 D5:2 G5:4 F5:2 E5:2 D5:2', 'E5:6 -:2 G4:2 A4:2 C5:2 D5:2',
            'E5:2 -:1 E5:1 D5:2 C5:2 D5:2 E5:2 G5:2 A5:2', 'A5:2 -:1 A5:1 G5:2 F5:2 E5:2 D5:2 -:4',
            'G5:2 E5:2 B4:2 E5:2 C#5:2 E5:2 G5:2 A5:2', 'F5:4 E5:2 D5:2 B4:2 C5:2 D5:4']
        },
        pre: {
          chords: ['Fmaj7', 'Em7', 'Dm7', 'G7sus4 G7'], drums: 'pre', bass: 'pump', stabs: 'pre', build: true,
          mel: ['C5:2 F5:2 A5:2 C6:2 A5:2 G5:2 F5:4', 'B4:2 E5:2 G5:2 B5:2 A5:2 G5:2 E5:4',
            'A4:2 D5:2 F5:2 A5:2 G5:2 F5:2 D5:4', 'G5:2 A5:2 B5:2 C6:2 D6:6 -:2']
        },
        chorus: {
          chords: ['Fmaj7', 'G7', 'Em7', 'Am7', 'Fmaj7', 'G7', 'Em7 A7', 'Dm7 G7'],
          drums: 'chorus', bass: 'octave', stabs: 'chorus', pad: true, arp: true, crash: true, double: true,
          mel: ['A5:2 C6:2 A5:2 G5:2 A5:4 -:2 C6:2', 'B5:2 D6:2 B5:2 A5:2 G5:4 -:2 D5:2',
            'E5:2 G5:2 B5:4 A5:2 G5:2 E5:4', 'G5:3 A5:3 C6:2 B5:4 -:4',
            'A5:2 C6:2 A5:2 G5:2 A5:4 C6:2 D6:2', 'E6:4 D6:2 C6:2 B5:4 G5:4',
            'C6:3 B5:3 A5:2 G5:2 A5:2 E5:4', 'D5:2 E5:2 G5:2 A5:2 C6:8']
        },
        inter: {
          chords: ['Fmaj7', 'G7', 'Em7', 'Am7'], drums: 'chorus', bass: 'octave', stabs: 'chorus', chip: true,
          mel: ['A5:1 C6:1 F6:2 E6:2 C6:2 A5:2 C6:2 E6:4', 'B5:1 D6:1 G6:2 F6:2 D6:2 B5:2 D6:2 F6:4',
            'G5:1 B5:1 E6:2 D6:2 B5:2 G5:2 B5:2 D6:4', 'A5:1 C6:1 E6:2 G6:2 E6:2 C6:2 A5:4 -:2']
        },
        bridge: {
          chords: ['Fmaj7', 'E7', 'Am7', 'Gm7 C7', 'Fmaj7', 'E7', 'Am7', 'G7sus4 G7'],
          drums: 'half', bass: 'long', stabs: 'none', pad: true, arp: true,
          mel: ['A5:6 G5:2 E5:4 C5:4', 'B5:6 G#5:2 E5:4 D5:4', 'C6:6 B5:2 A5:4 E5:4', 'G5:4 F5:2 E5:2 Bb5:4 G5:4',
            'A5:4 C6:4 A5:2 G5:2 F5:4', 'G#5:4 B5:4 D6:4 E6:4', 'E6:6 D6:2 C6:4 A5:4', 'G5:4 A5:2 B5:2 D6:8']
        }
      },
      form: ['intro', 'verse', 'pre', 'chorus', 'inter', 'verse', 'pre', 'chorus', 'chorus', 'bridge', 'pre', 'chorus', 'chorus', 'inter'],
      loopTo: 1
    },
    night: {
      melOct: -12,
      sections: {
        intro: { chords: ['Fmaj7', 'E7', 'Am7', 'Gm7 C7'], drums: 'intro', bass: 'pulse', stabs: 'none', pad: true, arp: true },
        verse: {
          chords: ['Fmaj7', 'E7', 'Am7', 'Gm7 C7', 'Fmaj7', 'E7', 'Am7', 'Am7'], drums: 'verse', bass: 'verse', stabs: 'verse',
          mel: ['C6:2 A5:2 -:2 G5:2 A5:2 C6:2 E6:4', 'D6:2 B5:2 -:2 G#5:2 B5:2 D6:2 E6:4',
            'C6:2 A5:2 E5:2 G5:2 A5:6 -:2', 'Bb5:2 A5:2 G5:2 F5:2 E5:2 G5:2 Bb5:4',
            'C6:2 A5:2 -:2 G5:2 A5:2 C6:2 F6:4', 'E6:2 D6:2 -:2 B5:2 G#5:2 B5:2 E6:4',
            'E6:3 D6:3 C6:2 B5:2 A5:2 G5:2 E5:2', 'A5:10 -:6']
        },
        pre: {
          chords: ['Bbmaj7', 'Am7', 'Gm7', 'A7sus4 A7'], drums: 'pre', bass: 'pump', stabs: 'pre', build: true,
          mel: ['D5:2 F5:2 A5:2 D6:6 C6:4', 'C6:2 A5:2 E5:2 G5:6 A5:4', 'Bb5:2 G5:2 D5:2 F5:6 G5:4', 'A5:2 B5:2 C#6:2 D6:2 E6:8']
        },
        chorus: {
          chords: ['Dm7', 'G7', 'Em7', 'Am7', 'Dm7', 'G7', 'Cmaj7', 'Bbmaj7 A7'],
          drums: 'chorus', bass: 'octave', stabs: 'chorus', pad: true, arp: true, crash: true, double: true,
          mel: ['F5:2 A5:2 C6:2 D6:4 C6:2 A5:4', 'B5:2 D6:2 F6:2 G6:4 F6:2 D6:4', 'E6:3 D6:3 B5:2 G5:4 B5:4',
            'C6:3 B5:3 A5:2 E5:8', 'F5:2 A5:2 C6:2 D6:4 E6:2 F6:4', 'G6:4 F6:2 E6:2 D6:4 B5:4',
            'E6:4 G6:4 B5:4 C6:4', 'D6:4 C6:2 Bb5:2 C#6:4 E6:4']
        },
        inter: {
          chords: ['Fmaj7', 'E7', 'Am7', 'Gm7 C7'], drums: 'chorus', bass: 'octave', stabs: 'chorus', chip: true,
          mel: ['C6:1 A5:1 F5:2 A5:2 C6:2 E6:2 C6:2 A5:4', 'B5:1 G#5:1 E5:2 G#5:2 B5:2 D6:2 B5:2 G#5:4',
            'C6:1 A5:1 E5:2 A5:2 C6:2 E6:2 G6:4 E6:2', 'D6:2 Bb5:2 G5:2 D6:2 E6:2 C6:2 G5:2 Bb5:2']
        },
        bridge: {
          chords: ['Bbmaj7', 'C7', 'Am7', 'Dm7', 'Gm7', 'C7', 'Fmaj7', 'E7'], drums: 'half', bass: 'long', stabs: 'none', pad: true, arp: true,
          mel: ['D6:8 F6:8', 'E6:8 G6:8', 'E6:8 C6:8', 'F6:6 E6:2 D6:8', 'D6:8 Bb5:8', 'C6:6 Bb5:2 G5:8', 'A5:6 C6:2 E6:8', 'G#5:4 B5:4 D6:4 E6:4']
        }
      },
      form: ['intro', 'verse', 'pre', 'chorus', 'inter', 'verse', 'pre', 'chorus', 'chorus', 'bridge', 'pre', 'chorus', 'chorus', 'inter'],
      loopTo: 1
    }
  };
  // Parse once (a typo throws at load, so the smoke test catches it).
  Object.keys(SONGS).forEach(function (k) {
    const song = SONGS[k];
    Object.keys(song.sections).forEach(function (sk) {
      const sec = song.sections[sk];
      sec.bars = sec.chords.map(function (c) { return c.split(' ').map(parseChord); });
      sec.melBars = sec.mel ? sec.mel.map(parseBar) : null;
      if (sec.melBars && sec.melBars.length !== sec.bars.length) throw new Error('music: ' + k + '.' + sk + ' melody bars != chord bars');
    });
  });

  // ---------------------------------------------------------------- drum + part patterns (16 steps per bar)
  const DRUMS = {
    intro: { kick: [0, 8], snare: [], clap: [], hat: [2, 6, 10, 14], open: [] },
    verse: { kick: [0, 7, 8, 11], snare: [4, 12], clap: [], hat: [0, 2, 4, 6, 8, 10, 12, 14], open: [14] },
    pre: { kick: [0, 4, 8, 12], snare: [4, 12], clap: [], hat: [0, 2, 4, 6, 8, 10, 12, 14], open: [6, 14] },
    chorus: { kick: [0, 4, 8, 12], snare: [4, 12], clap: [4, 12], hat: [0, 1, 3, 4, 5, 7, 8, 9, 11, 12, 13, 15], open: [2, 6, 10, 14] },
    half: { kick: [0, 10], snare: [8], clap: [], hat: [0, 2, 4, 6, 8, 10, 12, 14], open: [] }
  };
  const BASS = {
    pulse: [[0, 0, 4], [8, 0, 4]],
    verse: [[0, 0, 3], [3, 12, 1], [6, 0, 2], [8, 7, 2], [10, 0, 1], [11, 12, 1], [14, 0, 2]],
    pump: [[0, 0, 2], [2, 0, 2], [4, 0, 2], [6, 0, 2], [8, 0, 2], [10, 0, 2], [12, 0, 2], [14, 12, 2]],
    octave: [[0, 0, 2], [2, 12, 2], [4, 0, 2], [6, 12, 2], [8, 0, 2], [10, 12, 2], [12, 0, 2], [14, 12, 2]],
    long: [[0, 0, 7], [8, 0, 3], [11, 7, 1], [12, 0, 4]]
  };
  const STABS = {
    none: [],
    verse: [[0, 3], [6, 2], [10, 1], [11, 3]],
    pre: [[0, 2], [3, 2], [6, 2], [8, 2], [11, 2], [14, 2]],
    chorus: [[2, 1], [6, 1], [10, 1], [14, 1]]
  };

  // ---------------------------------------------------------------- the audio engine
  // A quarter second of silence, played on a loop by a hidden <audio> tag on phones without navigator.audioSession,
  // so the iPhone treats the page as media playback and its silent switch no longer mutes the game.
  const SILENT_WAV = 'data:audio/wav;base64,UklGRvQHAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YdAHAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';

  function SoundBox(settings) {
    this.S = settings;
    this.ctx = null;
    this.sfxOn = true;
    this.musicOn = true;
    this.music = null;
    this.tag = null;
    // Phones (iPhone above all) only start or restart sound inside a tap. Any tap anywhere retries, so sound comes
    // back after the screen locked, a call, or switching apps, not only after the game's own buttons.
    const self = this;
    ['touchend', 'click', 'keydown'].forEach(function (t) {
      document.addEventListener(t, function () { if (self.ctx) self.unlock(); }, { capture: true, passive: true });
    });
  }

  SoundBox.prototype.unlock = function () {
    // iPhone: Web Audio follows the ring/silent switch unless the page asks for "playback" audio (Safari 16.4+).
    try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) { /* older browsers */ }
    if (!navigator.audioSession && !this.tag && /iPhone|iPad|iPod/.test(navigator.userAgent)) {
      try {
        const a = document.createElement('audio');
        a.src = SILENT_WAV; a.loop = true; a.setAttribute('playsinline', ''); a.setAttribute('aria-hidden', 'true');
        const p = a.play(); if (p && p.catch) p.catch(function () { /* next tap tries again */ });
        this.tag = a;
      } catch (e) { /* sound is optional */ }
    }
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this._build();
      }
      if (this.ctx.state !== 'running' && !document.hidden) this.ctx.resume();   // 'suspended' or iPhone's 'interrupted'
    } catch (e) { /* sound is optional */ }
  };

  SoundBox.prototype._build = function () {
    const ctx = this.ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
    comp.connect(ctx.destination);
    this.master = ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(comp);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = this.S.musicVolume; this.musicBus.connect(this.master);
    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = this.S.soundVolume; this.sfxBus.connect(this.master);

    // white noise, reused by drums, wind and whooshes
    const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = nb;

    // a soft hall reverb from decaying noise
    const len = Math.floor(ctx.sampleRate * 1.9);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const ch = ir.getChannelData(c);
      for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    this.reverb = ctx.createConvolver(); this.reverb.buffer = ir;
    const wet = ctx.createGain(); wet.gain.value = 0.2;
    this.reverb.connect(wet); wet.connect(this.musicBus);

    // dotted-eighth echo for the lead
    this.delay = ctx.createDelay(1.5); this.delay.delayTime.value = 0.35;
    const fb = ctx.createGain(); fb.gain.value = 0.3;
    const dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 2600;
    this.delay.connect(dlp); dlp.connect(fb); fb.connect(this.delay);
    const dwet = ctx.createGain(); dwet.gain.value = 0.22;
    dlp.connect(dwet); dwet.connect(this.musicBus);

    // retro pulse waves (25% and 12.5% duty), the NES-style sound
    this.pulse25 = this._pulseWave(0.25);
    this.pulse12 = this._pulseWave(0.125);

    // rolling hum + wind that follow the ball's speed
    const hum = ctx.createOscillator(); hum.type = 'triangle'; hum.frequency.value = 60;
    const humF = ctx.createBiquadFilter(); humF.type = 'lowpass'; humF.frequency.value = 160;
    this.humGain = ctx.createGain(); this.humGain.gain.value = 0.0001;
    hum.connect(humF); humF.connect(this.humGain); this.humGain.connect(this.sfxBus); hum.start();
    this.hum = hum;
    const wind = ctx.createBufferSource(); wind.buffer = nb; wind.loop = true;
    this.windF = ctx.createBiquadFilter(); this.windF.type = 'bandpass'; this.windF.frequency.value = 500; this.windF.Q.value = 0.7;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0.0001;
    wind.connect(this.windF); this.windF.connect(this.windGain); this.windGain.connect(this.sfxBus); wind.start();
  };

  SoundBox.prototype._pulseWave = function (duty) {
    const n = 48, re = new Float32Array(n), im = new Float32Array(n);
    for (let k = 1; k < n; k++) im[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
    return this.ctx.createPeriodicWave(re, im);
  };

  SoundBox.prototype.setMusic = function (on) {
    this.musicOn = on;
    if (this.musicBus) this.musicBus.gain.setTargetAtTime(on ? this.S.musicVolume : 0.0001, this.ctx.currentTime, 0.08);
  };
  SoundBox.prototype.setSfx = function (on) {
    this.sfxOn = on;
    if (this.sfxBus) this.sfxBus.gain.setTargetAtTime(on ? this.S.soundVolume : 0.0001, this.ctx.currentTime, 0.05);
  };
  SoundBox.prototype.duck = function (amount, secs) {
    if (!this.musicBus || !this.musicOn) return;
    const t = this.ctx.currentTime, g = this.musicBus.gain;
    g.cancelScheduledValues(t); g.setTargetAtTime(this.S.musicVolume * amount, t, 0.05);
    g.setTargetAtTime(this.S.musicVolume, t + secs, 0.4);
  };

  SoundBox.prototype.motion = function (speed, grounded, playing) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const on = playing && this.sfxOn;
    const roll = on && grounded && speed > 0.8 ? Math.min(0.06, speed / 40 * 0.05) : 0.0001;
    this.hum.frequency.setTargetAtTime(48 + Math.min(speed, 70) * 2.1, t, 0.05);
    this.humGain.gain.setTargetAtTime(roll, t, 0.06);
    const w = on && speed > 18 ? Math.min(0.12, (speed - 18) / 50 * 0.12) : 0.0001;
    this.windF.frequency.setTargetAtTime(350 + speed * 22, t, 0.1);
    this.windGain.gain.setTargetAtTime(w, t, 0.1);
  };

  // ---- small helpers for one-shot sounds
  SoundBox.prototype._tone = function (o) {
    // o: {type, f, f2, t (start offset), dur, vol, wave, bus, attack, glide}
    const ctx = this.ctx, t = ctx.currentTime + (o.t || 0);
    const osc = ctx.createOscillator();
    if (o.wave) osc.setPeriodicWave(o.wave); else osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + (o.glide || o.dur));
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.vol, t + (o.attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0005, t + o.dur);
    osc.connect(g); g.connect(o.bus || this.sfxBus);
    osc.start(t); osc.stop(t + o.dur + 0.02);
  };
  SoundBox.prototype._noise = function (o) {
    const ctx = this.ctx, t = ctx.currentTime + (o.t || 0);
    const src = ctx.createBufferSource(); src.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = o.filter || 'bandpass'; f.frequency.setValueAtTime(o.f, t);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
    f.Q.value = o.q || 1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.vol, t + (o.attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0005, t + o.dur);
    src.connect(f); f.connect(g); g.connect(o.bus || this.sfxBus);
    src.start(t, Math.random() * 0.5); src.stop(t + o.dur + 0.02);
  };
  SoundBox.prototype._ok = function () { return this.ctx && this.sfxOn; };

  // ---- sound effects
  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31];
  SoundBox.prototype.coin = function (streak) {
    if (!this._ok()) return;
    const base = 76 + PENTA[Math.min(streak, PENTA.length - 1)];
    this._tone({ wave: this.pulse25, f: hz(base), dur: 0.08, vol: 0.07 });
    this._tone({ type: 'sine', f: hz(base + 7), t: 0.055, dur: 0.22, vol: 0.09 });
  };
  SoundBox.prototype.bigStar = function () {
    if (!this._ok()) return;
    [0, 4, 7, 12, 16].forEach((n, i) => this._tone({ type: 'triangle', f: hz(84 + n), t: i * 0.05, dur: 0.3, vol: 0.08 }));
  };
  SoundBox.prototype.jump = function (double) {
    if (!this._ok()) return;
    if (double) {
      this._tone({ type: 'square', f: 520, f2: 1250, dur: 0.18, vol: 0.06 });
      this._tone({ type: 'sine', f: 1560, t: 0.06, dur: 0.2, vol: 0.05 });
    } else {
      this._tone({ type: 'sine', f: 260, f2: 720, dur: 0.2, vol: 0.16 });
      this._tone({ wave: this.pulse25, f: 330, f2: 660, dur: 0.12, vol: 0.04 });
    }
  };
  SoundBox.prototype.land = function (power) {
    if (!this._ok()) return;
    this._tone({ type: 'sine', f: 120, f2: 60, dur: 0.14, vol: Math.min(0.25, 0.06 + power * 0.012) });
  };
  SoundBox.prototype.tap = function (combo) {
    if (!this._ok()) return;
    const f = 300 * Math.pow(2, Math.min(combo, 18) / 12);
    this._noise({ f: f * 2, f2: f * 6, dur: 0.16, vol: 0.12, q: 2 });
    this._tone({ wave: this.pulse12, f: f, f2: f * 2, dur: 0.1, vol: 0.05 });
  };
  SoundBox.prototype.boostPad = function () {
    if (!this._ok()) return;
    this._noise({ f: 400, f2: 4000, dur: 0.5, vol: 0.2, q: 1.5 });
    [0, 7, 12, 19].forEach((n, i) => this._tone({ wave: this.pulse25, f: hz(64 + n), t: i * 0.04, dur: 0.12, vol: 0.05 }));
  };
  SoundBox.prototype.spring = function () {
    if (!this._ok()) return;
    this._tone({ type: 'sine', f: 150, f2: 900, dur: 0.4, vol: 0.2, glide: 0.35 });
    this._tone({ type: 'triangle', f: 300, f2: 1800, t: 0.03, dur: 0.35, vol: 0.06 });
  };
  SoundBox.prototype.portal = function () {
    if (!this._ok()) return;
    [0, 4, 7, 11, 14, 16, 19, 23].forEach((n, i) => this._tone({ type: 'triangle', f: hz(72 + n), t: i * 0.045, dur: 0.5, vol: 0.06 }));
    this._noise({ f: 800, f2: 6000, dur: 0.9, vol: 0.08, q: 3 });
  };
  SoundBox.prototype.checkpoint = function () {
    if (!this._ok()) return;
    this._tone({ type: 'sine', f: hz(79), dur: 0.25, vol: 0.12 });
    this._tone({ type: 'sine', f: hz(86), t: 0.1, dur: 0.45, vol: 0.12 });
    this._tone({ wave: this.pulse25, f: hz(91), t: 0.1, dur: 0.18, vol: 0.03 });
  };
  SoundBox.prototype.fall = function () {
    if (!this._ok()) return;
    this._tone({ type: 'sine', f: 1100, f2: 240, dur: 0.75, vol: 0.12, glide: 0.7 }); // friendly slide whistle
  };
  SoundBox.prototype.respawn = function () {
    if (!this._ok()) return;
    [0, 7, 12].forEach((n, i) => this._tone({ type: 'triangle', f: hz(72 + n), t: i * 0.07, dur: 0.22, vol: 0.08 }));
  };
  SoundBox.prototype.bump = function () {
    if (!this._ok()) return;
    this._tone({ type: 'sine', f: 180, f2: 420, dur: 0.22, vol: 0.18 });
    this._tone({ type: 'sine', f: 420, f2: 200, t: 0.1, dur: 0.2, vol: 0.1 });
  };
  SoundBox.prototype.rail = function () {
    if (!this._ok()) return;
    this._tone({ type: 'triangle', f: 700, f2: 500, dur: 0.07, vol: 0.04 });
  };
  SoundBox.prototype.magic = function () {
    if (!this._ok()) return;
    [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => this._tone({ type: 'sine', f: hz(79 + n), t: i * 0.07, dur: 0.6, vol: 0.07 }));
  };
  SoundBox.prototype.beep = function (high) {
    if (!this._ok()) return;
    this._tone({ wave: this.pulse25, f: high ? 1046 : 523, dur: high ? 0.45 : 0.18, vol: 0.09 });
  };
  SoundBox.prototype.win = function () {
    if (!this._ok()) return;
    this.duck(0.25, 2.4);
    const seq = [[72, 0], [76, 0.12], [79, 0.24], [84, 0.36], [79, 0.52], [84, 0.64], [88, 0.8]];
    seq.forEach((p) => {
      this._tone({ wave: this.pulse25, f: hz(p[0]), t: p[1], dur: 0.26, vol: 0.09 });
      this._tone({ type: 'triangle', f: hz(p[0] - 12), t: p[1], dur: 0.3, vol: 0.08 });
    });
    [72, 76, 79, 84].forEach((m) => this._tone({ type: 'sine', f: hz(m), t: 0.8, dur: 1.4, vol: 0.06, attack: 0.02 }));
    for (let i = 0; i < 6; i++) this._noise({ f: 3000 + i * 500, dur: 0.3, vol: 0.05, t: 0.9 + i * 0.12, filter: 'highpass' });
  };

  // ---- learning sounds
  SoundBox.prototype.correct = function (streak) {
    if (!this._ok()) return;
    const base = 72 + Math.min(streak, 8) * 2;
    [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => this._tone({ type: 'triangle', f: hz(base + n), t: i * 0.045, dur: 0.38, vol: 0.09 }));
    [0, 7, 12].forEach((n, i) => this._tone({ wave: this.pulse25, f: hz(base + 12 + n), t: 0.32 + i * 0.06, dur: 0.2, vol: 0.05 }));
    this._noise({ f: 2500, f2: 9000, dur: 0.7, vol: 0.06, q: 2 });
  };
  SoundBox.prototype.wrong = function () {
    if (!this._ok()) return;
    this._tone({ type: 'triangle', f: 392, f2: 370, dur: 0.24, vol: 0.12 });
    this._tone({ type: 'triangle', f: 330, f2: 262, t: 0.22, dur: 0.5, vol: 0.12, glide: 0.45 });
  };
  SoundBox.prototype.flip = function () {
    if (!this._ok()) return;
    [0, 5, 10].forEach((n, i) => this._tone({ wave: this.pulse12, f: hz(84 + n), t: i * 0.05, dur: 0.08, vol: 0.04 }));
  };
  SoundBox.prototype.superOn = function () {
    if (!this._ok()) return;
    [0, 4, 7, 11, 14, 18, 21, 24, 28].forEach((n, i) => this._tone({ wave: this.pulse25, f: hz(67 + n), t: i * 0.04, dur: 0.18, vol: 0.06 }));
    this._noise({ f: 600, f2: 7000, dur: 0.9, vol: 0.1, q: 1.5 });
  };

  // ---------------------------------------------------------------- the sequencer
  function Music(box) {
    this.box = box;
    this.playing = false;
    this.timer = null;
  }

  Music.prototype.play = function (songKey, key, bpm, lead) {
    const box = this.box;
    if (!box.ctx) return;
    this.stop();
    this.song = SONGS[songKey] || SONGS.sky;
    this.key = key || 0;
    this.bpm = bpm || 128;
    this.lead = lead || 'chip';
    this.stepDur = 60 / this.bpm / 4;
    this.formIdx = 0; this.bar = 0; this.step = 0;
    this.out = box.ctx.createGain();
    this.out.gain.value = 0.0001;
    this.out.gain.setTargetAtTime(1, box.ctx.currentTime + 0.05, 0.3);
    this.out.connect(box.musicBus);
    this.nextT = box.ctx.currentTime + 0.1;
    this.t0 = this.nextT;
    this.playing = true;
    const self = this;
    this.timer = setInterval(function () { self._tick(); }, 25);
    this._tick();
  };

  Music.prototype.stop = function () {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.out && this.box.ctx) {
      const o = this.out, t = this.box.ctx.currentTime;
      o.gain.cancelScheduledValues(t); o.gain.setTargetAtTime(0.0001, t, 0.15);
      setTimeout(function () { try { o.disconnect(); } catch (e) { /* gone */ } }, 900);
    }
    this.out = null;
    this.playing = false;
  };

  // beats since the song started (for visuals that pulse with the music)
  Music.prototype.beat = function () {
    if (!this.playing || !this.box.ctx) return 0;
    return Math.max(0, (this.box.ctx.currentTime - this.t0) / (this.stepDur * 4));
  };

  Music.prototype._tick = function () {
    const ctx = this.box.ctx;
    if (!ctx || !this.playing) return;
    if (this.nextT < ctx.currentTime - 0.2) this.nextT = ctx.currentTime + 0.05; // tab was asleep: skip ahead
    while (this.nextT < ctx.currentTime + 0.14) {
      this._step(this.nextT);
      this.nextT += this.stepDur;
      this.step++;
      if (this.step === 16) {
        this.step = 0; this.bar++;
        const sec = this.song.sections[this.song.form[this.formIdx]];
        if (this.bar >= sec.bars.length) {
          this.bar = 0; this.formIdx++;
          if (this.formIdx >= this.song.form.length) this.formIdx = this.song.loopTo;
        }
      }
    }
  };

  Music.prototype._step = function (t) {
    const song = this.song, secName = song.form[this.formIdx], sec = song.sections[secName];
    const step = this.step, bar = this.bar, key = this.key;
    const chordsInBar = sec.bars[bar];
    const chord = chordsInBar.length > 1 && step >= 8 ? chordsInBar[1] : chordsInBar[0];
    const lastBar = bar === sec.bars.length - 1;
    const sd = this.stepDur;

    // ---- drums
    const dp = DRUMS[sec.drums] || DRUMS.verse;
    if (dp.kick.indexOf(step) >= 0) this._kick(t);
    if (dp.snare.indexOf(step) >= 0) this._snare(t, 0.32);
    if (dp.clap.indexOf(step) >= 0) this._clap(t);
    if (dp.open.indexOf(step) >= 0) this._hat(t, true);
    else if (dp.hat.indexOf(step) >= 0) this._hat(t, false, step % 4 === 2 ? 1 : 0.6);
    if (sec.build && lastBar && step >= 8) this._snare(t, 0.12 + (step - 8) * 0.03); // build-up roll
    if (lastBar && !sec.build && secName !== 'intro' && step >= 12 && step % 1 === 0 && sec.drums !== 'half') {
      if (step === 12 || step === 14 || step === 15) this._snare(t, 0.22); // small fill
    }
    if (secName === 'intro' && lastBar && step >= 8) this._snare(t, 0.06 + (step - 8) * 0.025);
    if (sec.crash && bar === 0 && step === 0) this._crash(t);

    // ---- bass
    const bp = BASS[sec.bass] || BASS.octave;
    const bassRoot = 40 + ((chord.root + key - 4 + 24) % 12);
    for (let i = 0; i < bp.length; i++) {
      if (bp[i][0] === step) this._bass(t, bassRoot + bp[i][1], bp[i][2] * sd);
    }

    // ---- chords
    const base = 55 + ((chord.root + key - 7 + 24) % 12);
    const notes = chord.tones.slice(0, 4).map(function (x) { return base + x; });
    const sp = STABS[sec.stabs] || [];
    for (let i = 0; i < sp.length; i++) if (sp[i][0] === step) this._stab(t, notes, sp[i][1] * sd);
    if (sec.pad && (step === 0 || (chordsInBar.length > 1 && step === 8))) {
      this._pad(t, notes, (chordsInBar.length > 1 ? 8 : 16) * sd);
    }

    // ---- arpeggio (16ths, retro pulse)
    if (sec.arp || sec.chip) {
      const order = [0, 1, 2, 3, 2, 1, 2, 3];
      const tone = chord.tones[order[step % 8] % chord.tones.length];
      const m = base + 12 + tone + (step % 8 >= 4 ? 0 : 0);
      this._arp(t, m, sd * 0.9, sec.chip ? 0.05 : 0.03);
    }

    // ---- melody
    if (sec.melBars) {
      const ev = sec.melBars[bar];
      for (let i = 0; i < ev.length; i++) {
        if (ev[i].step === step) {
          const m = ev[i].m + key + song.melOct;
          this._lead(t, m, ev[i].len * sd, sec.double, sec.chip);
        }
      }
    }
  };

  // ---- instruments
  Music.prototype._kick = function (t) {
    const ctx = this.box.ctx;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(165, t); o.frequency.exponentialRampToValueAtTime(46, t + 0.12);
    g.gain.setValueAtTime(0.95, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + 0.36);
  };
  Music.prototype._noiseHit = function (t, type, f, q, vol, dur, dest) {
    const ctx = this.box.ctx;
    const s = ctx.createBufferSource(); s.buffer = this.box.noise;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(fl); fl.connect(g); g.connect(dest || this.out);
    s.start(t, Math.random() * 0.4); s.stop(t + dur + 0.02);
    return g;
  };
  Music.prototype._snare = function (t, vol) {
    this._noiseHit(t, 'bandpass', 1900, 0.8, vol, 0.17);
    const ctx = this.box.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(150, t + 0.08);
    g.gain.setValueAtTime(vol * 0.7, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + 0.1);
  };
  Music.prototype._clap = function (t) {
    for (let i = 0; i < 3; i++) this._noiseHit(t + i * 0.011, 'bandpass', 1300, 1.2, 0.16, 0.03);
    const g = this._noiseHit(t + 0.033, 'bandpass', 1200, 1, 0.14, 0.16);
    g.connect(this.box.reverb);
  };
  Music.prototype._hat = function (t, open, acc) {
    this._noiseHit(t, 'highpass', 8000, 0.7, open ? 0.07 : 0.05 * (acc || 1), open ? 0.2 : 0.035);
  };
  Music.prototype._crash = function (t) {
    const g = this._noiseHit(t, 'highpass', 5200, 0.5, 0.09, 1.4);
    g.connect(this.box.reverb);
  };
  Music.prototype._bass = function (t, m, dur) {
    const ctx = this.box.ctx;
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
    o1.type = 'sawtooth'; o2.type = 'square';
    o1.frequency.value = hz(m); o2.frequency.value = hz(m); o2.detune.value = -8;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 7;
    f.frequency.setValueAtTime(2000, t); f.frequency.exponentialRampToValueAtTime(320, t + 0.14);
    const g = ctx.createGain();
    const end = t + Math.max(0.08, dur * 0.92);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.2, t + 0.006);
    g.gain.setValueAtTime(0.16, end - 0.03); g.gain.exponentialRampToValueAtTime(0.0008, end);
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(this.out);
    o1.start(t); o2.start(t); o1.stop(end + 0.02); o2.stop(end + 0.02);
  };
  Music.prototype._stab = function (t, notes, dur) {
    // electric-piano style: triangle body + soft bell overtone
    const ctx = this.box.ctx;
    const g = ctx.createGain();
    const end = t + Math.max(0.1, dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.055, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.03, t + 0.18); g.gain.exponentialRampToValueAtTime(0.0008, end + 0.12);
    g.connect(this.out); g.connect(this.box.reverb);
    notes.forEach(function (m) {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = hz(m);
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = hz(m) * 2;
      const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.35, t); g2.gain.exponentialRampToValueAtTime(0.01, t + 0.15);
      o.connect(g); o2.connect(g2); g2.connect(g);
      o.start(t); o2.start(t); o.stop(end + 0.15); o2.stop(t + 0.2);
    });
  };
  Music.prototype._pad = function (t, notes, dur) {
    const ctx = this.box.ctx;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1500; f.Q.value = 0.5;
    const g = ctx.createGain();
    const end = t + dur;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.016, t + 0.12);
    g.gain.setValueAtTime(0.016, end - 0.08); g.gain.linearRampToValueAtTime(0.0001, end + 0.05);
    f.connect(g); g.connect(this.out); g.connect(this.box.reverb);
    notes.forEach(function (m) {
      [-9, 9].forEach(function (det) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m + 12); o.detune.value = det;
        o.connect(f); o.start(t); o.stop(end + 0.1);
      });
    });
  };
  Music.prototype._arp = function (t, m, dur, vol) {
    const ctx = this.box.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.setPeriodicWave(this.box.pulse12); o.frequency.value = hz(m);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + Math.min(dur, 0.1));
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + dur + 0.02);
  };
  Music.prototype._lead = function (t, m, dur, double, chip) {
    const ctx = this.box.ctx;
    const o = ctx.createOscillator();
    const lead = chip ? 'chip' : this.lead;
    if (lead === 'chip') o.setPeriodicWave(this.box.pulse25);
    else if (lead === 'saw') o.type = 'sawtooth';
    else o.type = 'square';
    o.frequency.value = hz(m);
    // vibrato that fades in on long notes
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = 5.6; lg.gain.setValueAtTime(0, t);
    lg.gain.linearRampToValueAtTime(dur > 0.3 ? 14 : 3, t + Math.min(dur, 0.4));
    lfo.connect(lg); lg.connect(o.detune);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lead === 'saw' ? 2600 : 3600; f.Q.value = 1;
    const g = ctx.createGain();
    const end = t + Math.max(0.06, dur * 0.94);
    const vol = lead === 'saw' ? 0.075 : 0.085;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.setTargetAtTime(vol * 0.75, t + 0.05, 0.12);
    g.gain.setValueAtTime(vol * 0.7, end - 0.02); g.gain.exponentialRampToValueAtTime(0.0008, end + 0.05);
    o.connect(f); f.connect(g); g.connect(this.out); g.connect(this.box.delay);
    o.start(t); lfo.start(t); o.stop(end + 0.08); lfo.stop(end + 0.08);
    if (double) { // sparkly octave on top in the chorus
      const o2 = ctx.createOscillator(), g2 = ctx.createGain();
      o2.type = 'triangle'; o2.frequency.value = hz(m + 12);
      g2.gain.setValueAtTime(0.0001, t); g2.gain.linearRampToValueAtTime(0.035, t + 0.01);
      g2.gain.exponentialRampToValueAtTime(0.0008, end + 0.05);
      o2.connect(g2); g2.connect(this.out); g2.connect(this.box.reverb);
      o2.start(t); o2.stop(end + 0.08);
    }
  };

  window.StarBallAudio = { SoundBox: SoundBox, Music: Music, SONGS: SONGS };
})();
