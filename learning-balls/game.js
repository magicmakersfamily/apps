// Learning Balls: James's Star Ball Sky Run turned into a learning race. Pick what to learn (ABC, numbers, adding,
// shapes, colours, Chinese numbers...), roll under the right answer on the track, go faster, beat your best time.
// Forked from games/star-ball-sky-run (v1.1, with James's glitter trail) on 2026-12-01. Three.js r128 (vendored).
// courses.js says what to learn; this file is the engine; music.js makes all sounds.
(function () {
  'use strict';

  // ------------------------------------------------------------------ settings (settings.js can change these)
  const DEF = {
    musicVolume: 0.42, soundVolume: 0.8, voice: true, voiceRate: 0.95,
    autoRoll: true, autoRollSpeed: 11, rollSpeed: 17,
    tapBoost: 2.6, tapBoostGrowth: 0.3, comboWindow: 0.5, maxSpeed: 68,
    jumpPower: 13, doubleJump: true, helpAfterFalls: 2, pixelRatioMax: 1.75,
    starTrailSeconds: 1.2, starTrailSpacing: 0.7,
    lanes: 3, easyGates: 3, gateWidth: 12.6, correctBoost: 14, wrongSlow: 0.55, thinkSecs: 1.4,
    steerAccel: 90, steerMax: 16, steerHoldSecs: 0.15, hopStep: 3, hopSpeed: 10,
    showAnswerAfterMiss: true, gatesPerWorld: 6, fillerMin: 25, fillerMax: 55, gapChance: 0.1, padChance: 0.1, lookAhead: 420
  };
  const S = Object.assign({}, DEF, window.LAB_SETTINGS || {});
  const Q = new URLSearchParams(location.search);
  const DEBUG = { autopilot: Q.get('autopilot') === '1', notap: Q.get('notap') === '1', nojump: Q.get('nojump') === '1',
    miss: Number(Q.get('miss')) || 0, player: Q.get('player'), course: Q.get('course'), speedup: Math.max(1, Math.min(8, Number(Q.get('speedup')) || 1)) };

  const $ = (id) => document.getElementById(id);
  const canvas = $('game'), fx = $('fx'), fxc = fx.getContext('2d');

  function fatal(msg) {
    $('err-t').textContent = msg;
    $('err').classList.remove('hide');
    $('menu').classList.add('hide');
  }
  if (typeof THREE === 'undefined') { fatal('The 3D engine did not load. Please reload the page.'); return; }

  const G = -32;          // gravity
  const R = 0.85;         // ball radius
  const PI = Math.PI;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ------------------------------------------------------------------ audio
  const box = new window.StarBallAudio.SoundBox(S);
  const music = new window.StarBallAudio.Music(box);

  // ------------------------------------------------------------------ renderer, scene, camera
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    fatal('This browser cannot show 3D graphics. Try Safari or Chrome.');
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, S.pixelRatioMax));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xbfe6ff, 70, 560);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 1600);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x8fc7ff, 0.95);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4d6, 1.25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 80;
  sun.shadow.camera.left = -14; sun.shadow.camera.right = 14; sun.shadow.camera.top = 14; sun.shadow.camera.bottom = -14;
  sun.shadow.bias = -0.0015;
  scene.add(sun); scene.add(sun.target);

  // ------------------------------------------------------------------ canvas textures
  function canvasTex(w, h, draw, opts) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    draw(g, w, h);
    const t = new THREE.CanvasTexture(c);
    if (!opts || opts.repeat !== false) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
    t.anisotropy = 4;
    return t;
  }
  function star2D(g, cx, cy, ro, ri, pts) {
    g.beginPath();
    for (let i = 0; i < pts * 2; i++) {
      const r = i % 2 ? ri : ro, a = (i * PI) / pts - PI / 2;
      if (i === 0) g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); else g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    g.closePath();
  }
  function rr(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }

  const TRACK_TEX = {
    wood: canvasTex(256, 256, function (g, w, h) {
      for (let i = 0; i < 8; i++) {
        const y = i * 32;
        g.fillStyle = i % 2 ? '#c06a2a' : '#d27e38'; g.fillRect(0, y, w, 32);
        g.fillStyle = 'rgba(120,60,20,0.16)';
        for (let k = 0; k < 7; k++) g.fillRect(Math.random() * w, y + 4 + k * 4, 40 + Math.random() * 90, 1.6);
        g.fillStyle = '#8a4a1c'; g.fillRect(0, y, w, 3);
        g.fillStyle = 'rgba(60,30,10,0.5)';
        [30, w - 30].forEach(function (x) { g.beginPath(); g.arc(x, y + 16, 2.6, 0, PI * 2); g.fill(); });
      }
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, 12, h); g.fillRect(w - 12, 0, 12, h);
      g.fillStyle = '#ff5a5f'; for (let y = 0; y < h; y += 32) { g.fillRect(0, y, 12, 16); g.fillRect(w - 12, y + 16, 12, 16); }
    }),
    candy: canvasTex(256, 256, function (g, w, h) {
      g.fillStyle = '#fff1f8'; g.fillRect(0, 0, w, h);
      g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip();
      g.fillStyle = '#ff8cc6';
      for (let x = -h; x < w + h; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 28, 0); g.lineTo(x + 28 + h, h); g.lineTo(x + h, h); g.closePath(); g.fill(); }
      g.restore();
      const sprinkles = ['#7ee8fa', '#ffe66d', '#a685e2', '#5ce1a5', '#ffffff'];
      for (let i = 0; i < 70; i++) {
        g.save(); g.translate(20 + Math.random() * (w - 40), Math.random() * h); g.rotate(Math.random() * PI);
        g.fillStyle = sprinkles[i % sprinkles.length]; rr(g, -6, -2, 12, 4, 2); g.fill(); g.restore();
      }
      g.fillStyle = '#4fe0c8'; g.fillRect(0, 0, 14, h); g.fillRect(w - 14, 0, 14, h);
    }),
    neon: canvasTex(256, 256, function (g, w, h) {
      g.fillStyle = '#121638'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(41,240,255,0.55)'; g.lineWidth = 3;
      for (let x = 32; x < w; x += 48) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      for (let y = 0; y < h; y += 48) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      g.fillStyle = '#ff4fd8'; for (let y = 0; y < h; y += 64) g.fillRect(w / 2 - 4, y, 8, 34);
      g.fillStyle = '#29f0ff'; g.fillRect(0, 0, 12, h); g.fillRect(w - 12, 0, 12, h);
    }),
    tiles: canvasTex(256, 256, function (g, w, h) {
      g.fillStyle = '#fff1dc'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        g.fillStyle = (x + y) % 2 ? '#e39b62' : '#f0b47c'; g.fillRect(x * 64 + 3, y * 64 + 3, 58, 58);
        g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(x * 64 + 8, y * 64 + 8, 20, 6);
      }
      g.fillStyle = '#2ed3b7'; g.fillRect(0, 0, 14, h); g.fillRect(w - 14, 0, 14, h);
      g.fillStyle = '#fff3df'; for (let y = 0; y < h; y += 32) { g.fillRect(0, y, 14, 10); g.fillRect(w - 14, y + 16, 14, 10); }
    }),
    rainbow: canvasTex(256, 64, function (g, w, h) {
      const cols = ['#ff4d4d', '#ff9f1c', '#ffe14d', '#4cd964', '#3ab0ff', '#7a5cff', '#d65cff'];
      cols.forEach(function (c, i) { g.fillStyle = c; g.fillRect(i * w / cols.length, 0, w / cols.length + 1, h); });
      g.fillStyle = 'rgba(255,255,255,0.35)'; for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 4);
    })
  };

  const softDot = canvasTex(128, 128, function (g, w) {
    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, w);
  }, { repeat: false });
  // a twinkling 4-point star for the glitter trail after a gold star
  const sparkleTex = canvasTex(128, 128, function (g, w) {
    const c = w / 2;
    const gr = g.createRadialGradient(c, c, 0, c, c, c);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, w);
    g.fillStyle = '#ffffff';
    star2D(g, c, c, 60, 9, 4); g.fill();
    g.save(); g.translate(c, c); g.rotate(PI / 4); star2D(g, 0, 0, 30, 5, 4); g.fill(); g.restore();
  }, { repeat: false });
  const cloudTex = canvasTex(256, 160, function (g, w, h) {
    const puffs = [[70, 100, 52], [125, 78, 64], [185, 98, 50], [100, 112, 46], [160, 116, 44], [210, 118, 36], [45, 120, 34]];
    puffs.forEach(function (p) {
      const gr = g.createRadialGradient(p[0], p[1] - p[2] * 0.3, p[2] * 0.2, p[0], p[1], p[2]);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.75, 'rgba(250,252,255,0.95)'); gr.addColorStop(1, 'rgba(235,242,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(p[0], p[1], p[2], 0, PI * 2); g.fill();
    });
  }, { repeat: false });
  const seaTex = canvasTex(512, 512, function (g, w, h) {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 140; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 20 + Math.random() * 60;
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
        const gr = g.createRadialGradient(x + ox * w, y + oy * h, 0, x + ox * w, y + oy * h, r);
        gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(x + ox * w, y + oy * h, r, 0, PI * 2); g.fill();
      }
    }
  });
  const chevronTex = canvasTex(128, 128, function (g, w, h) {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#fff36b'; g.lineWidth = 16; g.lineCap = 'round'; g.lineJoin = 'round';
    for (let k = 0; k < 2; k++) {
      const y = 20 + k * 64;
      g.beginPath(); g.moveTo(18, y + 34); g.lineTo(64, y); g.lineTo(110, y + 34); g.stroke();
    }
  });
  const padTex = canvasTex(128, 128, function (g, w, h) {
    const gr = g.createRadialGradient(64, 64, 6, 64, 64, 64);
    gr.addColorStop(0, '#fff7a8'); gr.addColorStop(0.5, '#ff7ab6'); gr.addColorStop(1, '#ff3d7f');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffffff';
    g.beginPath(); g.moveTo(64, 18); g.lineTo(100, 60); g.lineTo(76, 60); g.lineTo(76, 108); g.lineTo(52, 108); g.lineTo(52, 60); g.lineTo(28, 60); g.closePath(); g.fill();
  }, { repeat: false });
  const spiralTex = canvasTex(256, 256, function (g, w) {
    g.translate(w / 2, w / 2);
    for (let a = 0; a < 6; a++) {
      g.rotate(PI / 3);
      const gr = g.createLinearGradient(0, 0, w / 2, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(0, 0);
      for (let t = 0; t <= 1; t += 0.05) g.lineTo(Math.cos(t * 2.2) * t * w / 2, Math.sin(t * 2.2) * t * w / 2);
      for (let t = 1; t >= 0; t -= 0.05) g.lineTo(Math.cos(t * 2.2 + 0.35) * t * w / 2, Math.sin(t * 2.2 + 0.35) * t * w / 2);
      g.closePath(); g.fill();
    }
  }, { repeat: false });
  const signTex = canvasTex(128, 128, function (g) {
    g.fillStyle = '#ffd93d'; g.strokeStyle = '#ffffff'; g.lineWidth = 8;
    g.beginPath(); g.arc(64, 64, 56, 0, PI * 2); g.fill(); g.stroke();
    g.strokeStyle = '#3b2a7a'; g.lineWidth = 12; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(26, 92); g.quadraticCurveTo(64, 10, 100, 70); g.stroke();
    g.fillStyle = '#3b2a7a'; g.beginPath(); g.moveTo(112, 58); g.lineTo(104, 92); g.lineTo(84, 66); g.closePath(); g.fill();
    g.fillStyle = '#2f7bff'; g.beginPath(); g.arc(30, 96, 12, 0, PI * 2); g.fill();
  }, { repeat: false });
  function stripesTex(cols, n, vertical) {
    return canvasTex(128, 128, function (g, w, h) {
      for (let i = 0; i < n; i++) {
        g.fillStyle = cols[i % cols.length];
        if (vertical) g.fillRect(i * w / n, 0, w / n + 1, h); else g.fillRect(0, i * h / n, w, h / n + 1);
      }
    });
  }
  const flagTex = canvasTex(256, 64, function (g, w, h) {
    for (let y = 0; y < 2; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? '#222' : '#fff'; g.fillRect(x * 32, y * 32, 32, 32); }
  }, { repeat: false });
  const cpTex = canvasTex(256, 64, function (g, w, h) {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffcc33';
    for (let i = 0; i < 5; i++) { star2D(g, 28 + i * 50, 32, 20, 9, 5); g.fill(); }
  }, { repeat: false });

  // ------------------------------------------------------------------ worlds (themes)
  const THEMES = {
    sky: {
      name: 'Sunny Sky', emoji: '☀️', top: 0x2f86ff, mid: 0xa6dcff, bot: 0xeaf7ff, fog: 0xc4e8ff, fogNear: 80, fogFar: 600,
      hemiSky: 0xffffff, hemiGround: 0x8fc7ff, hemiI: 0.8, sunC: 0xfff1d0, sunI: 1.1, sea: 0xffffff, seaO: 0.95,
      tex: 'wood', side: 0xb8682c, rail: 0xff5a5f, glass: 0x9be7ff, post: 0xffffff, tube: 0x7fdcff, sunGlow: 0xfff3b0
    },
    candy: {
      name: 'Candy Clouds', emoji: '🍭', top: 0xff5fae, mid: 0xffc4e6, bot: 0xfff2fb, fog: 0xffd4ee, fogNear: 80, fogFar: 560,
      hemiSky: 0xffffff, hemiGround: 0xffa6d6, hemiI: 0.85, sunC: 0xfff0f6, sunI: 1.05, sea: 0xffe0f2, seaO: 0.95,
      tex: 'candy', side: 0xff7eb8, rail: 0x3fd9c0, glass: 0xffffff, post: 0xfff3a0, tube: 0xff9ed8, sunGlow: 0xffffff
    },
    space: {
      name: 'Neon Space', emoji: '🚀', top: 0x05021a, mid: 0x2b1066, bot: 0x0b0630, fog: 0x1b0b42, fogNear: 70, fogFar: 640,
      hemiSky: 0x9ab8ff, hemiGround: 0x3b1d77, hemiI: 0.9, sunC: 0xd6e4ff, sunI: 0.95, sea: 0x5a2aa8, seaO: 0.55,
      tex: 'neon', side: 0x1b1f4a, rail: 0x29f0ff, glass: 0xb04bff, post: 0xff4fd8, tube: 0x7a5cff, sunGlow: 0x8a7bff
    },
    sunset: {
      name: 'Sunset Canyon', emoji: '🌅', top: 0x3b1d78, mid: 0xff7f5c, bot: 0xffd27a, fog: 0xff9e70, fogNear: 80, fogFar: 580,
      hemiSky: 0xffe3c0, hemiGround: 0x8a3d6b, hemiI: 0.82, sunC: 0xffc690, sunI: 1.05, sea: 0xffc8a0, seaO: 0.9,
      tex: 'tiles', side: 0xc4532d, rail: 0x2ed3b7, glass: 0xffd59a, post: 0xffffff, tube: 0xffb36b, sunGlow: 0xffd27a
    }
  };
  const THEME_KEYS = Object.keys(THEMES);
  const weights = { sky: 1, candy: 0, space: 0, sunset: 0 };
  let themeNow = 'sky';

  // sky dome: a big gradient sphere around the camera with a soft sun glow
  const domeMat = new THREE.ShaderMaterial({
    uniforms: {
      top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, bot: { value: new THREE.Color() },
      glow: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0.3, 0.25, -1).normalize() }
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform vec3 top; uniform vec3 mid; uniform vec3 bot; uniform vec3 glow; uniform vec3 sunDir; varying vec3 vDir;',
      'void main(){ float h = vDir.y; vec3 c = h > 0.0 ? mix(mid, top, pow(clamp(h * 1.4, 0.0, 1.0), 0.6)) : mix(mid, bot, pow(clamp(-h * 2.0, 0.0, 1.0), 0.6));',
      ' float s = max(dot(normalize(vDir), sunDir), 0.0); c += glow * (pow(s, 90.0) * 0.55 + pow(s, 10.0) * 0.16);',
      ' gl_FragColor = vec4(c, 1.0); }'
    ].join('\n'),
    side: THREE.BackSide, depthWrite: false, fog: false
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 16), domeMat);
  dome.renderOrder = -3;
  scene.add(dome);

  // star field (space)
  const starGeo = new THREE.BufferGeometry();
  (function () {
    const n = 900, p = new Float32Array(n * 3), rnd = mulberry32(7);
    for (let i = 0; i < n; i++) {
      const u = rnd() * 2 - 1, a = rnd() * PI * 2, r = 1000;
      p[i * 3] = Math.sqrt(1 - u * u) * Math.cos(a) * r; p[i * 3 + 1] = Math.abs(u) * r * 0.9 + 20; p[i * 3 + 2] = Math.sqrt(1 - u * u) * Math.sin(a) * r;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(p, 3));
  })();
  const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2.4, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -2;
  scene.add(stars);

  // far-away background pieces that move with the camera, one group per world
  const farGroups = {};
  const farMats = {};
  function farSprite(theme, tex, dir, dist, sx, sy, color) {
    const m = new THREE.SpriteMaterial({ map: tex, color: color || 0xffffff, transparent: true, fog: false, depthWrite: false, opacity: 0 });
    const sp = new THREE.Sprite(m);
    sp.position.copy(new THREE.Vector3(dir[0], dir[1], dir[2]).normalize().multiplyScalar(dist));
    sp.scale.set(sx, sy, 1);
    sp.renderOrder = -2;
    farGroups[theme].add(sp); farMats[theme].push(m);
    return sp;
  }
  function mountainRing(theme, colors, jag, seed) {
    const tex = canvasTex(1024, 256, function (g, w, h) {
      const rnd = mulberry32(seed);
      colors.forEach(function (col, layer) {
        g.fillStyle = col;
        g.beginPath(); g.moveTo(0, h);
        let y = h * (0.35 + layer * 0.18);
        for (let x = 0; x <= w; x += 16) {
          y = clamp(y + (rnd() - 0.5) * jag, h * (0.15 + layer * 0.18), h * (0.75 + layer * 0.05));
          g.lineTo(x, y);
        }
        g.lineTo(w, h); g.closePath(); g.fill();
      });
    });
    tex.repeat.set(4, 1);
    tex.wrapT = THREE.ClampToEdgeWrapping;
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false, opacity: 0 });
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(820, 820, 190, 64, 1, true), m);
    mesh.position.y = -30;
    mesh.renderOrder = -2;
    farGroups[theme].add(mesh); farMats[theme].push(m);
  }
  THEME_KEYS.forEach(function (k) { farGroups[k] = new THREE.Group(); farMats[k] = []; scene.add(farGroups[k]); });
  (function buildFar() {
    const sunTex = canvasTex(256, 256, function (g, w) {
      const gr = g.createRadialGradient(128, 128, 10, 128, 128, 128);
      gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.28, 'rgba(255,240,170,1)'); gr.addColorStop(0.34, 'rgba(255,230,140,0.55)'); gr.addColorStop(1, 'rgba(255,220,120,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, w);
    }, { repeat: false });
    const rainbowTex = canvasTex(512, 256, function (g, w, h) {
      const cols = ['#ff5a5a', '#ffa23d', '#ffe45c', '#5fe08a', '#4cb8ff', '#8a6bff'];
      cols.forEach(function (c, i) { g.strokeStyle = c; g.globalAlpha = 0.55; g.lineWidth = 16; g.beginPath(); g.arc(256, 256, 220 - i * 16, PI, 0); g.stroke(); });
    }, { repeat: false });
    const synthSun = canvasTex(256, 256, function (g, w) {
      const gr = g.createLinearGradient(0, 20, 0, 236);
      gr.addColorStop(0, '#fff27a'); gr.addColorStop(0.5, '#ff8a3d'); gr.addColorStop(1, '#ff2f86');
      g.fillStyle = gr; g.beginPath(); g.arc(128, 128, 108, 0, PI * 2); g.fill();
      g.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 7; i++) { const y = 140 + i * 14; g.fillRect(0, y, w, 3 + i * 1.3); }
    }, { repeat: false });
    const planetTex = canvasTex(256, 256, function (g, w) {
      g.save(); g.beginPath(); g.arc(128, 128, 78, 0, PI * 2); g.clip();
      const cols = ['#ffb86b', '#ff7aa8', '#c77dff', '#ffd6a5', '#ff9a76'];
      for (let i = 0; i < 12; i++) { g.fillStyle = cols[i % cols.length]; g.fillRect(0, 50 + i * 13, w, 14); }
      const sh = g.createRadialGradient(100, 100, 10, 128, 128, 90);
      sh.addColorStop(0, 'rgba(255,255,255,0.25)'); sh.addColorStop(1, 'rgba(20,0,40,0.55)');
      g.fillStyle = sh; g.fillRect(0, 0, w, w); g.restore();
      g.strokeStyle = 'rgba(255,230,200,0.8)'; g.lineWidth = 7;
      g.beginPath(); g.ellipse(128, 128, 122, 26, -0.35, 0, PI * 2); g.stroke();
    }, { repeat: false });
    const nebula = canvasTex(256, 256, function (g, w) {
      for (let i = 0; i < 14; i++) {
        const x = 40 + Math.random() * 176, y = 40 + Math.random() * 176, r = 40 + Math.random() * 70;
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        const c = i % 2 ? '255,80,220' : '80,160,255';
        gr.addColorStop(0, 'rgba(' + c + ',0.35)'); gr.addColorStop(1, 'rgba(' + c + ',0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, w);
      }
    }, { repeat: false });
    // sky world
    farSprite('sky', sunTex, [0.3, 0.25, -1], 900, 260, 260);
    farSprite('sky', rainbowTex, [-0.55, 0.06, -1], 950, 640, 320);
    mountainRing('sky', ['#bfe1ff', '#9fd0f5'], 22, 3);
    // candy world
    farSprite('candy', sunTex, [0.3, 0.25, -1], 900, 240, 240, 0xffd6ee);
    farSprite('candy', rainbowTex, [0.6, 0.04, -1], 950, 700, 350);
    farSprite('candy', cloudTex, [-0.8, 0.12, -1], 900, 380, 240, 0xffe3f3);
    mountainRing('candy', ['#ffb6dc', '#ff9bd0'], 10, 5);
    // space world
    farSprite('space', planetTex, [0.55, 0.22, -1], 900, 420, 420);
    farSprite('space', planetTex, [-0.9, 0.42, -0.6], 950, 120, 120, 0x9be7ff);
    farSprite('space', nebula, [-0.4, 0.3, -1], 950, 700, 700);
    farSprite('space', nebula, [0.8, 0.5, 0.3], 950, 600, 600);
    // sunset world
    farSprite('sunset', synthSun, [0, 0.07, -1], 900, 380, 380);
    mountainRing('sunset', ['#7b2f87', '#4a1f6a'], 34, 9);
  })();

  // a sea of clouds far below the track
  seaTex.repeat.set(9, 9);
  const seaMat = new THREE.MeshLambertMaterial({ map: seaTex, transparent: true, opacity: 0.95, depthWrite: false, color: 0xffffff });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(3200, 3200), seaMat);
  sea.rotation.x = -PI / 2;
  scene.add(sea);
  const seaBase = new THREE.Mesh(new THREE.PlaneGeometry(3200, 3200), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  seaBase.rotation.x = -PI / 2;
  scene.add(seaBase);

  const C = { a: new THREE.Color(), b: new THREE.Color(), t: new THREE.Color() };
  function mixColor(field, out) {
    out.setRGB(0, 0, 0);
    let sum = 0;
    THEME_KEYS.forEach(function (k) {
      const w = weights[k]; if (w <= 0) return;
      C.t.setHex(THEMES[k][field]); out.r += C.t.r * w; out.g += C.t.g * w; out.b += C.t.b * w; sum += w;
    });
    if (sum > 0) { out.r /= sum; out.g /= sum; out.b /= sum; }
    return out;
  }
  function mixNum(field) {
    let v = 0, sum = 0;
    THEME_KEYS.forEach(function (k) { v += THEMES[k][field] * weights[k]; sum += weights[k]; });
    return sum > 0 ? v / sum : 0;
  }
  function applyWeights() {
    mixColor('top', domeMat.uniforms.top.value);
    mixColor('mid', domeMat.uniforms.mid.value);
    mixColor('bot', domeMat.uniforms.bot.value);
    mixColor('sunGlow', domeMat.uniforms.glow.value);
    domeMat.uniforms.glow.value.multiplyScalar(1 - weights.space * 0.8);
    mixColor('fog', scene.fog.color);
    scene.fog.near = mixNum('fogNear'); scene.fog.far = mixNum('fogFar');
    mixColor('hemiSky', hemi.color); mixColor('hemiGround', hemi.groundColor); hemi.intensity = mixNum('hemiI');
    mixColor('sunC', sun.color); sun.intensity = mixNum('sunI');
    mixColor('sea', seaMat.color); seaMat.opacity = mixNum('seaO');
    mixColor('bot', seaBase.material.color);
    seaBase.material.color.lerp(scene.fog.color, 0.5);
    starMat.opacity = weights.space;
    THEME_KEYS.forEach(function (k) {
      const w = weights[k];
      farGroups[k].visible = w > 0.01;
      farMats[k].forEach(function (m) { m.opacity = w; });
    });
  }
  function setTheme(key, instant) {
    themeNow = key;
    if (instant) THEME_KEYS.forEach(function (k) { weights[k] = k === key ? 1 : 0; });
    applyWeights();
  }
  function stepWeights(dt) {
    let changed = false;
    THEME_KEYS.forEach(function (k) {
      const target = k === themeNow ? 1 : 0;
      if (Math.abs(weights[k] - target) > 0.001) { weights[k] = clamp(weights[k] + Math.sign(target - weights[k]) * dt * 0.9, 0, 1); changed = true; }
    });
    if (changed) applyWeights();
  }

  // ------------------------------------------------------------------ shared materials and shapes for decorations
  const lam = (c, extra) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, extra || {}));
  const M = {
    grass: lam(0x5ad45a), dirt: lam(0x9a6234), rock: lam(0xa06a3d), trunk: lam(0x8b5a2b), leaf: lam(0x2fbf4f), leaf2: lam(0x52d273),
    flowerP: lam(0xff7ab6), flowerY: lam(0xffe14d), basket: lam(0xa0522d), white: lam(0xffffff),
    balloonA: lam(0xffffff, { map: stripesTex(['#ff5a5f', '#ffd93d', '#4cb8ff', '#ffffff'], 8, true) }),
    balloonB: lam(0xffffff, { map: stripesTex(['#ff8a3d', '#7b2f87', '#ffd27a'], 6, true) }),
    lolliSide: lam(0xff7eb8), lolliTop: lam(0xffffff, { map: canvasTex(128, 128, function (g) {
      g.translate(64, 64);
      for (let i = 0; i < 6; i++) { g.rotate(PI / 3); g.fillStyle = i % 2 ? '#ff5fa8' : '#fff0f8'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 64, 0, PI / 3); g.closePath(); g.fill(); }
      g.fillStyle = '#ffd1ea'; g.beginPath(); g.arc(0, 0, 10, 0, PI * 2); g.fill();
    }, { repeat: false }) }),
    cane: lam(0xffffff, { map: stripesTex(['#ff3b5c', '#ffffff'], 8, false) }),
    gum: [lam(0xff6fae, { emissive: 0x401028 }), lam(0x7ee8fa, { emissive: 0x0a3040 }), lam(0xffe66d, { emissive: 0x403000 }), lam(0xa685e2, { emissive: 0x201040 })],
    dough: lam(0xf2c48a), frosting: lam(0xff8cc6), sand: lam(0xffd9a0),
    strata: lam(0xffffff, { map: stripesTex(['#e0703a', '#f29a5c', '#c9562c', '#f7b37a', '#d9643a'], 10, false) }),
    asteroid: new THREE.MeshPhongMaterial({ color: 0x7a7399, flatShading: true, shininess: 10 }),
    crystal: [0x29f0ff, 0xff4fd8, 0xb04bff].map(function (c) { return new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.55, roughness: 0.25, flatShading: true }); }),
    ringC: new THREE.MeshBasicMaterial({ color: 0x29f0ff }), ringM: new THREE.MeshBasicMaterial({ color: 0xff4fd8 })
  };
  const GEO = {
    cyl: new THREE.CylinderGeometry(1, 1, 1, 16), cone: new THREE.ConeGeometry(1, 1, 12), sphere: new THREE.SphereGeometry(1, 16, 12),
    half: new THREE.SphereGeometry(1, 18, 10, 0, PI * 2, 0, PI / 2), octa: new THREE.OctahedronGeometry(1, 0),
    dodeca: new THREE.DodecahedronGeometry(1, 0), torus: new THREE.TorusGeometry(1, 0.42, 10, 24),
    cane: new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 9, 0), new THREE.Vector3(0.5, 11.4, 0), new THREE.Vector3(2.2, 12.3, 0), new THREE.Vector3(3.7, 11.4, 0), new THREE.Vector3(4.1, 9.8, 0)]), 40, 0.6, 10, false)
  };
  function mesh(geo, mat, sx, sy, sz, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz);
    m.position.set(x || 0, y || 0, z || 0);
    return m;
  }
  function cloudSprites(group, rnd, n, size, tint) {
    for (let i = 0; i < n; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, color: tint || 0xffffff, transparent: true, depthWrite: false }));
      const s = size * (0.7 + rnd() * 0.6);
      sp.scale.set(s, s * 0.62, 1);
      sp.position.set((rnd() - 0.5) * size * 1.4, (rnd() - 0.5) * size * 0.25, (rnd() - 0.5) * size * 0.8);
      group.add(sp);
    }
  }
  const DECOR = {
    sky: function (rnd) {
      const g = new THREE.Group(), r = rnd();
      if (r < 0.45) {
        const rad = 5 + rnd() * 6;
        g.add(mesh(GEO.cyl, M.grass, rad, 1.4, rad, 0, 0, 0));
        g.add(mesh(GEO.cyl, M.dirt, rad * 0.96, 1.6, rad * 0.96, 0, -1.4, 0));
        const rock = mesh(GEO.cone, M.rock, rad * 0.9, rad * 1.7, rad * 0.9, 0, -2.2 - rad * 0.85, 0); rock.rotation.x = PI; g.add(rock);
        const trees = 1 + Math.floor(rnd() * 3);
        for (let i = 0; i < trees; i++) {
          const a = rnd() * PI * 2, d = rnd() * rad * 0.55, tx = Math.cos(a) * d, tz = Math.sin(a) * d, th = 1.6 + rnd() * 1.6;
          g.add(mesh(GEO.cyl, M.trunk, 0.35, th, 0.35, tx, 0.7 + th / 2, tz));
          if (rnd() < 0.5) g.add(mesh(GEO.cone, i % 2 ? M.leaf : M.leaf2, 1.6, 3.6, 1.6, tx, 0.7 + th + 1.6, tz));
          else g.add(mesh(GEO.sphere, i % 2 ? M.leaf : M.leaf2, 1.7, 1.6, 1.7, tx, 0.7 + th + 1.1, tz));
        }
        for (let i = 0; i < 5; i++) { const a = rnd() * 6.28, d = rad * (0.5 + rnd() * 0.4); g.add(mesh(GEO.sphere, i % 2 ? M.flowerP : M.flowerY, 0.3, 0.3, 0.3, Math.cos(a) * d, 0.85, Math.sin(a) * d)); }
      } else if (r < 0.7) {
        const env = mesh(GEO.sphere, rnd() < 0.5 ? M.balloonA : M.balloonB, 3.2, 3.7, 3.2, 0, 0, 0); g.add(env);
        const c = mesh(GEO.cone, env.material, 2.2, 2.4, 2.2, 0, -3.6, 0); c.rotation.x = PI; g.add(c);
        g.add(mesh(GEO.cyl, M.basket, 0.8, 0.9, 0.8, 0, -5.8, 0));
        g.userData.bob = { amp: 1.5, speed: 0.6 + rnd() * 0.5, base: 0 };
      } else {
        cloudSprites(g, rnd, 3 + Math.floor(rnd() * 3), 16 + rnd() * 14);
      }
      return g;
    },
    candy: function (rnd) {
      const g = new THREE.Group(), r = rnd();
      if (r < 0.35) {
        const h = 9 + rnd() * 8, rad = 3 + rnd() * 2.5;
        g.add(mesh(GEO.cyl, M.white, 0.35, h, 0.35, 0, h / 2, 0));
        const head = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 1, 32), [M.lolliSide, M.lolliTop, M.lolliTop]);
        head.rotation.x = PI / 2; head.position.y = h + rad * 0.8; g.add(head);
        g.add(mesh(GEO.half, M.gum[Math.floor(rnd() * 4)], 4, 2, 4, 0, -0.5, 0));
      } else if (r < 0.55) {
        const c = new THREE.Mesh(GEO.cane, M.cane); c.scale.setScalar(1 + rnd() * 0.6); g.add(c);
        g.add(mesh(GEO.half, M.gum[Math.floor(rnd() * 4)], 3.5, 1.8, 3.5, 0, -0.4, 0));
      } else if (r < 0.75) {
        const n = 3 + Math.floor(rnd() * 3);
        for (let i = 0; i < n; i++) {
          const s = 1.6 + rnd() * 2.6, a = rnd() * 6.28, d = rnd() * 5;
          g.add(mesh(GEO.half, M.gum[i % 4], s, s * 1.1, s, Math.cos(a) * d, 0, Math.sin(a) * d));
        }
        cloudSprites(g, rnd, 2, 14, 0xffd6ee);
      } else if (r < 0.88) {
        const d = mesh(GEO.torus, M.dough, 3, 3, 3, 0, 0, 0);
        const f = mesh(GEO.torus, M.frosting, 3.05, 3.05, 2.2, 0, 0.5, 0);
        d.rotation.x = f.rotation.x = PI / 2;
        g.add(d, f);
        g.rotation.z = rnd() - 0.5;
        g.userData.spin = 0.3 + rnd() * 0.4;
      } else {
        cloudSprites(g, rnd, 3 + Math.floor(rnd() * 3), 16 + rnd() * 12, 0xffd6ee);
      }
      return g;
    },
    space: function (rnd) {
      const g = new THREE.Group(), r = rnd();
      if (r < 0.3) {
        const rad = 5 + rnd() * 8;
        const hue = rnd();
        const tex = canvasTex(64, 64, function (c) {
          for (let i = 0; i < 8; i++) { c.fillStyle = 'hsl(' + Math.round((hue + i * 0.04) * 360) + ',80%,' + (55 + (i % 2) * 12) + '%)'; c.fillRect(0, i * 8, 64, 8); }
        });
        g.add(mesh(GEO.sphere, new THREE.MeshLambertMaterial({ map: tex, emissive: 0x1a0a33 }), rad));
        if (rnd() < 0.6) {
          const ring = new THREE.Mesh(new THREE.RingGeometry(rad * 1.35, rad * 2.0, 48), new THREE.MeshBasicMaterial({ color: 0xffd6a5, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
          ring.rotation.x = PI / 2 - 0.4; g.add(ring);
        }
        g.userData.spin = 0.1;
      } else if (r < 0.65) {
        const n = 3 + Math.floor(rnd() * 3);
        for (let i = 0; i < n; i++) {
          const c = mesh(GEO.octa, M.crystal[i % 3], 0.9 + rnd() * 0.8, 2.5 + rnd() * 3, 0.9 + rnd() * 0.8, (rnd() - 0.5) * 4, 0, (rnd() - 0.5) * 4);
          c.rotation.z = (rnd() - 0.5) * 0.7; g.add(c);
        }
        g.add(mesh(GEO.dodeca, M.asteroid, 3.2, 1.6, 3.2, 0, -1.5, 0));
        g.userData.bob = { amp: 1, speed: 0.5 + rnd() * 0.4, base: 0 };
      } else {
        const n = 1 + Math.floor(rnd() * 3);
        for (let i = 0; i < n; i++) g.add(mesh(GEO.dodeca, M.asteroid, 1.5 + rnd() * 3.5, 1.2 + rnd() * 3, 1.5 + rnd() * 3, (rnd() - 0.5) * 12, (rnd() - 0.5) * 6, (rnd() - 0.5) * 12));
        g.userData.spin = 0.2 + rnd() * 0.3;
      }
      return g;
    },
    sunset: function (rnd) {
      const g = new THREE.Group(), r = rnd();
      if (r < 0.45) {
        const rad = 6 + rnd() * 9, h = 70;
        g.add(mesh(new THREE.CylinderGeometry(rad * 0.82, rad, h, 9), M.strata, 1, 1, 1, 0, -h / 2, 0));
        g.add(mesh(GEO.cyl, M.sand, rad * 0.8, 0.6, rad * 0.8, 0, 0.1, 0));
        if (rnd() < 0.6) palm(g, rnd, 0, 0);
        g.userData.ground = true;
      } else if (r < 0.75) {
        g.add(mesh(GEO.cyl, M.sand, 5, 1.2, 5, 0, 0, 0));
        const rock = mesh(GEO.cone, M.rock, 4.6, 7, 4.6, 0, -4.1, 0); rock.rotation.x = PI; g.add(rock);
        palm(g, rnd, -1.5, 0); palm(g, rnd, 1.8, 1.2);
      } else {
        const env = mesh(GEO.sphere, M.balloonB, 3.2, 3.7, 3.2, 0, 0, 0); g.add(env);
        const c = mesh(GEO.cone, M.balloonB, 2.2, 2.4, 2.2, 0, -3.6, 0); c.rotation.x = PI; g.add(c);
        g.add(mesh(GEO.cyl, M.basket, 0.8, 0.9, 0.8, 0, -5.8, 0));
        g.userData.bob = { amp: 1.5, speed: 0.6 + rnd() * 0.5, base: 0 };
      }
      return g;
    }
  };
  function palm(g, rnd, x, z) {
    let px = x, py = 0.6;
    const lean = (rnd() - 0.5) * 0.5;
    for (let i = 0; i < 5; i++) {
      const seg = mesh(GEO.cyl, M.trunk, 0.32 - i * 0.03, 1.4, 0.32 - i * 0.03, px, py + 0.7, z);
      seg.rotation.z = lean * (i + 1) * 0.3; g.add(seg);
      px -= Math.sin(seg.rotation.z) * 1.3; py += 1.3;
    }
    for (let i = 0; i < 6; i++) {
      const leaf = mesh(GEO.cone, i % 2 ? M.leaf : M.leaf2, 0.7, 4, 0.18, px, py + 0.5, z);
      leaf.rotation.order = 'YXZ';
      leaf.rotation.y = (i / 6) * PI * 2; leaf.rotation.x = 1.9;
      leaf.translateY(1.7);
      g.add(leaf);
    }
  }

  // ------------------------------------------------------------------ the ball (James's arrow-and-stars ball)
  const marbleTex = canvasTex(1024, 512, function (g, w, h) {
    const gr = g.createLinearGradient(0, 0, w, h);
    gr.addColorStop(0, '#0ea5e9'); gr.addColorStop(0.25, '#2563eb'); gr.addColorStop(0.5, '#1d4ed8'); gr.addColorStop(0.75, '#2563eb'); gr.addColorStop(1, '#0ea5e9');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0, 210, w, 92);
    g.save(); g.translate(512, 256); g.fillStyle = '#facc15'; g.strokeStyle = '#ffffff'; g.lineWidth = 10;
    g.beginPath(); g.moveTo(0, -118); g.lineTo(82, -18); g.lineTo(34, -18); g.lineTo(34, 112); g.lineTo(-34, 112); g.lineTo(-34, -18); g.lineTo(-82, -18); g.closePath(); g.fill(); g.stroke(); g.restore();
    [256, 768].forEach(function (x) { star2D(g, x, 256, 76, 34, 5); g.fillStyle = '#fde047'; g.fill(); g.lineWidth = 6; g.strokeStyle = '#fff'; g.stroke(); });
  }, { repeat: false });
  const ballRoot = new THREE.Group();
  scene.add(ballRoot);
  const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 24), new THREE.MeshStandardMaterial({ map: marbleTex, roughness: 0.22, metalness: 0.25 }));
  ballMesh.castShadow = true;
  ballRoot.add(ballMesh);
  const emblem = new THREE.Group();
  ballRoot.add(emblem);
  (function () {
    const s = new THREE.Shape();
    s.moveTo(0, 0.36); s.lineTo(0.24, 0.04); s.lineTo(0.1, 0.04); s.lineTo(0.1, -0.32); s.lineTo(-0.1, -0.32); s.lineTo(-0.1, 0.04); s.lineTo(-0.24, 0.04); s.closePath();
    const arrow = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.5, roughness: 0.2 }));
    arrow.rotation.x = -PI / 2; arrow.position.y = R + 0.01; emblem.add(arrow);
    const ss = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.11 : 0.24, a = (i * PI) / 5 - PI / 2; if (i === 0) ss.moveTo(Math.cos(a) * r, Math.sin(a) * r); else ss.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    ss.closePath();
    const sg = new THREE.ExtrudeGeometry(ss, { depth: 0.05, bevelEnabled: false });
    const sm = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xeab308, emissiveIntensity: 0.55, roughness: 0.2 });
    [-1, 1].forEach(function (side) { const st = new THREE.Mesh(sg, sm); st.rotation.y = side * PI / 2; st.position.set(side * (R + 0.02), 0.08, 0); emblem.add(st); });
  })();
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot, color: 0x9be7ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.set(4, 4, 1);
  ballRoot.add(glow);

  // speed trail behind the ball
  const TRAIL = 28;
  const trailPos = new Float32Array(TRAIL * 2 * 3), trailCol = new Float32Array(TRAIL * 2 * 3);
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
  trailGeo.setAttribute('color', new THREE.BufferAttribute(trailCol, 3));
  (function () { const idx = []; for (let k = 0; k < TRAIL - 1; k++) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } trailGeo.setIndex(idx); })();
  const trail = new THREE.Mesh(trailGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  trail.frustumCulled = false;
  scene.add(trail);
  const trailHist = [];

  // sparkles (pooled)
  const sparkGeo = new THREE.OctahedronGeometry(0.2, 0);
  const sparkMats = {};
  const sparks = [];
  for (let i = 0; i < 120; i++) { const m = new THREE.Mesh(sparkGeo, null); m.visible = false; scene.add(m); sparks.push({ m: m, life: 0, vx: 0, vy: 0, vz: 0 }); }
  let sparkNext = 0;
  function burst(x, y, z, n, color, power) {
    if (!sparkMats[color]) sparkMats[color] = new THREE.MeshBasicMaterial({ color: color });
    for (let i = 0; i < n; i++) {
      const p = sparks[sparkNext]; sparkNext = (sparkNext + 1) % sparks.length;
      const a = Math.random() * PI * 2, sp = (3 + Math.random() * 6) * (power || 1);
      p.m.material = sparkMats[color]; p.m.visible = true; p.m.position.set(x, y, z);
      p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = (2 + Math.random() * 6) * (power || 1); p.life = 0.6 + Math.random() * 0.5;
    }
  }

  // glitter trail: after the ball passes through a gold star it leaves twinkling sparkles behind for a moment
  const STAR_GLITTER = 96;
  const glitter = [];
  const GLITTER_COLORS = [0xffd23f, 0xffe066, 0xfff3a0, 0xffffff, 0xffd23f, 0xffe066, 0xfff3a0, 0x9be7ff, 0xff8cc6];
  for (let i = 0; i < STAR_GLITTER; i++) {
    const mat = new THREE.SpriteMaterial({ map: sparkleTex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const sp = new THREE.Sprite(mat);
    sp.visible = false; sp.scale.set(0.5, 0.5, 1);
    scene.add(sp);
    glitter.push({ sp: sp, mat: mat, life: 0, max: 1, vx: 0, vy: 0, vz: 0, size: 0.5, spin: 0, phase: 0 });
  }
  let glitterNext = 0, glitterTime = 0, glitterAcc = 0;
  function glitterAt(x, y, z) {
    const p = glitter[glitterNext]; glitterNext = (glitterNext + 1) % glitter.length;
    const a = Math.random() * PI * 2, r = 0.15 + Math.random() * 0.75;
    p.sp.position.set(x + Math.cos(a) * r, y + (Math.random() - 0.25) * 1.1, z + Math.sin(a) * r);
    p.vx = Math.cos(a) * (0.3 + Math.random() * 1.4);
    p.vz = Math.sin(a) * (0.3 + Math.random() * 1.4);
    p.vy = 0.5 + Math.random() * 2.2;
    p.max = p.life = 0.4 + Math.random() * 0.45;
    p.size = 0.3 + Math.random() * 0.45;
    p.spin = (Math.random() < 0.5 ? -1 : 1) * (2 + Math.random() * 5);
    p.phase = Math.random() * PI * 2;
    p.mat.color.setHex(GLITTER_COLORS[(Math.random() * GLITTER_COLORS.length) | 0]);
    p.mat.opacity = 1;
    p.mat.rotation = Math.random() * PI;
    p.sp.scale.set(p.size, p.size, 1);
    p.sp.visible = true;
  }
  function startGlitterTrail() {
    glitterTime = Math.max(0, S.starTrailSeconds);
    glitterAcc = Math.max(0, S.starTrailSpacing) * 0.5;   // a sparkle straight away
  }
  function resetGlitterTrail() {
    glitterTime = 0; glitterAcc = 0;
    for (let i = 0; i < glitter.length; i++) { glitter[i].life = 0; glitter[i].sp.visible = false; }
  }

  // confetti for the finish
  const CONF = 160;
  const confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.35, 0.22), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), CONF);
  confetti.frustumCulled = false;
  const confData = [];
  (function () {
    const cols = [0xff5a5f, 0xffd93d, 0x4cd964, 0x3ab0ff, 0xb04bff, 0xff8cc6];
    const c = new THREE.Color();
    for (let i = 0; i < CONF; i++) { confetti.setColorAt(i, c.setHex(cols[i % cols.length])); confData.push({ x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, r: 0, vr: 0 }); }
    confetti.instanceColor.needsUpdate = true;
  })();
  scene.add(confetti);
  let confettiOn = 0;
  function popConfetti(x, y, z) {
    confData.forEach(function (d) {
      d.x = x + (Math.random() - 0.5) * 6; d.y = y + Math.random() * 2; d.z = z + (Math.random() - 0.5) * 6;
      d.vx = (Math.random() - 0.5) * 14; d.vy = 8 + Math.random() * 14; d.vz = (Math.random() - 0.5) * 14; d.r = Math.random() * 6; d.vr = (Math.random() - 0.5) * 12;
    });
    confettiOn = 6;
  }

  // ==================================================================================================
  // LEARNING BALLS: everything below is new in the fork (endless track, answer gates, scores, players)
  // ==================================================================================================
  const COURSES = window.LB_COURSES || [];
  const LANE_COLORS = ['#ff5d8f', '#3ab0ff', '#ffb31a', '#3fcf74'];
  const LATIN = '"Andika", "Fredoka", ui-rounded, sans-serif';
  const ZHF = '"PingFang TC", "Heiti TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
  const ROUND = '"Fredoka", ui-rounded, sans-serif';
  if (document.fonts && document.fonts.load) ['700 100px Andika', '600 100px Fredoka'].forEach(function (f) { document.fonts.load(f).catch(function () {}); });

  // ------------------------------------------------------------------ voice (English and Taiwanese Mandarin)
  let voices = [];
  function loadVoices() { try { voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : []; } catch (e) { voices = []; } }
  loadVoices();
  if (window.speechSynthesis) try { window.speechSynthesis.onvoiceschanged = loadVoices; } catch (e) { /* old browser */ }
  function voiceFor(lang) {
    const L = lang.toLowerCase();
    const same = voices.filter(function (v) { return v.lang && v.lang.toLowerCase().replace('_', '-') === L; });
    const nice = same.find(function (v) { return /samantha|mei-?jia|google us|ava|allison|female/i.test(v.name); });
    if (nice || same[0]) return nice || same[0];
    if (L.indexOf('zh') === 0) return null;   // never read Chinese with a mainland or English voice: use alt instead
    return voices.find(function (v) { return v.lang && v.lang.toLowerCase().indexOf(L.split('-')[0]) === 0; }) || null;
  }
  function mergeParts(parts) {
    const out = [];
    parts.forEach(function (p) {
      const last = out[out.length - 1];
      if (last && (last.lang || 'en-US') === (p.lang || 'en-US') && !p.alt && !last.alt) last.text += ' ' + p.text;
      else out.push({ text: p.text, lang: p.lang, alt: p.alt });
    });
    return out;
  }
  // iPhone/iPad: speech only works after a first speak() inside a tap, so the first tap anywhere speaks a silent
  // space. Speaking straight after cancel() can be dropped (iOS and Chrome), so a busy voice is cancelled first and
  // the new words follow a moment later; resume() unsticks an iOS voice left paused by locking the screen.
  let voicePrimed = false;
  function primeVoice() {
    if (voicePrimed || !window.speechSynthesis) return;
    voicePrimed = true;
    try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; window.speechSynthesis.speak(u); } catch (e) { /* the voice is optional */ }
  }
  ['touchend', 'click', 'keydown'].forEach(function (t) { document.addEventListener(t, primeVoice, { capture: true, passive: true }); });
  // Recorded voice (tools/render-voice.sh): every fixed line is a clip in voice/voice.mp3, recorded once on a Mac
  // (Zoe for English, Meijia for Taiwanese Mandarin), so letters sound the same on every device ("ay", never "eye")
  // and play through the game's own sound, which the iPhone's silent switch does not mute. say() uses the clips
  // when every part of a line has one, and the device's voice for anything else (a name someone typed).
  const VOICE = { man: null, bank: null, buf: {}, srcs: [], token: 0, gain: null, played: [], tts: [] };
  (function loadVoice() {
    try {
      fetch('voice/manifest.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (m) { VOICE.man = m; return fetch('voice/' + m.file); })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
        .then(function (b) { VOICE.bank = b; replayWaiting(); }, function () { VOICE.failed = true; replayWaiting(); });
    } catch (e) { VOICE.failed = true; }
  })();
  // A line asked for while the recordings are still downloading (the first seconds of a first visit) waits for
  // them, up to 6 s, instead of being read by the device's voice; anything older than that is skipped.
  function replayWaiting() {
    const w = VOICE.waiting; VOICE.waiting = null;
    if (w && Date.now() - w.at < 6000) say(w.parts);
  }
  function clipKey(p) { const k = (p.lang || 'en-US') + '|' + p.text; return VOICE.man && VOICE.man.clips[k] ? k : null; }
  function decodeClip(key) {
    if (VOICE.buf[key]) return VOICE.buf[key];
    const at = VOICE.man.clips[key], bytes = VOICE.bank.slice(at[0], at[0] + at[1]);
    VOICE.buf[key] = new Promise(function (ok, no) { const r = box.ctx.decodeAudioData(bytes, ok, no); if (r && r.then) r.then(ok, no); });
    VOICE.buf[key].catch(function () { delete VOICE.buf[key]; });
    return VOICE.buf[key];
  }
  function stopVoice() {
    VOICE.token++;
    VOICE.srcs.forEach(function (x) { try { x.stop(); } catch (e) { /* already ended */ } });
    VOICE.srcs = [];
  }
  function playClips(keys, parts) {
    const tok = ++VOICE.token;
    Promise.all(keys.map(decodeClip)).then(function (bufs) {
      if (tok !== VOICE.token || !box.ctx) return;
      if (!VOICE.gain) { VOICE.gain = box.ctx.createGain(); VOICE.gain.gain.value = 1; VOICE.gain.connect(box.master || box.ctx.destination); }
      let t = box.ctx.currentTime + 0.03, total = 0;
      bufs.forEach(function (b) {
        const src = box.ctx.createBufferSource(); src.buffer = b; src.connect(VOICE.gain); src.start(t);
        VOICE.srcs.push(src); t += b.duration + 0.07; total += b.duration + 0.07;
      });
      VOICE.played.push(keys.join(' + ')); if (VOICE.played.length > 50) VOICE.played.shift();
      box.duck(0.35, Math.min(5, total + 0.3));
    }, function () { if (tok === VOICE.token) speakNow(parts); });
  }
  let sayTimer = null;
  function say(parts) {
    if (!S.voice || !box.sfxOn) return;
    if (typeof parts === 'string') parts = [{ text: parts }];
    stopVoice();
    if (!VOICE.bank && !VOICE.failed) { VOICE.waiting = { parts: parts, at: Date.now() }; return; }
    VOICE.waiting = null;
    if (VOICE.bank && box.ctx) {
      const keys = parts.map(clipKey);
      if (keys.every(Boolean)) {
        clearTimeout(sayTimer);
        try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) { /* the voice is optional */ }
        if (box.ctx.state === 'running') { playClips(keys, parts); return; }
        // sound is still starting (first tap) or was paused (screen locked): give it up to 0.8 s, then the device's voice
        const tok = VOICE.token;
        let r = null; try { r = box.ctx.resume(); } catch (e) { /* older browsers */ }
        Promise.race([r || Promise.resolve(), new Promise(function (ok) { setTimeout(ok, 800); })]).then(function () {
          if (tok !== VOICE.token) return;
          if (box.ctx.state === 'running') playClips(keys, parts); else if (window.speechSynthesis) speakNow(parts);
        }, function () { if (tok === VOICE.token && window.speechSynthesis) speakNow(parts); });
        return;
      }
    }
    if (!window.speechSynthesis) return;
    const ss = window.speechSynthesis;
    clearTimeout(sayTimer);
    let busy = false;
    try { busy = ss.speaking || ss.pending; if (busy) ss.cancel(); if (ss.paused) ss.resume(); } catch (e) { /* the voice is optional */ }
    if (busy) { sayTimer = setTimeout(function () { speakNow(parts); }, 150); return; }
    speakNow(parts);
  }
  function speakNow(parts) {
    VOICE.tts.push(parts.map(function (p) { return p.text; }).join(' ')); if (VOICE.tts.length > 50) VOICE.tts.shift();
    try {
      let chars = 0;
      mergeParts(parts).forEach(function (p) {
        let lang = p.lang || 'en-US', text = p.text, v = voiceFor(lang);
        if (!v && lang !== 'en-US' && p.alt) { lang = 'en-US'; text = p.alt; v = voiceFor(lang); }
        const u = new SpeechSynthesisUtterance(text);
        u.lang = lang; if (v) u.voice = v;
        u.rate = (lang.indexOf('zh') === 0 ? 0.8 : 1) * S.voiceRate; u.pitch = 1.15;
        window.speechSynthesis.speak(u);
        chars += text.length;
      });
      box.duck(0.35, Math.min(4.5, 0.8 + chars * 0.07));
    } catch (e) { /* the voice is optional */ }
  }

  // ------------------------------------------------------------------ drawing the choices (gates, strip, hints)
  function drawCard(g, s, border, bg) {
    rr(g, s * 0.05, s * 0.05, s * 0.9, s * 0.9, s * 0.17);
    g.fillStyle = bg || '#ffffff'; g.fill();
    g.lineWidth = s * 0.07; g.strokeStyle = border; g.stroke();
  }
  function drawShape(g, shape, cx, cy, r, col) {
    g.fillStyle = col; g.strokeStyle = 'rgba(40,20,80,0.3)'; g.lineWidth = r * 0.07;
    if (shape === 'star') { star2D(g, cx, cy + r * 0.08, r * 1.12, r * 0.47, 5); g.fill(); g.stroke(); return; }
    g.beginPath();
    switch (shape) {
      case 'circle': g.arc(cx, cy, r, 0, PI * 2); break;
      case 'square': g.rect(cx - r * 0.85, cy - r * 0.85, r * 1.7, r * 1.7); break;
      case 'rectangle': g.rect(cx - r * 1.2, cy - r * 0.62, r * 2.4, r * 1.24); break;
      case 'triangle': g.moveTo(cx, cy - r * 1.05); g.lineTo(cx + r * 1.1, cy + r * 0.85); g.lineTo(cx - r * 1.1, cy + r * 0.85); g.closePath(); break;
      case 'oval': g.ellipse(cx, cy, r * 1.25, r * 0.72, 0, 0, PI * 2); break;
      case 'diamond': g.moveTo(cx, cy - r * 1.15); g.lineTo(cx + r * 0.8, cy); g.lineTo(cx, cy + r * 1.15); g.lineTo(cx - r * 0.8, cy); g.closePath(); break;
      case 'hexagon': for (let k = 0; k < 6; k++) { const a = k * PI / 3; const x = cx + Math.cos(a) * r * 1.05, y = cy + Math.sin(a) * r * 1.05; if (k) g.lineTo(x, y); else g.moveTo(x, y); } g.closePath(); break;
      case 'heart':
        g.moveTo(cx, cy + r * 0.95);
        g.bezierCurveTo(cx - r * 1.55, cy - r * 0.1, cx - r * 0.75, cy - r * 1.3, cx, cy - r * 0.45);
        g.bezierCurveTo(cx + r * 0.75, cy - r * 1.3, cx + r * 1.55, cy - r * 0.1, cx, cy + r * 0.95); break;
      case 'moon': { const d = r * 0.5, R2 = Math.hypot(d, r), a = Math.atan2(r, -d);
        g.arc(cx, cy, r, -PI / 2, PI / 2, true); g.arc(cx + d, cy, R2, a, 2 * PI - a, false); g.closePath(); break; }
      default: g.arc(cx, cy, r, 0, PI * 2);
    }
    g.fill(); g.stroke();
  }
  function drawBlob(g, cx, cy, r, col) {
    g.fillStyle = col; g.strokeStyle = 'rgba(40,20,80,0.35)'; g.lineWidth = r * 0.06;
    g.beginPath();
    for (let k = 0; k <= 40; k++) {
      const a = (k / 40) * PI * 2, q = r * (1 + 0.12 * Math.sin(a * 5) + 0.05 * Math.cos(a * 3));
      if (k) g.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); else g.moveTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q);
    }
    g.closePath(); g.fill(); g.stroke();
    [[1.2, -0.65, 0.16], [-1.15, 0.7, 0.12], [0.85, 1.1, 0.1]].forEach(function (d) { g.beginPath(); g.arc(cx + d[0] * r, cy + d[1] * r, d[2] * r, 0, PI * 2); g.fill(); g.stroke(); });
  }
  function drawOption(g, o, s, border, mystery) {
    g.clearRect(0, 0, s, s);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (mystery || !o) {
      drawCard(g, s, '#c9bfff', '#f4f0ff');
      g.fillStyle = '#b3a6ff'; g.font = '700 ' + Math.round(s * 0.6) + 'px ' + ROUND; g.fillText('?', s / 2, s * 0.54);
      return;
    }
    drawCard(g, s, border, o.color === '#ffffff' ? '#cfc8e6' : '#ffffff');
    if (o.color) { drawBlob(g, s / 2, s / 2, s * 0.25, o.color); return; }
    if (o.shape) { drawShape(g, o.shape, s / 2, s / 2, s * 0.26, o.shapeColor || '#ff5d8f'); return; }
    const fam = o.font === 'zh' ? ZHF : LATIN;
    let size = s * (o.text.length > 2 ? 0.44 : 0.62);
    g.font = '700 ' + size + 'px ' + fam;
    const tw = g.measureText(o.text).width;
    if (tw > s * 0.78) { size *= (s * 0.78) / tw; g.font = '700 ' + size + 'px ' + fam; }
    g.fillStyle = '#24164f';
    g.fillText(o.text, s / 2, s / 2 + size * 0.05);
  }
  function optCanvas(o, css, border, mystery) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const c = document.createElement('canvas');
    c.width = c.height = Math.round(css * dpr);
    c.style.width = c.style.height = css + 'px';
    drawOption(c.getContext('2d'), o, c.width, border, mystery);
    return c;
  }

  // ------------------------------------------------------------------ ball skins (unlocked with points)
  const SKINS = [
    { id: 'classic', name: "James's Ball", need: 0, css: 'radial-gradient(circle at 35% 30%, #a6e1ff 0 10%, transparent 11%), linear-gradient(135deg,#0ea5e9,#1d4ed8)' },
    { id: 'rainbow', name: 'Rainbow', need: 2000, css: 'linear-gradient(180deg,#ff5a5a,#ffa23d,#ffe45c,#5fe08a,#4cb8ff,#8a6bff)' },
    { id: 'candy', name: 'Candy', need: 6000, css: 'repeating-linear-gradient(45deg,#ff6fae 0 9px,#fff0f7 9px 18px)' },
    { id: 'fire', name: 'Fire', need: 15000, css: 'radial-gradient(circle at 50% 80%, #ffe14d, #ff7a1a 50%, #e0201b)' },
    { id: 'galaxy', name: 'Galaxy', need: 30000, css: 'radial-gradient(circle at 70% 30%, #fff 0 3%, transparent 4%), radial-gradient(circle at 30% 30%, #8a6bff, #1a0b3d 65%)' },
    { id: 'gold', name: 'Gold', need: 60000, css: 'radial-gradient(circle at 35% 30%, #fff6b0, #ffcc33 45%, #b8860b)' }
  ];
  const skinTexCache = { classic: marbleTex };
  function drawEmblem(g) {
    g.save(); g.translate(512, 256); g.fillStyle = '#facc15'; g.strokeStyle = '#ffffff'; g.lineWidth = 10;
    g.beginPath(); g.moveTo(0, -118); g.lineTo(82, -18); g.lineTo(34, -18); g.lineTo(34, 112); g.lineTo(-34, 112); g.lineTo(-34, -18); g.lineTo(-82, -18); g.closePath(); g.fill(); g.stroke(); g.restore();
    [256, 768].forEach(function (x) { star2D(g, x, 256, 76, 34, 5); g.fillStyle = '#fde047'; g.fill(); g.lineWidth = 6; g.strokeStyle = '#fff'; g.stroke(); });
  }
  function ballTex(id) {
    if (!skinTexCache[id]) {
      skinTexCache[id] = canvasTex(1024, 512, function (g, w, h) {
        if (id === 'rainbow') {
          ['#ff5a5a', '#ffa23d', '#ffe45c', '#5fe08a', '#4cb8ff', '#8a6bff'].forEach(function (c, i, a) { g.fillStyle = c; g.fillRect(0, (i * h) / a.length, w, h / a.length + 1); });
        } else if (id === 'candy') {
          g.fillStyle = '#fff0f7'; g.fillRect(0, 0, w, h); g.fillStyle = '#ff6fae';
          for (let x = -h; x < w; x += 96) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 48, 0); g.lineTo(x + 48 + h, h); g.lineTo(x + h, h); g.closePath(); g.fill(); }
        } else if (id === 'fire') {
          const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#ffe14d'); gr.addColorStop(0.5, '#ff7a1a'); gr.addColorStop(1, '#d81b1b');
          g.fillStyle = gr; g.fillRect(0, 0, w, h);
          g.fillStyle = 'rgba(255,240,140,0.6)';
          for (let x = 0; x < w; x += 64) { g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + 10, h * 0.5, x + 32, h * 0.25); g.quadraticCurveTo(x + 40, h * 0.6, x + 64, h); g.fill(); }
        } else if (id === 'galaxy') {
          g.fillStyle = '#160a36'; g.fillRect(0, 0, w, h);
          for (let i = 0; i < 10; i++) { const x = Math.random() * w, y = Math.random() * h, r = 60 + Math.random() * 120; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, i % 2 ? 'rgba(255,80,220,0.5)' : 'rgba(80,160,255,0.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
          g.fillStyle = '#ffffff'; for (let i = 0; i < 260; i++) g.fillRect(Math.random() * w, Math.random() * h, 2.5, 2.5);
        } else if (id === 'gold') {
          const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#fff3a6'); gr.addColorStop(0.4, '#ffcc33'); gr.addColorStop(0.7, '#d99a00'); gr.addColorStop(1, '#fff3a6');
          g.fillStyle = gr; g.fillRect(0, 0, w, h);
        }
        drawEmblem(g);
      }, { repeat: false });
    }
    return skinTexCache[id];
  }
  function applySkin(id) {
    const m = ballMesh.material;
    m.map = ballTex(SKINS.some(function (s) { return s.id === id; }) ? id : 'classic');
    m.metalness = id === 'gold' ? 0.7 : 0.25; m.roughness = id === 'gold' ? 0.18 : 0.22;
    m.needsUpdate = true;
  }

  // ------------------------------------------------------------------ saved on this device: players, records, medals
  const STORE_KEY = 'learningballs.v1';
  const store = (function () { try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch (e) { return {}; } })();
  store.players = store.players || []; store.boards = store.boards || {}; store.medals = store.medals || {};
  function saveStore() { try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) { /* private mode */ } }
  function player() { return store.players.find(function (p) { return p.id === store.current; }) || null; }
  const AVATARS = ['🦖', '🐱', '🐶', '🦄', '🐼', '🦊', '🐸', '🐵', '🐯', '🐰', '🐧', '🐙', '🚀', '⭐', '🌈', '🍕'];
  const AVATAR_NAME = { '🦖': 'Dino', '🐱': 'Kitty', '🐶': 'Puppy', '🦄': 'Unicorn', '🐼': 'Panda', '🦊': 'Fox', '🐸': 'Frog', '🐵': 'Monkey',
    '🐯': 'Tiger', '🐰': 'Bunny', '🐧': 'Penguin', '🐙': 'Octopus', '🚀': 'Rocket', '⭐': 'Star', '🌈': 'Rainbow', '🍕': 'Pizza' };
  function cleanName(t) { return String(t || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 14); }
  function addPlayer(name, avatar) {
    const pid = 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
    emit({ op: 'player', pid: pid, name: cleanName(name) || AVATAR_NAME[avatar] || 'Racer', avatar: avatar });
    store.current = pid; saveStore();
    return player();
  }

  // ------------------------------------------------------------------ the family scoreboard, shared through the lab
  // Every device keeps a copy (above) and works offline. What happens here is sent to the lab server as small
  // operations (scores.py: player, points, skin, entry, reassign, medal); the server applies them and sends back
  // the whole board, which this device then shows (plus anything it has not managed to send yet).
  const SCORES_API = null;   // App Shelf copy: no lab server, so scores stay on this device and nothing is sent anywhere
  const PEND_KEY = 'learningballs.pending';
  let pending = (function () { try { const a = JSON.parse(localStorage.getItem(PEND_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } })();
  const sync = { busy: false, state: 'local', timer: null };   // state: local (never reached the server) | shared | offline
  function savePending() { try { localStorage.setItem(PEND_KEY, JSON.stringify(pending)); } catch (e) { /* private mode */ } }
  function byTime(a, b) { return a.time - b.time || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); }
  function applyOp(doc, op) {            // the same rules as server/scores.py apply_op
    const players = doc.players = doc.players || [], boards = doc.boards = doc.boards || {}, medals = doc.medals = doc.medals || {};
    const find = function (pid) { return players.find(function (x) { return x.id === pid; }); };
    const pl = find(op.pid);
    if (op.op === 'player') {
      if (pl) { pl.name = op.name; pl.avatar = op.avatar; }
      else if (players.length < 60) players.push({ id: op.pid, name: op.name, avatar: op.avatar, points: 0, skin: 'classic' });
    } else if (op.op === 'points') { if (pl) pl.points = Math.max(0, (pl.points || 0) + op.delta); }
    else if (op.op === 'skin') { if (pl) pl.skin = op.skin; }
    else if (op.op === 'entry') {
      const b = boards[op.course] = boards[op.course] || [];
      if (!b.some(function (e) { return e.id === op.entry.id; })) { b.push(Object.assign({}, op.entry)); b.sort(byTime); if (b.length > 50) b.length = 50; }
    } else if (op.op === 'reassign') {
      const e = (boards[op.course] || []).find(function (x) { return x.id === op.eid; });
      if (pl && e) { e.pid = pl.id; e.name = pl.name; e.avatar = pl.avatar; }
    } else if (op.op === 'medal') {
      if (pl) { const m = medals[op.course] = medals[op.course] || {}; m[op.pid] = Math.max(m[op.pid] || 0, op.medal); }
    }
  }
  function emit(op) {
    op.id = 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
    applyOp(store, op);
    if (SCORES_API) { pending.push(op); savePending(); }
    saveStore();
    flushSoon(0);
  }
  function adopt(doc) {                  // the family board, plus what this device has not sent yet
    store.players = Array.isArray(doc.players) ? doc.players : [];
    store.boards = doc.boards && typeof doc.boards === 'object' ? doc.boards : {};
    store.medals = doc.medals && typeof doc.medals === 'object' ? doc.medals : {};
    pending.forEach(function (op) { applyOp(store, op); });
    saveStore();
    refreshScoreViews();
  }
  function flushSoon(ms) { if (!SCORES_API) return; clearTimeout(sync.timer); sync.timer = setTimeout(flush, ms); }
  function flush() {
    if (sync.busy) return;
    if (!pending.length) { pull(); return; }
    sync.busy = true;
    const batch = pending.slice(0, 100), ids = batch.map(function (o) { return o.id; });
    fetch(SCORES_API, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ops: batch }) })
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, j: j }; }, function () { return { status: r.status, j: null }; }); })
      .then(function (res) {
        sync.busy = false;
        const sent = function () { pending = pending.filter(function (o) { return ids.indexOf(o.id) < 0; }); savePending(); };
        if (res.status === 200 && res.j) { sent(); sync.state = 'shared'; adopt(res.j); if (pending.length) flushSoon(50); return; }
        if (res.status === 400 || res.status === 413 || res.status === 415) { sent(); flushSoon(50); return; }   // never let bad data block the rest
        sync.state = 'offline'; refreshScoreViews(); flushSoon(res.status === 404 ? 120000 : 20000);
      }, function () { sync.busy = false; sync.state = 'offline'; refreshScoreViews(); flushSoon(20000); });
  }
  function pull() {
    if (sync.busy) return;
    sync.busy = true;
    fetch(SCORES_API, { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then(function (doc) { sync.busy = false; sync.state = 'shared'; adopt(doc); if (pending.length) flushSoon(0); },
        function () { sync.busy = false; sync.state = 'offline'; refreshScoreViews(); });
  }
  // Players and times saved by version 1.0 (this device only) join the family board once.
  (function shareOldScores() {
    if (store.sharedV || !SCORES_API) return;
    store.players.forEach(function (pl) {
      pending.push({ id: 'm' + pl.id, op: 'player', pid: pl.id, name: cleanName(pl.name) || 'Racer', avatar: pl.avatar || '⭐' });
      if (pl.points) pending.push({ id: 'mp' + pl.id, op: 'points', pid: pl.id, delta: Math.round(pl.points) });
      if (pl.skin && pl.skin !== 'classic') pending.push({ id: 'ms' + pl.id, op: 'skin', pid: pl.id, skin: pl.skin });
    });
    Object.keys(store.boards).forEach(function (c) {
      store.boards[c].forEach(function (e) {
        e.id = String(e.id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || ('e' + Math.random().toString(36).slice(2));
        pending.push({ id: 'me' + e.id, op: 'entry', course: c, entry: { id: e.id, pid: e.pid || null, name: cleanName(e.name) || 'Racer', avatar: e.avatar || '⭐',
          time: Math.max(0.1, e.time), score: Math.round(e.score) || 0, miss: Math.round(e.miss) || 0, medal: e.medal || 1, date: e.date || '' } });
      });
    });
    Object.keys(store.medals).forEach(function (c) {
      Object.keys(store.medals[c]).forEach(function (pid) { pending.push({ id: 'mm' + c + pid, op: 'medal', course: c, pid: pid, medal: store.medals[c][pid] }); });
    });
    store.sharedV = 1; saveStore(); savePending();
  })();

  // ------------------------------------------------------------------ the endless track
  const CAP = 40000;
  let T = null, gen = null, course = null, courseIdx = 0;
  const levelGroup = new THREE.Group();
  scene.add(levelGroup);
  let chunks = [], misc = null, TGT = null;
  let animated = [], neonRings = [], portalsVis = [], padsVis = [], signsVis = [], cpVis = [];
  const COIN_CAP = 6000;
  const starShape = (function () {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.26 : 0.6, a = (i * PI) / 5 + PI / 2; if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    s.closePath(); return s;
  })();
  const starGeoC = new THREE.ExtrudeGeometry(starShape, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 1 });
  starGeoC.center();
  const coinMat = new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xffa800, emissiveIntensity: 0.55, metalness: 0.35, roughness: 0.3 });
  const coinMesh = new THREE.InstancedMesh(starGeoC, coinMat, COIN_CAP);
  coinMesh.frustumCulled = false; coinMesh.count = 0;
  scene.add(coinMesh);

  function newChunk(s0) {
    const c = { group: new THREE.Group(), disp: [], s0: s0, s1: s0, posts: new Map(), dead: false };
    levelGroup.add(c.group); chunks.push(c);
    return c;
  }
  function disposeChunk(c) { c.dead = true; levelGroup.remove(c.group); c.disp.forEach(function (d) { d.dispose(); }); }

  function resetTrack(theme, seed) {
    chunks.forEach(disposeChunk); chunks = [];
    animated = []; neonRings = []; portalsVis = []; padsVis = []; signsVis = []; cpVis = [];
    T = {
      n: 0, X: new Float32Array(CAP), Y: new Float32Array(CAP), Z: new Float32Array(CAP), YAW: new Float32Array(CAP), W: new Float32Array(CAP),
      FL: new Uint8Array(CAP), RA: new Uint8Array(CAP), TU: new Uint8Array(CAP), ZO: new Uint8Array(CAP),
      pads: [], boosts: [], gaps: [], cps: [{ s: 1, on: true }], portals: [], coins: [], signs: [], gates: [],
      zones: [{ theme: theme, s0: 0 }], goalS: Infinity, baseY: 40
    };
    gen = { x: 0, y: 40, z: 0, yaw: 0, w: 9, targetW: 9, rails: true, zone: 0, rnd: mulberry32(seed), gates: 0, nextCoin: 20 };
    misc = newChunk(0); misc.keep = true;
    coinMesh.count = 0;
    sea.position.y = T.baseY - 64; seaBase.position.y = T.baseY - 68;
    push(true, false);
  }
  function push(floor, tube) {
    if (T.n >= CAP) return;
    const i = T.n++;
    T.X[i] = gen.x; T.Y[i] = gen.y; T.Z[i] = gen.z; T.YAW[i] = gen.yaw; T.W[i] = gen.w;
    T.FL[i] = floor ? 1 : 0; T.RA[i] = floor && (gen.rails || tube) ? 1 : 0; T.TU[i] = tube ? 1 : 0; T.ZO[i] = gen.zone;
  }
  const curS = function () { return T.n - 1; };
  function adv(n, o) {
    o = o || {};
    n = Math.max(1, Math.round(n));
    const y0 = gen.y, w0 = gen.w, turn = ((o.turn || 0) * PI) / 180, climb = o.climb || 0;
    let prevT = 0;
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      gen.yaw += turn * (smooth(t) - smooth(prevT)); prevT = t;
      gen.x += -Math.sin(gen.yaw); gen.z += -Math.cos(gen.yaw);
      const e = o.linear ? t : smooth(t);
      gen.y = y0 + climb * e + (o.hills ? (o.hills.h * (1 - Math.cos(2 * PI * o.hills.n * t))) / 2 : 0);
      gen.w = o.wLerp ? w0 + (gen.targetW - w0) * smooth(t) : gen.w + (gen.targetW - gen.w) * 0.12;
      push(o.floor !== false, !!o.tube);
    }
  }
  function gap(len) {
    const s0 = curS();
    T.gaps.push({ s0: s0, s1: s0 + len + 1, pad: false, fails: 0, bridged: false });
    T.signs.push(s0 - 13);
    adv(len, { floor: false, linear: true });
    [[0.25, 1.9], [0.5, 2.9], [0.75, 1.9]].forEach(function (p) { T.coins.push({ s: s0 + (len + 1) * p[0], u: 0, h: p[1] }); });
  }
  function padGap(len, dy, land) {
    const s0 = curS();
    T.gaps.push({ s0: s0, s1: s0 + len + 1, pad: true, fails: 0, bridged: false });
    T.pads.push({ s: s0 - 2.5, gapEnd: s0 + len + 1, land: land });
    adv(len, { floor: false, climb: dy, linear: true });
    [2.6, 5.2, 7.8].forEach(function (hh) { T.coins.push({ s: s0 + (len + 1) * 0.5, u: 0, h: hh }); });
  }
  function piece(p) {
    switch (p[0]) {
      case 'S': adv(p[1]); break;
      case 'L': adv(p[1], { turn: p[2] }); break;
      case 'R': adv(p[1], { turn: -p[2] }); break;
      case 'U': adv(p[1], { climb: p[2] }); break;
      case 'D': adv(p[1], { climb: -p[2] }); break;
      case 'HILLS': adv(p[1], { hills: { h: p[2], n: p[3] } }); break;
      case 'GAP': gap(p[1]); break;
      case 'PAD': padGap(p[1], p[2], 6); break;
      case 'BOOST': T.boosts.push({ s: curS() + 2 }); break;
      case 'TUBE': adv(p[1], { turn: p[2] || 0, tube: true }); break;
      case 'GATE': gatePiece(); break;
      default: break;
    }
  }
  // an answer gate: the track widens into lanes, a sign over each lane, then narrows again
  function gatePiece() {
    gen.rails = true; gen.targetW = S.gateWidth;
    adv(12, { wLerp: true });
    const laneStart = curS();
    adv(26);
    gen.gates++;
    const g = { s: curS(), laneStart: laneStart, idx: gen.gates - 1, lanes: gen.gates <= S.easyGates ? 2 : S.lanes, armed: false, done: false, vis: null };
    T.gates.push(g);
    adv(20);
    T.cps.push({ s: g.s + 10, on: false });
    gen.targetW = 9; adv(14, { wLerp: true });
    if (gen.gates % S.gatesPerWorld === 0 && course) {     // a portal into the next world every few gates
      const th = course.themes[Math.floor(gen.gates / S.gatesPerWorld) % course.themes.length];
      adv(6);
      T.portals.push({ s: curS(), theme: th });
      gen.zone++; T.zones.push({ theme: th, s0: curS() });
      adv(24);
    }
  }
  // fun bits between gates: bends, hills, tubes, speed strips, now and then a little hop
  function turnDir(deg) {
    const yd = (gen.yaw * 180) / PI;
    if (yd + deg > 75) return -1;
    if (yd - deg < -75) return 1;
    return gen.rnd() < 0.5 ? 1 : -1;
  }
  function filler() {
    const r = gen.rnd, parts = [];
    const total = S.fillerMin + r() * (S.fillerMax - S.fillerMin);
    let len = 0;
    while (len < total) {
      const k = r();
      let p;
      if (k < 0.28) { const deg = 25 + r() * 45; p = [turnDir(deg) > 0 ? 'L' : 'R', 30 + r() * 20, deg]; }
      else if (k < 0.42) p = ['HILLS', 40 + r() * 20, 1.2 + r() * 0.8, 2];
      else if (k < 0.54) {
        const dy = gen.y - T.baseY;
        p = dy > 5 ? ['D', 30, 4 + r() * 4] : dy < -5 ? ['U', 30, 3 + r() * 3] : r() < 0.5 ? ['D', 30, 4] : ['U', 30, 3];
      }
      else if (k < 0.64) { parts.push(['BOOST']); p = ['S', 25]; }
      else if (k < 0.72) { const deg = 30 + r() * 30; p = ['TUBE', 40, turnDir(deg) * deg]; }
      else if (k < 0.72 + S.gapChance) { parts.push(['S', 12], ['GAP', 5]); len += 17; p = ['S', 20]; }
      else if (k < 0.72 + S.gapChance + S.padChance) { parts.push(['S', 12], ['PAD', 12, 1.5]); len += 24; p = ['S', 30]; }
      else p = ['S', 15 + r() * 15];
      parts.push(p); len += p[1] || 0;
    }
    return parts;
  }

  // sampling the track at any distance s
  function trackAt(s, out) {
    const n = T.n;
    if (s < 0) s = 0; else if (s > n - 1.001) s = n - 1.001;
    const i = s | 0, f = s - i, j = i + 1;
    out.x = T.X[i] + (T.X[j] - T.X[i]) * f;
    out.y = T.Y[i] + (T.Y[j] - T.Y[i]) * f;
    out.z = T.Z[i] + (T.Z[j] - T.Z[i]) * f;
    out.yaw = T.YAW[i] + (T.YAW[j] - T.YAW[i]) * f;
    out.w = T.W[i] + (T.W[j] - T.W[i]) * f;
    out.rx = Math.cos(out.yaw); out.rz = -Math.sin(out.yaw);
    out.slope = T.Y[j] - T.Y[i];
    return out;
  }
  const floorAt = function (s) { if (s < 0 || s > T.n - 1) return false; return T.FL[Math.floor(s)] === 1 && T.FL[Math.ceil(s)] === 1; };
  const railsAt = function (s) { if (s < 0 || s > T.n - 1) return false; return T.RA[Math.floor(s)] === 1 && T.RA[Math.ceil(s)] === 1; };
  const surfY = function (s) { s = clamp(s, 0, T.n - 1.001); const i = s | 0; return T.Y[i] + (T.Y[i + 1] - T.Y[i]) * (s - i); };
  const TA = {}, TB = {}, CA = {}, LA = {};

  // ------------------------------------------------------------------ track meshes (built one chunk at a time)
  function themeOfSample(i) { return THEMES[T.zones[T.ZO[i]].theme]; }
  function trackMats(th) {
    if (!th._mats) {
      const tex = TRACK_TEX[th.tex];
      const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, metalness: 0.05 });
      if (th.tex === 'neon') { top.emissive = new THREE.Color(0xffffff); top.emissiveMap = tex; top.emissiveIntensity = 0.55; }
      th._mats = {
        top: top,
        side: new THREE.MeshLambertMaterial({ color: th.side, side: THREE.DoubleSide }),
        rail: new THREE.MeshStandardMaterial({ color: th.rail, emissive: th.rail, emissiveIntensity: th.tex === 'neon' ? 0.9 : 0.25, roughness: 0.35 }),
        glass: new THREE.MeshLambertMaterial({ color: th.glass, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false }),
        post: new THREE.MeshLambertMaterial({ color: th.post }),
        tube: new THREE.MeshLambertMaterial({ color: th.tube, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, emissive: th.tube, emissiveIntensity: 0.25 }),
        ring: new THREE.MeshStandardMaterial({ color: th.tube, emissive: th.tube, emissiveIntensity: 0.6 })
      };
    }
    return th._mats;
  }
  function keep(d) { TGT.disp.push(d); return d; }
  function edgePoint(i, u, h, out) {
    out[0] = T.X[i] + Math.cos(T.YAW[i]) * u; out[1] = T.Y[i] + h; out[2] = T.Z[i] - Math.sin(T.YAW[i]) * u;
    return out;
  }
  const P = [0, 0, 0];
  function addRibbon(a, b, mats, uvScale) {
    const n = b - a + 1, TH = 1.1;
    const top = new Float32Array(n * 6), uv = new Float32Array(n * 4), sk = new Float32Array(n * 12);
    const ti = [], si = [];
    for (let k = 0; k < n; k++) {
      const i = a + k, hw = T.W[i] / 2;
      edgePoint(i, -hw, 0, P); top.set(P, k * 6); sk.set(P, k * 12); sk.set([P[0], P[1] - TH, P[2]], k * 12 + 3);
      edgePoint(i, hw, 0, P); top.set(P, k * 6 + 3); sk.set(P, k * 12 + 6); sk.set([P[0], P[1] - TH, P[2]], k * 12 + 9);
      uv.set([0, i / (uvScale || 8), 1, i / (uvScale || 8)], k * 4);
      if (k > 0) {
        const t0 = (k - 1) * 2; ti.push(t0, t0 + 1, t0 + 2, t0 + 1, t0 + 3, t0 + 2);
        const q = (k - 1) * 4, r = k * 4;
        si.push(q, r, q + 1, q + 1, r, r + 1, q + 2, q + 3, r + 2, q + 3, r + 3, r + 2, q + 1, r + 1, q + 3, q + 3, r + 1, r + 3);
      }
    }
    const l = (n - 1) * 4;
    si.push(0, 2, 1, 1, 2, 3, l, l + 1, l + 2, l + 1, l + 3, l + 2);
    const tg = keep(new THREE.BufferGeometry());
    tg.setAttribute('position', new THREE.BufferAttribute(top, 3)); tg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    tg.setIndex(ti); tg.computeVertexNormals();
    const topMesh = new THREE.Mesh(tg, mats.top); topMesh.receiveShadow = true; TGT.group.add(topMesh);
    let sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sk, 3)); sg.setIndex(si);
    sg = sg.toNonIndexed(); sg.computeVertexNormals(); keep(sg);
    TGT.group.add(new THREE.Mesh(sg, mats.side));
  }
  const M4 = new THREE.Matrix4(), V3 = new THREE.Vector3(), QT = new THREE.Quaternion(), SC = new THREE.Vector3(), EU = new THREE.Euler();
  function addRails(a, b, mats) {
    [-1, 1].forEach(function (side) {
      const n = b - a + 1;
      const wall = new Float32Array(n * 6), wi = [], pts = [];
      for (let k = 0; k < n; k++) {
        const i = a + k, u = side * (T.W[i] / 2 - 0.2);
        edgePoint(i, u, 0, P); wall.set(P, k * 6);
        edgePoint(i, u, 0.95, P); wall.set(P, k * 6 + 3);
        if (k % 2 === 0 || k === n - 1) pts.push(new THREE.Vector3(P[0], P[1] + 0.06, P[2]));
        if (k > 0) { const q = (k - 1) * 2; wi.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
        if (i % 3 === 0 && mats.post) {
          edgePoint(i, u, 0.47, P);
          if (!TGT.posts.has(mats.post)) TGT.posts.set(mats.post, []);
          TGT.posts.get(mats.post).push(new THREE.Matrix4().makeTranslation(P[0], P[1], P[2]));
        }
      }
      const wg = keep(new THREE.BufferGeometry());
      wg.setAttribute('position', new THREE.BufferAttribute(wall, 3)); wg.setIndex(wi); wg.computeVertexNormals();
      const wm = new THREE.Mesh(wg, mats.glass); wm.renderOrder = 1; TGT.group.add(wm);
      if (pts.length >= 2) TGT.group.add(new THREE.Mesh(keep(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.max(2, pts.length * 2), 0.14, 6, false)), mats.rail));
    });
  }
  const halfRingGeo = new THREE.TorusGeometry(1, 0.035, 6, 24, PI);
  function addTube(a, b, mats) {
    const n = b - a + 1, SEG = 10;
    const pos = new Float32Array(n * (SEG + 1) * 3), idx = [];
    for (let k = 0; k < n; k++) {
      const i = a + k, r = T.W[i] / 2 + 0.25;
      for (let j = 0; j <= SEG; j++) { const th = (j / SEG) * PI; edgePoint(i, Math.cos(th) * r, Math.sin(th) * r * 0.95, P); pos.set(P, (k * (SEG + 1) + j) * 3); }
      if (k > 0) for (let j = 0; j < SEG; j++) { const p0 = (k - 1) * (SEG + 1) + j, p1 = k * (SEG + 1) + j; idx.push(p0, p1, p0 + 1, p0 + 1, p1, p1 + 1); }
    }
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mats.tube); m.renderOrder = 2; TGT.group.add(m);
    for (let i = a + 2; i < b; i += 6) {
      const r = T.W[i] / 2 + 0.3, ring = new THREE.Mesh(halfRingGeo, mats.ring);
      ring.position.set(T.X[i], T.Y[i], T.Z[i]); ring.rotation.y = T.YAW[i]; ring.scale.set(r, r * 0.95, 1);
      TGT.group.add(ring);
    }
  }
  function runs(a, b, test, fn) {
    let st = -1;
    for (let i = a; i <= b + 1; i++) {
      const ok = i <= b && test(i);
      if (ok && st < 0) { st = i; continue; }
      if (st >= 0 && ok && T.ZO[i] !== T.ZO[st]) { if (i > st) fn(st, i); st = i; continue; }
      if (st >= 0 && !ok) { if (i - 1 > st) fn(st, i - 1); st = -1; }
    }
  }

  // ------------------------------------------------------------------ things on the track
  const padGeo = new THREE.BoxGeometry(1, 0.14, 3);
  const padMat = new THREE.MeshStandardMaterial({ map: padTex, emissive: 0xff3d7f, emissiveIntensity: 0.45, roughness: 0.4 });
  const boostMat = new THREE.MeshBasicMaterial({ map: chevronTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffe066 });
  chevronTex.repeat.set(1, 2);
  const boostGeo = new THREE.PlaneGeometry(1, 4);
  const portalRingGeo = new THREE.TorusGeometry(1, 0.06, 10, 48);
  const portalDiscGeo = new THREE.CircleGeometry(1, 40);
  const signMat = new THREE.SpriteMaterial({ map: signTex, transparent: true });
  const whiteMat = lam(0xffffff);
  const boardGeo = new THREE.PlaneGeometry(1, 1);
  const mysteryTex = canvasTex(256, 256, function (g) { drawOption(g, null, 256, null, true); }, { repeat: false });
  const emojiCache = {};
  function emojiTex(e) {
    if (!emojiCache[e]) {
      emojiCache[e] = canvasTex(128, 128, function (g) {
        g.font = '96px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e, 64, 70);
      }, { repeat: false });
    }
    return emojiCache[e];
  }
  function addPad(p) {
    trackAt(p.s, TA);
    const m = new THREE.Mesh(padGeo, padMat);
    m.position.set(TA.x, TA.y + 0.07, TA.z); m.rotation.y = TA.yaw; m.scale.x = TA.w * 0.86;
    TGT.group.add(m); padsVis.push({ m: m, t: 0, c: TGT });
    p.vis = padsVis[padsVis.length - 1];
  }
  function addBoost(bo) {
    trackAt(bo.s, TA);
    const m = new THREE.Mesh(boostGeo, boostMat);
    m.position.set(TA.x, TA.y + 0.04, TA.z); m.rotation.order = 'YXZ'; m.rotation.y = TA.yaw; m.rotation.x = -PI / 2;
    m.scale.x = TA.w * 0.92; TGT.group.add(m);
  }
  function addPortal(p) {
    trackAt(p.s, TA);
    const th = THEMES[p.theme], g = new THREE.Group();
    g.position.set(TA.x, TA.y + 3.4, TA.z); g.rotation.y = TA.yaw;
    const r = TA.w / 2 + 1.3;
    const rm = keep(new THREE.MeshBasicMaterial({ color: th.rail })), rm2 = keep(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const ring = new THREE.Mesh(portalRingGeo, rm); ring.scale.set(r, r, r * 6); g.add(ring);
    const ring2 = new THREE.Mesh(portalRingGeo, rm2); ring2.scale.set(r * 0.9, r * 0.9, r * 3); g.add(ring2);
    const disc = new THREE.Mesh(portalDiscGeo, keep(new THREE.MeshBasicMaterial({ map: spiralTex, color: th.tube, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })));
    disc.scale.set(r * 0.92, r * 0.92, 1); g.add(disc);
    const label = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: emojiTex(th.emoji), transparent: true })));
    label.scale.set(3, 3, 1); label.position.y = r + 1.6; g.add(label);
    TGT.group.add(g); portalsVis.push({ disc: disc, ring: ring, c: TGT });
  }
  function addSign(s) {
    trackAt(s, TA);
    [-1, 1].forEach(function (side) {
      const u = side * (TA.w / 2 + 1.4), px = TA.x + TA.rx * u, pz = TA.z + TA.rz * u;
      TGT.group.add(mesh(GEO.cyl, whiteMat, 0.12, 3.2, 0.12, px, TA.y + 1.2, pz));
      const sp = new THREE.Sprite(signMat); sp.scale.set(2.4, 2.4, 1); sp.position.set(px, TA.y + 3.6, pz);
      TGT.group.add(sp); signsVis.push({ sp: sp, base: TA.y + 3.6, c: TGT });
    });
  }
  function addCheckpoint(cp) {
    trackAt(cp.s, TA);
    const g = new THREE.Group();
    g.position.set(TA.x, TA.y, TA.z); g.rotation.y = TA.yaw;
    const hw = TA.w / 2 + 0.35;
    [-1, 1].forEach(function (s) { g.add(mesh(GEO.cyl, whiteMat, 0.16, 2.6, 0.16, s * hw, 1.3, 0)); g.add(mesh(GEO.sphere, M.flowerY, 0.34, 0.34, 0.34, s * hw, 2.7, 0)); });
    TGT.group.add(g);
  }
  // the gate: posts between the lanes, a sign over each lane, coloured lane stripes leading in
  function buildGateVis(g) {
    trackAt(g.s, TA);
    const grp = new THREE.Group(), posts = new THREE.Group();
    grp.position.set(TA.x, TA.y, TA.z); grp.rotation.y = TA.yaw;
    const hw = TA.w / 2, lw = TA.w / g.lanes, bs = Math.min(3.6, lw * 0.82);
    for (let i = 0; i <= g.lanes; i++) {
      const u = -hw + i * lw;
      posts.add(mesh(GEO.cyl, whiteMat, 0.14, 5.6, 0.14, u, 2.8, 0));
      posts.add(mesh(GEO.sphere, M.gum[i % 4], 0.38, 0.38, 0.38, u, 5.7, 0));
    }
    grp.add(posts);
    const boards = [], strips = [];
    const len = g.s - g.laneStart;
    for (let i = 0; i < g.lanes; i++) {
      const u = -hw + (i + 0.5) * lw;
      const bm = keep(new THREE.MeshBasicMaterial({ map: mysteryTex, transparent: true, side: THREE.DoubleSide }));
      const b = new THREE.Mesh(boardGeo, bm);
      b.scale.set(bs, bs, 1); b.position.set(u, 2.05 + bs / 2, 0);
      b.userData = { u: u, y: 2.05 + bs / 2, bs: bs };
      grp.add(b); boards.push(b);
      const sm = keep(new THREE.MeshBasicMaterial({ color: LANE_COLORS[i], transparent: true, opacity: 0.42, depthWrite: false }));
      const st = new THREE.Mesh(boardGeo, sm);
      st.rotation.x = -PI / 2; st.scale.set(lw * 0.78, len, 1); st.position.set(u, 0.03, len / 2); st.visible = false;
      grp.add(st); strips.push(st);
    }
    TGT.group.add(grp);
    g.vis = { grp: grp, posts: posts, boards: boards, strips: strips, flip: 0, result: null, chunk: TGT };
  }

  // ------------------------------------------------------------------ stars and decorations for a new piece of track
  function floorRun(s, len) { for (let i = Math.floor(s); i <= Math.min(T.n - 1, s + len); i++) if (!T.FL[i]) return false; return true; }
  function inGateZone(s) { return T.gates.some(function (g) { return s > g.laneStart - 14 && s < g.s + 8; }); }
  function nearFeature(s) {
    return T.pads.some(function (f) { return Math.abs(f.s - s) < 6; }) || T.boosts.some(function (f) { return Math.abs(f.s - s) < 6; }) ||
      T.portals.some(function (f) { return Math.abs(f.s - s) < 8; }) || T.gaps.some(function (g) { return s > g.s0 - 3 && s < g.s1 + 3; });
  }
  function starRows(a, b) {
    let k = Math.floor(gen.rnd() * 4);
    for (let s = Math.max(a + 2, gen.nextCoin); s < b - 12; s++) {
      if (!floorRun(s, 10) || nearFeature(s) || nearFeature(s + 9) || inGateZone(s) || inGateZone(s + 9)) continue;
      const pattern = k % 4, hw = T.W[s] / 2, railed = T.RA[s];
      for (let j = 0; j < 4; j++) {
        let u = 0;
        if (railed) u = pattern === 1 ? -0.45 * hw : pattern === 2 ? 0.45 * hw : pattern === 3 ? (j % 2 ? 0.35 : -0.35) * hw : 0;
        T.coins.push({ s: s + j * 3, u: u, h: 1.0 });
      }
      k++; gen.nextCoin = s + 30; s = gen.nextCoin - 1;
    }
  }
  function clearOfTrack(px, py, pz, r, from) {
    for (let i = Math.max(0, from); i < T.n; i += 3) {
      const dx = T.X[i] - px, dz = T.Z[i] - pz, rr2 = r + T.W[i] / 2;
      if (dx * dx + dz * dz < rr2 * rr2 && Math.abs(T.Y[i] - py) < r + 6) return false;
    }
    return true;
  }
  function clearOfTrackExcept(pos, home, r) {   // clear of every part of the track except where it was placed
    for (let i = Math.max(0, home - 400); i < T.n; i += 3) {
      if (Math.abs(i - home) < 40) continue;
      const dx = T.X[i] - pos.x, dz = T.Z[i] - pos.z, rr2 = r + T.W[i] / 2;
      if (dx * dx + dz * dz < rr2 * rr2 && Math.abs(T.Y[i] - pos.y) < r + 6) return false;
    }
    return true;
  }
  function buildDecor(a, b) {
    const rnd = gen.rnd;
    for (let s = a + 6; s < b; s += 16 + rnd() * 14) {
      const i = Math.round(s), side = rnd() < 0.5 ? -1 : 1, th = T.zones[T.ZO[i]].theme;
      const dist = T.W[i] / 2 + 20 + rnd() * 60;
      const px = T.X[i] + Math.cos(T.YAW[i]) * dist * side, pz = T.Z[i] - Math.sin(T.YAW[i]) * dist * side, py = T.Y[i] - 24 + rnd() * 30;
      if (!clearOfTrack(px, py, pz, 15, a - 250)) continue;
      const obj = DECOR[th](rnd);
      obj.position.set(px, obj.userData.ground ? T.Y[i] - 6 - rnd() * 10 : py, pz);
      obj.rotation.y = rnd() * PI * 2;
      if (obj.userData.bob) obj.userData.bob.base = obj.position.y;
      obj.userData.c = TGT;
      TGT.group.add(obj);
      if (obj.userData.bob || obj.userData.spin) animated.push(obj);
    }
    for (let s = a + 20; s < b; s += 45 + rnd() * 30) {
      const i = Math.round(s), th = T.zones[T.ZO[i]].theme;
      if (th !== 'sky' && th !== 'candy') continue;
      const side = rnd() < 0.5 ? -1 : 1, g = new THREE.Group(), off = 8 + rnd() * 10;
      cloudSprites(g, rnd, 3, 18 + rnd() * 10, th === 'candy' ? 0xffdcf0 : 0xffffff);
      g.position.set(T.X[i] + Math.cos(T.YAW[i]) * side * off, T.Y[i] - 9 - rnd() * 8, T.Z[i] - Math.sin(T.YAW[i]) * side * off);
      if (!clearOfTrackExcept(g.position, i, 12)) continue;
      TGT.group.add(g);
    }
    let k = 0;
    for (let s = a + 10; s < b - 5; s += 38) {
      const i = Math.round(s), th = T.zones[T.ZO[i]].theme;
      if (!T.FL[i] || T.TU[i] || inGateZone(s) || inGateZone(s + 20) || nearFeature(s)) continue;
      const r = T.W[i] / 2 + (th === 'space' ? 2.6 : 1.6);
      if (th === 'space') {
        const ring = new THREE.Mesh(keep(new THREE.TorusGeometry(r, 0.16, 8, 48)), k++ % 2 ? M.ringM : M.ringC);
        ring.position.set(T.X[i], T.Y[i] + 1.4, T.Z[i]); ring.rotation.y = T.YAW[i];
        ring.userData.c = TGT; TGT.group.add(ring); neonRings.push(ring);
      } else if (th === 'candy' && k++ % 2 === 0) {
        const arch = new THREE.Mesh(keep(new THREE.TorusGeometry(r, 0.45, 10, 32, PI)), M.cane);
        arch.position.set(T.X[i], T.Y[i], T.Z[i]); arch.rotation.y = T.YAW[i];
        TGT.group.add(arch);
      }
    }
  }

  function appendChunk(parts) {
    const a = Math.max(0, T.n - 1);
    const n0 = { pads: T.pads.length, boosts: T.boosts.length, portals: T.portals.length, signs: T.signs.length, cps: T.cps.length, gates: T.gates.length, coins: T.coins.length };
    parts.forEach(piece);
    const b = T.n - 1;
    if (b <= a) return;
    const c = newChunk(a); c.s1 = b;
    TGT = c;
    runs(a, b, function (i) { return T.FL[i] === 1; }, function (x, y) { addRibbon(x, y, trackMats(themeOfSample(x))); });
    runs(a, b, function (i) { return T.RA[i] === 1; }, function (x, y) { addRails(x, y, trackMats(themeOfSample(x))); });
    runs(a, b, function (i) { return T.TU[i] === 1; }, function (x, y) { addTube(x, y, trackMats(themeOfSample(x))); });
    c.posts.forEach(function (list, mat) {
      const im = new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(0.09, 0.09, 0.95, 6)), mat, list.length);
      list.forEach(function (m, i) { im.setMatrixAt(i, m); });
      c.group.add(im);
    });
    T.pads.slice(n0.pads).forEach(addPad);
    T.boosts.slice(n0.boosts).forEach(addBoost);
    T.portals.slice(n0.portals).forEach(addPortal);
    T.signs.slice(n0.signs).forEach(addSign);
    T.cps.slice(n0.cps).forEach(addCheckpoint);
    T.gates.slice(n0.gates).forEach(buildGateVis);
    starRows(a, b);
    const fresh = T.coins.splice(n0.coins).sort(function (p, q) { return p.s - q.s; });
    fresh.forEach(function (cn) {
      if (T.coins.length >= COIN_CAP) return;
      trackAt(cn.s, TA);
      cn.x = TA.x + TA.rx * cn.u; cn.y = TA.y + R + cn.h - 0.3; cn.z = TA.z + TA.rz * cn.u; cn.yaw = TA.yaw; cn.pop = 0; cn.got = false;
      cn.i = T.coins.length; T.coins.push(cn);
      coinMatrix(cn, 0);
    });
    coinMesh.count = T.coins.length; coinMesh.instanceMatrix.needsUpdate = true;
    const prev = chunks[chunks.length - 2];
    if (prev && !prev.keep && !prev.decorated) { prev.decorated = true; TGT = prev; buildDecor(prev.s0, prev.s1); TGT = c; }
  }
  function coinMatrix(c, t) {
    let sc = 1;
    if (c.got) { c.pop = Math.min(1, c.pop + 0.08); sc = c.pop < 1 ? (1 + c.pop * 0.8) * (1 - c.pop) : 0; }
    QT.setFromEuler(EU.set(0, c.yaw + t * 3 + c.s * 0.3, 0));
    M4.compose(V3.set(c.x, c.y + Math.sin(t * 3 + c.s) * 0.15 + (c.got ? c.pop * 1.5 : 0), c.z), QT, SC.set(sc, sc, sc));
    coinMesh.setMatrixAt(c.i, M4);
  }
  function updateCoins(t) {
    let lo = 0, hi = T.coins.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (T.coins[mid].s < ball.s - 30) lo = mid + 1; else hi = mid; }
    for (let i = lo; i < T.coins.length && T.coins[i].s < ball.s + 320; i++) coinMatrix(T.coins[i], t);
    coinMesh.instanceMatrix.needsUpdate = true;
  }
  function ensureTrack() {
    if (!T || (run && run.finishing)) return;
    if (T.n - 1 < ball.s + S.lookAhead && T.n < CAP - 800) appendChunk([['GATE']].concat(filler()));
  }
  function cleanupChunks() {
    const from = Math.min(ball.s, checkpoint.s) - 260;
    let removed = false;
    for (let i = chunks.length - 1; i >= 0; i--) {
      const c = chunks[i];
      if (!c.keep && c.s1 < from) { disposeChunk(c); chunks.splice(i, 1); removed = true; }
    }
    if (removed) {
      const live = function (v) { return !v.c || !v.c.dead; };
      padsVis = padsVis.filter(live); signsVis = signsVis.filter(live); portalsVis = portalsVis.filter(live);
      animated = animated.filter(function (o) { return live(o.userData); }); neonRings = neonRings.filter(function (o) { return live(o.userData); });
    }
  }

  // ------------------------------------------------------------------ helpers that appear after falls
  function rainbowBridge(gp) {
    gp.bridged = true;
    for (let i = gp.s0 + 1; i < gp.s1; i++) T.FL[i] = 1;
    TGT = misc;
    const mat = keep(new THREE.MeshStandardMaterial({ map: TRACK_TEX.rainbow, emissive: 0xffffff, emissiveMap: TRACK_TEX.rainbow, emissiveIntensity: 0.35, roughness: 0.5 }));
    addRibbon(gp.s0, gp.s1, { top: mat, side: whiteMat }, 6);
    trackAt((gp.s0 + gp.s1) / 2, TA);
    burst(TA.x, TA.y + 1, TA.z, 30, 0xffe14d, 1.3);
    box.magic();
    say('Here comes a rainbow bridge!');
    showBanner('🌈', 'Rainbow bridge!');
  }
  const sideFails = {};
  function magicRails(sFall) {
    const a = Math.max(1, Math.floor(sFall - 45)), b = Math.min(T.n - 2, Math.ceil(sFall + 20));
    for (let i = a; i <= b; i++) if (T.FL[i]) T.RA[i] = 1;
    TGT = misc;
    const mats = { glass: keep(new THREE.MeshLambertMaterial({ color: 0xfff3a0, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })),
      rail: keep(new THREE.MeshStandardMaterial({ color: 0xffd93d, emissive: 0xffb000, emissiveIntensity: 0.8 })) };
    runs(a, b, function (i) { return T.RA[i] === 1; }, function (x, y) { addRails(x, y, mats); });
    box.magic();
    say('Magic rails! Now you can not fall off here.');
    showBanner('✨', 'Magic rails!');
  }

  // ------------------------------------------------------------------ game state
  let mode = 'menu';   // menu | countdown | playing | won
  const ball = { s: 1, u: 0, y: 0, vs: 0, vu: 0, vy: 0, grounded: true, falling: false, fallT: 0, fallS: 0, coyote: 0, jumps: 0, jumpBuf: 0, squash: 0, autoT: 0, airT: 0, targetU: null, targetGate: null };
  const input = { left: 0, right: 0, leftT: 0, rightT: 0, go: 0, slow: 0, drag: 0 };
  const keys = { left: false, right: false, leftT: 0, rightT: 0, up: false, down: false };
  let combo = 0, lastTap = -9, comboShow = 0, coinStreak = 0, lastCoinT = -9, now = 0, falls = 0;
  let checkpoint = { s: 1 };
  let passedPortals = new Set();
  let run = null, pendingArm = null;

  function placeBall(s, snapCam) {
    trackAt(s, TA);
    ball.s = s; ball.u = 0; ball.y = TA.y + R; ball.vs = 0; ball.vu = 0; ball.vy = 0;
    ball.grounded = true; ball.falling = false; ball.fallT = 0; ball.coyote = 0; ball.jumps = 0; ball.jumpBuf = 0; ball.autoT = 0.6;
    ball.targetU = null; ball.targetGate = null;
    ballMesh.quaternion.identity();
    if (snapCam) cam.init = false;
  }
  function respawn(fromFall) {
    if (fromFall) {
      falls++;
      const fs = ball.fallS;
      const gp = T.gaps.find(function (g) { return !g.bridged && fs > g.s0 - 8 && fs < g.s1 + 4; });
      let helped = false;
      if (gp) { gp.fails++; if (gp.fails >= S.helpAfterFalls) { rainbowBridge(gp); helped = true; } }
      else {
        const key = Math.round(fs / 30);
        sideFails[key] = (sideFails[key] || 0) + 1;
        if (sideFails[key] >= S.helpAfterFalls) { magicRails(fs); sideFails[key] = -99; helped = true; }
      }
      if (!helped) { box.respawn(); showBanner('🔁', 'Try again!'); }
    }
    placeBall(checkpoint.s, false);
    resetGlitterTrail();
    T.portals.forEach(function (p, i) { if (p.s > checkpoint.s) passedPortals.delete(i); });
    setTheme(T.zones[T.ZO[Math.round(checkpoint.s)]].theme, false);
    trackAt(ball.s, TA);
    burst(TA.x, TA.y + 1, TA.z, 16, 0x9be7ff);
    cam.init = false;
  }

  // ------------------------------------------------------------------ input
  function tapBoost(power) {
    if (mode !== 'playing') return;
    combo = now - lastTap < S.comboWindow ? Math.min(combo + 1, 24) : 0;
    lastTap = now;
    const add = Math.min(11, S.tapBoost * (1 + combo * S.tapBoostGrowth)) * (power || 1) * (ball.grounded ? 1 : 0.5);
    ball.vs = Math.min(S.maxSpeed, Math.max(ball.vs, S.autoRollSpeed * 0.8) + add);
    box.tap(combo);
    comboShow = 1.2;
  }
  function jump() {
    if (mode !== 'playing' || ball.falling) return;
    if (ball.grounded || ball.coyote > 0) {
      ball.vy = S.jumpPower; ball.grounded = false; ball.coyote = 0; ball.jumps = 1; ball.squash = -0.3;
      box.jump(false); return;
    }
    if (S.doubleJump && ball.jumps < 2) {
      ball.vy = S.jumpPower * 0.92; ball.jumps = 2; box.jump(true);
      trackAt(ball.s, TA); burst(TA.x + TA.rx * ball.u, ball.y - 0.5, TA.z + TA.rz * ball.u, 10, 0xffffff, 0.6);
      return;
    }
    ball.jumpBuf = 0.15;
  }
  function holdButton(el, down, up) {
    const ids = new Set();
    el.addEventListener('pointerdown', function (e) {
      e.preventDefault(); e.stopPropagation(); box.unlock();
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* old browser */ }
      ids.add(e.pointerId); el.classList.add('down');
      if (down) down();
    });
    function release(e) {
      if (!ids.has(e.pointerId)) return;
      ids.delete(e.pointerId);
      if (!ids.size) { el.classList.remove('down'); if (up) up(); }
    }
    el.addEventListener('pointerup', release); el.addEventListener('pointercancel', release); el.addEventListener('lostpointercapture', release);
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }
  // ◀ ▶: a quick tap hops the ball one lane over (at a gate) or one step (elsewhere); holding steers fast
  function nudge(dir) {
    if (mode !== 'playing' || ball.falling) return;
    const g = T.gates.find(function (x) { return !x.done && x.s > ball.s && x.s - ball.s < 90; });
    const from = ball.targetU !== null ? ball.targetU : ball.u;
    if (g) {
      const gw = T.W[Math.min(T.n - 1, Math.round(g.s))], lw = gw / g.lanes;
      const lane = clamp(Math.floor((from + gw / 2) / lw), 0, g.lanes - 1);
      const center = -gw / 2 + (lane + 0.5) * lw;
      let to = lane + dir;
      if ((center - from) * dir > lw * 0.25) to = lane;   // still short of this lane's middle: settle there first
      to = clamp(to, 0, g.lanes - 1);
      ball.targetU = -gw / 2 + (to + 0.5) * lw; ball.targetGate = g;
    } else { ball.targetU = from + dir * S.hopStep; ball.targetGate = null; }
  }
  holdButton($('b-left'), function () { input.left = 1; input.leftT = now; nudge(-1); }, function () { input.left = 0; });
  holdButton($('b-right'), function () { input.right = 1; input.rightT = now; nudge(1); }, function () { input.right = 0; });
  holdButton($('b-go'), function () { input.go = 1; tapBoost(1); }, function () { input.go = 0; });
  holdButton($('b-slow'), function () { input.slow = 1; }, function () { input.slow = 0; });
  holdButton($('b-jump'), function () { jump(); }, null);
  window.addEventListener('keydown', function (e) {
    if (e.target && e.target.tagName === 'INPUT') return;
    const c = e.code;
    if (c === 'ArrowLeft' || c === 'KeyA') { if (!e.repeat) { keys.leftT = now; nudge(-1); } keys.left = true; }
    else if (c === 'ArrowRight' || c === 'KeyD') { if (!e.repeat) { keys.rightT = now; nudge(1); } keys.right = true; }
    else if (c === 'ArrowUp' || c === 'KeyW') { if (!e.repeat) tapBoost(1); keys.up = true; }
    else if (c === 'ArrowDown' || c === 'KeyS') keys.down = true;
    else if (c === 'Space') { if (!e.repeat) jump(); }
    else if (c === 'KeyR' && mode === 'playing') respawn(false);
    else return;
    e.preventDefault(); box.unlock();
  });
  window.addEventListener('keyup', function (e) {
    const c = e.code;
    if (c === 'ArrowLeft' || c === 'KeyA') keys.left = false;
    else if (c === 'ArrowRight' || c === 'KeyD') keys.right = false;
    else if (c === 'ArrowUp' || c === 'KeyW') keys.up = false;
    else if (c === 'ArrowDown' || c === 'KeyS') keys.down = false;
  });
  const ptr = { id: null, x0: 0, y0: 0, x: 0, y: 0, t0: 0, bow: false };
  canvas.addEventListener('pointerdown', function (e) {
    box.unlock();
    if (mode !== 'playing' || ptr.id !== null) return;
    ptr.id = e.pointerId; ptr.x0 = ptr.x = e.clientX; ptr.y0 = ptr.y = e.clientY; ptr.t0 = performance.now(); ptr.bow = false;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
  });
  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId !== ptr.id) return;
    ptr.x = e.clientX; ptr.y = e.clientY;
    const dx = ptr.x - ptr.x0, dy = ptr.y - ptr.y0;
    if (!ptr.bow && dy > 40 && Math.abs(dy) > Math.abs(dx) * 1.2) ptr.bow = true;
    input.drag = ptr.bow ? 0 : clamp(dx / 70, -1, 1);
  });
  function ptrEnd(e) {
    if (e.pointerId !== ptr.id) return;
    const dx = ptr.x - ptr.x0, dy = ptr.y - ptr.y0, dt = performance.now() - ptr.t0;
    if (ptr.bow) {
      const p = clamp(Math.hypot(dx, dy) / 220, 0, 1);
      if (p > 0.15 && mode === 'playing') { ball.vs = Math.min(S.maxSpeed, Math.max(ball.vs, 10) + 8 + p * 26); box.boostPad(); comboShow = 1; }
    } else if (dt < 280 && Math.hypot(dx, dy) < 14) jump();
    else if (dy < -50 && Math.abs(dy) > Math.abs(dx)) tapBoost(1.4);
    ptr.id = null; ptr.bow = false; input.drag = 0;
  }
  canvas.addEventListener('pointerup', ptrEnd);
  canvas.addEventListener('pointercancel', ptrEnd);

  // ------------------------------------------------------------------ physics
  function nextArmedGate() {
    for (let i = 0; i < T.gates.length; i++) { const g = T.gates[i]; if (g.armed && !g.done) return g; }
    return null;
  }
  function update(h) {
    const b = ball;
    if (mode === 'playing' && run) run.time += h;
    if (mode !== 'playing' && mode !== 'won') return;
    const prevS = b.s;
    trackAt(b.s, TA);
    let hw = TA.w / 2;
    const hs = S.steerHoldSecs;
    let steer = (input.left && now - input.leftT > hs) || (keys.left && now - keys.leftT > hs) ? -1 : 0;
    if ((input.right && now - input.rightT > hs) || (keys.right && now - keys.rightT > hs)) steer += 1;
    steer = clamp(steer + input.drag, -1, 1);
    const holdGo = input.go || keys.up, slow = input.slow || keys.down;
    if (DEBUG.autopilot && mode === 'playing') steer = autopilot();
    if (b.autoT > 0) b.autoT -= h;
    let cruise = S.autoRoll && b.autoT <= 0 ? S.autoRollSpeed : 0;
    if (holdGo) cruise = S.rollSpeed;
    if (slow) cruise = 0;
    if (mode === 'won') cruise = 0;
    if (b.grounded) {
      if (b.vs < cruise) b.vs = Math.min(cruise, b.vs + (holdGo ? 16 : 9) * h);
      else if (b.vs > cruise) {
        const over = b.vs - cruise;
        const decay = mode === 'won' ? 26 : slow ? 24 : 1.6 + over * 0.11;
        b.vs = Math.max(cruise, b.vs - decay * h);
      }
      if (slow && b.vs <= 0.01 && mode === 'playing') b.vs = Math.max(-5, b.vs - 6 * h);
      b.vs += G * TA.slope * 0.55 * h;
      if (b.vs < 0 && !slow && cruise > 0) b.vs = Math.min(cruise, b.vs + 12 * h);
    }
    // thinking time: if the question was only just asked, the ball eases off before the gate
    const ng = mode === 'playing' ? nextArmedGate() : null;
    if (ng && ng.s > b.s && ng.s - b.s < 34 && now - ng.armedAt < S.thinkSecs && b.vs > 22) b.vs = Math.max(22, b.vs - 90 * h);
    if (run && run.finishing && mode === 'playing' && b.vs < 9) b.vs = 9;
    b.vs = clamp(b.vs, -6, S.maxSpeed);
    if (steer !== 0) { b.targetU = null; b.targetGate = null; }   // hands on: steer freely
    if (b.targetU !== null) {                                       // hopping to a lane: quick and exact
      const lim = hw - 1.0, tgt = clamp(b.targetU, -lim, lim);
      b.vu = clamp((tgt - b.u) * S.hopSpeed, -S.steerMax * 1.4, S.steerMax * 1.4);
      if (b.targetGate ? b.s > b.targetGate.s + 2 : Math.abs(tgt - b.u) < 0.05) { b.targetU = null; b.targetGate = null; }
    } else {
      b.vu += steer * (b.grounded ? S.steerAccel : S.steerAccel * 0.66) * h;
      b.vu *= Math.pow(steer ? (b.grounded ? 0.012 : 0.15) : (b.grounded ? 0.002 : 0.15), h);   // let go: stop sliding fast
      b.vu = clamp(b.vu, -S.steerMax, S.steerMax);
    }

    b.s += b.vs * h;
    if (b.s < 0.5) { b.s = 0.5; if (b.vs < 0) b.vs = 0; }
    if (b.s > T.n - 2) { b.s = T.n - 2; b.vs = 0; }
    b.u += b.vu * h;
    trackAt(b.s, TA);
    hw = TA.w / 2;
    const surf = TA.y;
    const onFloor = floorAt(b.s) && Math.abs(b.u) <= hw + 0.15;
    if (b.grounded) {
      if (!onFloor) { b.grounded = false; b.vy = TA.slope * b.vs; b.coyote = 0.16; b.jumps = 0; b.airT = 0; }
      else b.y = surf + R;
    }
    if (!b.grounded) {
      b.airT += h;
      if (b.coyote > 0) b.coyote -= h;
      b.vy += G * h; b.y += b.vy * h;
      if (!b.falling && b.vy <= 0 && b.y - R <= surf && floorAt(b.s) && Math.abs(b.u) <= hw + 0.15 && b.y - R > surf - 0.7) {
        const impact = -b.vy;
        b.y = surf + R; b.vy = 0; b.grounded = true; b.jumps = 0;
        if (impact > 6) { b.squash = Math.min(0.35, impact / 60); box.land(impact); }
        if (b.jumpBuf > 0) { b.jumpBuf = 0; jump(); }
      } else if (!b.falling && b.y - R < surf - 0.7) {
        b.falling = true; b.fallT = 0; b.fallS = b.s; box.fall();
      }
    }
    if (b.jumpBuf > 0) b.jumpBuf -= h;
    if (railsAt(b.s) && (b.grounded || b.y - R < surf + 1.1) && !b.falling) {
      const lim = hw - 0.35 - R * 0.75;
      if (Math.abs(b.u) > lim) { const sg = Math.sign(b.u); if (Math.abs(b.vu) > 4) box.rail(); b.u = sg * lim; b.vu = -sg * Math.abs(b.vu) * 0.35; }
    }
    if (b.falling) {
      b.fallT += h;
      if (b.fallT > 1.15 && mode === 'playing') respawn(true);
      return;
    }

    const crossed = function (s) { return prevS < s && b.s >= s; };
    const nearDeck = b.y - R < surf + 0.9;
    T.pads.forEach(function (p) {
      if (!crossed(p.s) || !nearDeck || Math.abs(b.u) > hw) return;
      const target = p.gapEnd + p.land, Dd = target - b.s;
      const vsL = Math.max(b.vs, Dd / 1.25, 14), t = Dd / vsL;
      const dh = surfY(target) + R + 0.5 - b.y;
      b.vs = vsL; b.vy = clamp((dh - 0.5 * G * t * t) / t, 6, 26);
      b.grounded = false; b.coyote = 0; b.jumps = 1; b.squash = -0.35;
      box.spring(); if (p.vis) p.vis.t = 0.4;
    });
    T.boosts.forEach(function (bo) {
      if (!crossed(bo.s) || !nearDeck) return;
      b.vs = Math.min(S.maxSpeed, Math.max(b.vs + 10, 34));
      box.boostPad(); comboShow = 1.2;
      burst(TA.x + TA.rx * b.u, b.y, TA.z + TA.rz * b.u, 12, 0xffe066, 0.8);
    });
    T.cps.forEach(function (cp) { if (crossed(cp.s) && !cp.on && mode === 'playing') { cp.on = true; checkpoint = { s: cp.s }; } });
    T.portals.forEach(function (p, i) {
      if (!crossed(p.s) || passedPortals.has(i)) return;
      passedPortals.add(i); setTheme(p.theme, false); box.portal();
      showBanner(THEMES[p.theme].emoji, THEMES[p.theme].name + '!'); flash();
    });
    if (mode === 'playing') T.gates.forEach(function (g) { if (g.armed && !g.done && crossed(g.s)) answerGate(g); });
    if (mode === 'playing' && crossed(T.goalS)) win();

    let lo = 0, hi = T.coins.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (T.coins[mid].s < b.s - 2) lo = mid + 1; else hi = mid; }
    for (let i = lo; i < T.coins.length && T.coins[i].s < b.s + 2; i++) {
      const c = T.coins[i];
      if (c.got) continue;
      if (Math.abs(c.s - b.s) < 1.4 && Math.abs(c.u - b.u) < 1.35 && Math.abs(c.y - b.y) < 1.6) {
        c.got = true;
        coinStreak = now - lastCoinT < 0.9 ? coinStreak + 1 : 0; lastCoinT = now;
        box.coin(coinStreak);
        burst(c.x, c.y, c.z, 5, 0xffd23f, 0.5);
        startGlitterTrail();
        for (let k = 0; k < 6; k++) glitterAt(c.x, c.y, c.z);
        if (run) addScore(10, false);
      }
    }
    if (run) run.top = Math.max(run.top, b.vs);
  }

  function autopilot() {
    // test driver: rolls to the right lane (or a wrong one on purpose with ?miss=0.3), jumps gaps, taps for speed
    const b = ball;
    for (let i = 0; i < T.gaps.length; i++) {
      const g = T.gaps[i];
      if (g.pad || g.bridged || DEBUG.nojump) continue;
      const d = g.s0 - b.s;
      if (d > 0 && d < Math.max(1.2, b.vs * 0.12) && b.grounded) jump();
      if (!b.grounded && b.vy < 0 && b.jumps < 2 && b.s > g.s0 && b.s < g.s1 && b.y - R < surfY(b.s) + 0.6) jump();
    }
    if (!DEBUG.notap && Math.floor(now * 3) !== Math.floor((now - 1 / 120) * 3) && Math.random() < 0.4) tapBoost(1);
    let target = 0;
    const g = nextArmedGate();
    if (g && g.s - b.s < 70 && g.options) {
      if (g.apLane === undefined) {
        const right = g.options.findIndex(function (o) { return o.id === g.item.id; });
        g.apLane = Math.random() < DEBUG.miss ? (right + 1) % g.lanes : right;
      }
      trackAt(g.s, TB);
      const lw = TB.w / g.lanes;
      target = -TB.w / 2 + (g.apLane + 0.5) * lw;
    }
    return clamp((target - b.u) * 0.9 - b.vu * 0.15, -1, 1);
  }

  // ------------------------------------------------------------------ questions and answers
  const PRAISE = ['Yes!', 'Great job!', 'Awesome!', 'You got it!', 'Super!', 'Wow!', 'Perfect!', 'Amazing!'];
  function armNext(prefix) {
    if (nextArmedGate()) { pendingArm = null; return; }
    const g = T.gates.find(function (x) { return !x.done && !x.armed && x.s > ball.s + 4 && x.vis; });
    if (!g) { pendingArm = prefix || []; return; }
    pendingArm = null;
    const item = run.queue[0];
    const opts = course.options(item, g.lanes, run.rnd);
    g.item = item; g.options = opts; g.armed = true; g.armedAt = now;
    opts.forEach(function (o, i) {
      const tex = canvasTex(256, 256, function (c) { drawOption(c, o, 256, LANE_COLORS[i]); }, { repeat: false });
      g.vis.chunk.disp.push(tex);
      const bd = g.vis.boards[i];
      bd.material.map = tex; bd.material.needsUpdate = true;
      g.vis.strips[i].visible = true;
    });
    g.vis.flip = 1;
    box.flip();
    run.gate = g;
    showPrompt(item);
    say((prefix || []).concat(item.prompt));
  }
  function answerGate(g) {
    g.done = true;
    trackAt(g.s, TB);
    const hw = TB.w / 2, lw = TB.w / g.lanes;
    const lane = clamp(Math.floor((ball.u + hw) / lw), 0, g.lanes - 1);
    const chosen = g.options[lane], ok = chosen.id === g.item.id;
    const rightLane = g.options.findIndex(function (o) { return o.id === g.item.id; });
    gateBurst(g, ok, lane, rightLane);
    const bx = TB.x + TB.rx * ball.u, bz = TB.z + TB.rz * ball.u;
    if (ok) {
      run.streak++; run.right++; run.best = Math.max(run.best, run.streak);
      let prefix = [{ text: PRAISE[Math.floor(Math.random() * PRAISE.length)] }].concat(g.item.cheer);
      if (run.streak % 5 === 0) { run.superGates = 3; box.superOn(); prefix = [{ text: 'Super ball!' }].concat(g.item.cheer); showBanner('✨', 'SUPER BALL!'); }
      const mult = (1 + 0.15 * Math.min(run.streak - 1, 8)) * (run.superGates > 0 ? 2 : 1);
      if (run.superGates > 0 && run.streak % 5 !== 0) run.superGates--;
      addScore(Math.round((50 + Math.min(Math.abs(ball.vs), S.maxSpeed)) * mult), true);
      ball.vs = Math.min(S.maxSpeed, Math.max(ball.vs + S.correctBoost, 30));
      box.correct(run.streak); comboShow = 1.2;
      burst(bx, ball.y + 2.5, bz, 40, 0xffe14d, 1.5); burst(bx, ball.y + 2.5, bz, 24, 0xff7ab6, 1.2); burst(bx, ball.y + 2.5, bz, 24, 0x3ab0ff, 1.2);
      startGlitterTrail(); for (let k = 0; k < 14; k++) glitterAt(bx, ball.y + 1, bz);
      flashResult(g.item.opt, true);
      const qi = run.queue.indexOf(g.item); if (qi >= 0) run.queue.splice(qi, 1);
      run.done.push(g.item); run.hint = false;
      stripUpdate();
      if (!run.queue.length) { finishCourse(g, prefix); return; }
      armNext(prefix);
    } else {
      run.streak = 0; run.miss++; run.superGates = 0;
      ball.vs = Math.max(S.autoRollSpeed * 0.7, ball.vs * S.wrongSlow);
      box.wrong();
      burst(bx, ball.y + 2, bz, 12, 0xb8b2d6, 0.6);
      flashResult(chosen, false);
      const qi = run.queue.indexOf(g.item);
      if (!course.ordered && qi >= 0 && run.queue.length > 2) { run.queue.splice(qi, 1); run.queue.splice(2, 0, g.item); }
      run.hint = true;
      armNext([{ text: 'Oops! That was' }].concat(chosen.say));
    }
    updateStreak();
  }
  function gateBurst(g, ok, lane, right) {
    const v = g.vis, wp = new THREE.Vector3();
    v.grp.updateMatrixWorld(true);
    v.boards.forEach(function (bd, k) {
      bd.getWorldPosition(wp);
      if (k === right) {
        burst(wp.x, wp.y, wp.z, ok ? 30 : 16, 0x3fcf74, 1.2); burst(wp.x, wp.y, wp.z, ok ? 24 : 8, 0xffe14d, 1.4);
        for (let i = 0; i < 8; i++) glitterAt(wp.x, wp.y, wp.z);
      } else if (k === lane) burst(wp.x, wp.y, wp.z, 14, 0x9a93b8, 0.6);
      else burst(wp.x, wp.y, wp.z, 8, 0xffffff, 0.5);
      bd.visible = false;
    });
    v.posts.visible = false;
    v.result = { t: 0 };
  }
  function finishCourse(g, prefix) {
    run.finishing = true;
    T.goalS = g.s + 14;
    for (let i = Math.ceil(g.s); i < Math.min(T.n, g.s + 120); i++) T.FL[i] = 1;    // nothing to fall into after the finish
    T.gates.forEach(function (x) { if (!x.done && x.vis) { x.done = true; x.vis.grp.visible = false; } });
    trackAt(T.goalS, TA);
    TGT = misc;
    const gv = new THREE.Group();
    gv.position.set(TA.x, TA.y, TA.z); gv.rotation.y = TA.yaw;
    const ghw = TA.w / 2 + 0.8;
    [-1, 1].forEach(function (s) { gv.add(mesh(GEO.cyl, whiteMat, 0.35, 7, 0.35, s * ghw, 3.5, 0)); gv.add(mesh(GEO.sphere, s < 0 ? M.gum[0] : M.gum[1], 1.1, 1.3, 1.1, s * ghw, 7.6, 0)); });
    const fb = new THREE.Mesh(keep(new THREE.BoxGeometry(ghw * 2, 1.6, 0.2)), keep(new THREE.MeshBasicMaterial({ map: flagTex })));
    fb.position.y = 6.2; gv.add(fb);
    const trophy = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: emojiTex('🏆'), transparent: true })));
    trophy.scale.set(4, 4, 1); trophy.position.y = 9.4; gv.add(trophy);
    misc.group.add(gv);
    burst(TA.x, TA.y + 5, TA.z, 50, 0xffd93d, 1.6);
    setTimeout(function () { $('prompt').classList.add('hide'); }, 950);
    say(prefix.concat([{ text: 'You did them all! Roll to the finish!' }]));
  }
  function addScore(pts, pop) {
    run.score += pts;
    $('score-n').textContent = String(run.score);
    const sp = $('score'); sp.classList.remove('bump'); void sp.offsetWidth; sp.classList.add('bump');
    if (pop) {
      const d = document.createElement('div');
      d.className = 'plus' + (run.superGates > 0 ? ' super' : '');
      d.textContent = '+' + pts;
      $('pops').appendChild(d);
      setTimeout(function () { d.remove(); }, 1300);
    }
  }

  // ------------------------------------------------------------------ the end of a course: score, medal, leaderboard
  function medalFor(miss) { return miss === 0 ? 3 : miss <= 3 ? 2 : 1; }
  const MEDAL = ['', '🥉', '🥈', '🥇'];
  function fmtTime(t) { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); }
  let lastEntry = null;
  function win() {
    mode = 'won';
    box.win();
    trackAt(T.goalS, TA);
    popConfetti(TA.x, TA.y + 3, TA.z);
    for (let i = 0; i < 4; i++) setTimeout(function () { trackAt(T.goalS + 6, TB); burst(TB.x + (Math.random() - 0.5) * 14, TB.y + 10 + Math.random() * 6, TB.z - 6, 40, [0xff5a5f, 0xffd93d, 0x4cd964, 0x3ab0ff][i], 1.6); }, 300 + i * 350);
    let bonus = 0;
    if (run.miss === 0) bonus = 500;
    if (bonus) addScore(bonus, true);
    const p = player();
    const medal = medalFor(run.miss);
    const entry = { id: 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), pid: p ? p.id : null, name: p ? p.name : 'Racer',
      avatar: p ? p.avatar : '⭐', time: Math.max(0.1, Math.round(run.time * 10) / 10), score: run.score, miss: run.miss, medal: medal,
      date: new Date().toISOString().slice(0, 10) };
    const mine = (store.boards[course.id] || []).filter(function (e) { return e.pid && e.pid === entry.pid; });
    const personalBest = !mine.length || entry.time < Math.min.apply(null, mine.map(function (e) { return e.time; }));
    const before = p ? p.points || 0 : 0;
    emit({ op: 'entry', course: course.id, entry: entry });
    let unlocked = [];
    if (p) {
      emit({ op: 'points', pid: p.id, delta: run.score });
      emit({ op: 'medal', course: course.id, pid: p.id, medal: medal });
      unlocked = SKINS.filter(function (s2) { return s2.need > before && s2.need <= before + run.score; });
    }
    const board = store.boards[course.id] || [];
    const record = !!board[0] && board[0].id === entry.id;
    lastEntry = { id: entry.id, score: entry.score, medal: medal };
    const words = ['You did it!'];
    if (run.miss === 0) words.push('Perfect! No mistakes!');
    if (record && board.length > 1) words.push('New record!');
    else if (personalBest && mine.length) words.push('Your best time ever!');
    if (unlocked.length) words.push('You unlocked a new ball!');
    say(words.map(function (w) { return { text: w }; }));
    $('w-medal').textContent = MEDAL[medal];
    $('w-title').textContent = course.title;
    $('w-time').textContent = fmtTime(entry.time);
    $('w-score').textContent = String(run.score);
    $('w-right').textContent = String(run.right);
    $('w-miss').textContent = String(run.miss);
    $('w-record').textContent = record && board.length > 1 ? '🏆 NEW RECORD!' : personalBest && mine.length ? '⭐ YOUR BEST TIME!' : run.miss === 0 ? '💯 PERFECT!' : '';
    $('w-record').classList.toggle('hide', !$('w-record').textContent);
    showUnlocks(unlocked);
    renderWho(); renderBoard($('w-board'), course.id, entry, 6);
    setTimeout(function () { $('hud').classList.add('hide'); $('win').classList.remove('hide'); }, 2300);
  }
  function showUnlocks(list) {
    const ul = $('w-unlock');
    ul.innerHTML = '';
    list.forEach(function (s) { const d = document.createElement('div'); d.className = 'unl'; d.innerHTML = '<i></i><span></span>'; d.querySelector('i').style.background = s.css; d.querySelector('span').textContent = 'New ball: ' + s.name + '!'; ul.appendChild(d); });
    ul.classList.toggle('hide', !list.length);
  }
  function renderBoard(el, courseId, highlight, max) {
    el.innerHTML = '';
    const board = (store.boards[courseId] || []).slice(0, max || 10);
    if (!board.length) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = 'No times yet. Be the first!'; el.appendChild(li); return; }
    board.forEach(function (e, i) {
      const li = document.createElement('li');
      if (highlight && e.id === highlight.id) li.className = 'me';
      li.innerHTML = '<span class="rk"></span><span class="av"></span><span class="nm"></span><span class="tm"></span><span class="sc"></span>';
      li.querySelector('.rk').textContent = i < 3 ? ['🥇', '🥈', '🥉'][i] : String(i + 1);
      li.querySelector('.av').textContent = e.avatar;
      li.querySelector('.nm').textContent = e.name;
      li.querySelector('.tm').textContent = fmtTime(e.time);
      li.querySelector('.sc').textContent = '⭐' + e.score;
      el.appendChild(li);
    });
  }
  // "Who played?": tap a face to put this run on the right name (a grown-up can add a new player)
  function renderWho() {
    const el = $('w-who'); el.innerHTML = '';
    store.players.forEach(function (p) {
      const b = document.createElement('button');
      const le = lastEntryNow();
      b.className = 'chip' + (le && le.pid === p.id ? ' sel' : '');
      b.innerHTML = '<span class="av"></span><span class="nm"></span>';
      b.querySelector('.av').textContent = p.avatar; b.querySelector('.nm').textContent = p.name;
      b.addEventListener('click', function () { reassign(p); });
      el.appendChild(b);
    });
    const add = document.createElement('button'); add.className = 'chip add'; add.textContent = '➕';
    add.setAttribute('aria-label', 'New player');
    add.addEventListener('click', function () { openPlayers(function (p) { reassign(p); }); });
    el.appendChild(add);
  }
  function lastEntryNow() {
    return lastEntry && (store.boards[course.id] || []).find(function (e) { return e.id === lastEntry.id; }) || null;
  }
  function reassign(p) {
    const e = lastEntryNow();
    if (!e || e.pid === p.id) return;
    if (e.pid && store.players.some(function (x) { return x.id === e.pid; })) emit({ op: 'points', pid: e.pid, delta: -lastEntry.score });
    const before = p.points || 0;
    emit({ op: 'points', pid: p.id, delta: lastEntry.score });
    emit({ op: 'medal', course: course.id, pid: p.id, medal: lastEntry.medal });
    emit({ op: 'reassign', course: course.id, eid: e.id, pid: p.id });
    showUnlocks(SKINS.filter(function (s2) { return s2.need > before && s2.need <= before + lastEntry.score; }));
    store.current = p.id; saveStore();
    say('Saved for ' + p.name + '!');
    renderWho(); renderBoard($('w-board'), course.id, lastEntry, 6); renderMenuChips();
  }
  // re-draw whatever shows scores after the family board changed (another device, or the server's answer)
  function syncNote() {
    if (!SCORES_API) return '📱 Saved on this device';
    return sync.state === 'shared' ? '☁️ Shared with the family' : sync.state === 'offline' ? '📱 Saved here; it will share when the lab is reachable' : '';
  }
  function refreshScoreViews() {
    ['w-sync', 'lb-sync'].forEach(function (id) { const el = $(id); if (el) el.textContent = syncNote(); });
    if (!$('win').classList.contains('hide') && course) { renderWho(); renderBoard($('w-board'), course.id, lastEntry, 6); }
    if (!$('leader').classList.contains('hide')) renderBoard($('lb-list'), COURSES[selected].id, null, 10);
    if (!$('menu').classList.contains('hide') && $('players').classList.contains('hide')) { renderCourses(); renderMenuChips(); }
  }

  // ------------------------------------------------------------------ HUD
  let resultUntil = 0, promptTimer = null;
  function flashResult(o, ok) {          // ✅ or ❌ with the answer, in the bubble, for under a second
    clearTimeout(promptTimer);
    const pr = $('prompt'), el = $('p-show');
    el.innerHTML = '';
    el.appendChild(optCanvas(o, 64, ok ? '#3fcf74' : '#ff5d8f'));
    const m = document.createElement('span'); m.className = 'pmark'; m.textContent = ok ? '✅' : '❌'; el.appendChild(m);
    pr.classList.remove('hide'); pr.classList.add('wide'); pr.classList.toggle('ok', ok); pr.classList.toggle('no', !ok);
    pr.classList.remove('pop'); void pr.offsetWidth; pr.classList.add('pop');
    resultUntil = performance.now() + 900;
  }
  function showPrompt(item) {
    clearTimeout(promptTimer);
    const wait = resultUntil - performance.now();
    if (wait > 0) { promptTimer = setTimeout(function () { if (run && run.gate && run.gate.item === item && !run.finishing) showPromptNow(item); }, wait); return; }
    showPromptNow(item);
  }
  function showPromptNow(item) {
    $('prompt').classList.remove('ok', 'no');
    const el = $('p-show'); el.innerHTML = '';
    let shown = false;
    if (item.show && item.show.count) {
      const d = document.createElement('div'); d.className = 'count';
      for (let i = 0; i < item.show.count; i++) { const s = document.createElement('span'); s.textContent = item.show.emoji; d.appendChild(s); }
      el.appendChild(d); shown = true;
    } else if (item.show && item.show.text) {
      const d = document.createElement('div'); d.className = 'ptext' + (item.show.font === 'zh' ? ' zh' : ''); d.textContent = item.show.text;
      el.appendChild(d); shown = true;
    }
    if (run.hint && S.showAnswerAfterMiss) {
      const c = optCanvas(item.opt, 64, '#3fcf74'); c.className = 'hint';
      el.appendChild(c); shown = true;
    }
    const pr = $('prompt');
    pr.classList.remove('hide'); pr.classList.toggle('wide', shown);
    pr.classList.remove('pop'); void pr.offsetWidth; pr.classList.add('pop');
  }
  function buildStrip() {
    const el = $('strip-tiles'); el.innerHTML = '';
    run.tiles = [];
    for (let k = 0; k < run.total; k++) { const d = document.createElement('div'); d.className = 'tile'; el.appendChild(d); run.tiles.push(d); }
    stripUpdate();
  }
  function stripUpdate() {
    const k0 = run.done.length;
    run.tiles.forEach(function (d, k) {
      const state = k < k0 ? 'done' : k === k0 ? 'now' : 'next';
      if (d.dataset.state === state) return;
      d.dataset.state = state; d.className = 'tile ' + state; d.innerHTML = '';
      let o = null, myst = false;
      if (k < k0) o = run.done[k].opt; else if (course.ordered) o = run.items[k].opt; else myst = true;
      d.appendChild(optCanvas(o, 44, k < k0 ? '#3fcf74' : k === k0 ? '#ffb31a' : '#c9bfff', myst));
    });
    $('strip-n').textContent = k0 + '/' + run.total;
    const wrap = $('strip-tiles').parentElement.clientWidth || 300;
    $('strip-tiles').style.transform = 'translateX(' + Math.round(wrap / 2 - (Math.min(k0, run.total - 1) + 0.5) * 50) + 'px)';
  }
  function updateStreak() {
    const el = $('p-streak');
    const sup = run.superGates > 0;
    el.textContent = sup ? '✨x2' : run.streak >= 2 ? '🔥' + run.streak : '';
    el.classList.toggle('show', sup || run.streak >= 2);
    el.classList.toggle('super', sup);
  }
  let bannerTimer = null;
  function showBanner(emoji, text) {
    $('banner-e').textContent = emoji; $('banner-t').textContent = text;
    const el = $('banner'); el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(bannerTimer); bannerTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }
  function flash() { const f = $('flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); }
  const hud = { time: $('time-n'), speedFill: $('speed-fill'), combo: $('combo'), comboN: $('combo-n') };
  function hudFrame(dt) {
    if (!run || mode === 'menu') return;
    hud.time.textContent = fmtTime(run.time);
    hud.speedFill.style.width = clamp((Math.abs(ball.vs) / S.maxSpeed) * 100, 0, 100).toFixed(1) + '%';
    comboShow -= dt;
    const showC = comboShow > 0 && (combo >= 1 || ball.vs > 30);
    hud.combo.classList.toggle('show', showC);
    if (showC) hud.comboN.textContent = combo >= 1 ? 'x' + (combo + 1) : '';
    hud.combo.classList.toggle('hot', ball.vs > 45);
    let hint = false;
    if (mode === 'playing' && ball.grounded) {
      for (let i = 0; i < T.gaps.length; i++) {
        const g = T.gaps[i];
        if (g.pad || g.bridged) continue;
        const d = g.s0 - ball.s;
        if (d > 0 && d < Math.max(8, ball.vs * 1.1)) { hint = true; break; }
      }
    }
    $('b-jump').classList.toggle('hint', hint);
  }

  // ------------------------------------------------------------------ camera
  const cam = { init: false, u: 0, y: 0, fov: 62, orbit: 0 };
  function updateCamera(dt) {
    const b = ball;
    if (mode === 'menu') {
      cam.orbit += dt * 0.12;
      trackAt(b.s, TA);
      camera.position.set(TA.x + Math.sin(cam.orbit) * 15, TA.y + 6 + Math.sin(cam.orbit * 0.7) * 2, TA.z + Math.cos(cam.orbit) * 15);
      camera.lookAt(TA.x, TA.y + 1.2, TA.z);
      if (Math.abs(camera.fov - 62) > 0.01) { camera.fov = 62; camera.updateProjectionMatrix(); }
      cam.init = false;
      return;
    }
    const back = 8.4 + Math.min(Math.abs(b.vs), 70) * 0.035;
    trackAt(Math.max(0, (b.falling ? b.fallS : b.s) - back), CA);
    const surfB = surfY(b.falling ? b.fallS : b.s);
    const wantY = lerp(Math.max(CA.y, surfB) + R, b.falling ? surfB + R : b.y, 0.6) + 3.6;
    const k = cam.init ? 1 - Math.exp(-dt * 7) : 1;
    cam.y += (wantY - cam.y) * k;
    cam.u += (b.u * 0.55 - cam.u) * (cam.init ? 1 - Math.exp(-dt * 6) : 1);
    cam.init = true;
    camera.position.set(CA.x + CA.rx * cam.u, cam.y, CA.z + CA.rz * cam.u);
    if (b.falling) { trackAt(b.s, LA); camera.lookAt(LA.x + LA.rx * b.u, b.y, LA.z + LA.rz * b.u); }
    else { trackAt(b.s + 12, LA); camera.lookAt(LA.x + LA.rx * b.u * 0.6, lerp(LA.y + R, b.y, 0.5) + 1.2, LA.z + LA.rz * b.u * 0.6); }
    const fov = 60 + clamp(b.vs, 0, 70) * 0.26;
    cam.fov += (fov - cam.fov) * (1 - Math.exp(-dt * 3));
    if (Math.abs(camera.fov - cam.fov) > 0.05) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
  }

  // ------------------------------------------------------------------ per-frame visuals
  const qTmp = new THREE.Quaternion(), AX = new THREE.Vector3(1, 0, 0), AZ = new THREE.Vector3(0, 0, 1);
  function gateVisuals(dt) {
    for (let i = 0; i < T.gates.length; i++) {
      const g = T.gates[i], v = g.vis;
      if (!v || !v.grp.parent || v.gone) continue;
      if (g.s < ball.s - 120) continue;
      v.boards.forEach(function (bd, k) {
        const ud = bd.userData;
        if (!v.result) {
          let sx = ud.bs;
          if (v.flip > 0) sx = ud.bs * Math.abs(Math.cos(v.flip * PI));
          bd.scale.set(sx, ud.bs, 1);
          bd.position.y = ud.y + Math.sin(now * 2.4 + k) * 0.12;
        }
      });
      if (v.flip > 0) v.flip = Math.max(0, v.flip - dt * 2.6);
      if (v.result) {
        const r = v.result; r.t += dt;
        v.strips.forEach(function (st) { st.material.opacity = Math.max(0, 0.42 - r.t * 0.6); });
        if (r.t > 1) { v.gone = true; v.grp.visible = false; }
      }
    }
  }
  function visuals(dt) {
    const b = ball;
    trackAt(b.s, TA);
    const bx = TA.x + TA.rx * b.u, bz = TA.z + TA.rz * b.u;
    ballRoot.position.set(bx, b.y, bz);
    ballRoot.rotation.y = TA.yaw;
    if (mode !== 'menu') {
      qTmp.setFromAxisAngle(AX, -(b.vs * dt) / R); ballMesh.quaternion.premultiply(qTmp);
      qTmp.setFromAxisAngle(AZ, -(b.vu * dt) / R); ballMesh.quaternion.premultiply(qTmp);
    } else { qTmp.setFromAxisAngle(AX, -dt * 1.2); ballMesh.quaternion.premultiply(qTmp); }
    b.squash += (0 - b.squash) * (1 - Math.exp(-dt * 10));
    ballRoot.scale.set(1 + b.squash * 0.6, 1 - b.squash, 1 + b.squash * 0.6);
    emblem.rotation.z = -b.vu * 0.02;
    const fast = clamp((b.vs - 18) / 30, 0, 1);
    const sup = run && run.superGates > 0;
    glow.material.opacity = sup ? 0.75 + Math.sin(now * 10) * 0.15 : fast * 0.55;
    if (sup) glow.material.color.setHex(0xffd23f); else glow.material.color.setHSL((now * 0.5) % 1, 0.8, 0.7);
    if (sup && Math.random() < 0.5) glitterAt(bx, b.y, bz);

    trailHist.unshift({ x: bx, y: b.y - 0.1, z: bz, rx: TA.rx, rz: TA.rz });
    if (trailHist.length > TRAIL) trailHist.length = TRAIL;
    const tr = Math.max(fast, sup ? 1 : 0, run && run.streak >= 3 ? 0.7 : 0);
    trail.visible = tr > 0.01 && trailHist.length > 2 && mode !== 'menu';
    if (trail.visible) {
      for (let k = 0; k < TRAIL; k++) {
        const p = trailHist[Math.min(k, trailHist.length - 1)];
        const f = 1 - k / TRAIL, wdt = 0.62 * f;
        trailPos.set([p.x - p.rx * wdt, p.y, p.z - p.rz * wdt, p.x + p.rx * wdt, p.y, p.z + p.rz * wdt], k * 6);
        if (sup) C.t.setHSL(0.13, 1, 0.55); else C.t.setHSL((now * 0.6 + k * 0.03) % 1, 0.9, 0.55);
        C.t.multiplyScalar(f * tr);
        trailCol.set([C.t.r, C.t.g, C.t.b, C.t.r, C.t.g, C.t.b], k * 6);
      }
      trailGeo.attributes.position.needsUpdate = true; trailGeo.attributes.color.needsUpdate = true;
    }
    if (glitterTime > 0) {
      glitterTime -= dt;
      glitterAcc += dt * Math.max(8, Math.abs(b.vs));
      const gp = Math.max(0.2, S.starTrailSpacing);
      let guard = 0;
      while (glitterAcc >= gp && guard++ < 8) { glitterAcc -= gp; glitterAt(bx, b.y, bz); }
      if (glitterTime <= 0) glitterAcc = 0;
    }
    for (let i = 0; i < glitter.length; i++) {
      const p = glitter[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.sp.visible = false; continue; }
      p.vy -= 2.4 * dt; p.vx *= Math.pow(0.35, dt); p.vz *= Math.pow(0.35, dt);
      p.sp.position.x += p.vx * dt; p.sp.position.y += p.vy * dt; p.sp.position.z += p.vz * dt;
      const f = p.life / p.max, tw = 0.55 + 0.45 * Math.sin(now * 22 + p.phase);
      p.mat.opacity = Math.min(1, f * 2.4) * tw;
      const sc = p.size * (0.75 + 0.35 * f) * (0.85 + 0.3 * tw);
      p.sp.scale.set(sc, sc, 1); p.mat.rotation += p.spin * dt;
    }

    sun.position.set(bx + 18, b.y + 40, bz + 12); sun.target.position.set(bx, b.y, bz);
    dome.position.copy(camera.position); stars.position.copy(camera.position);
    THEME_KEYS.forEach(function (k) { farGroups[k].position.copy(camera.position); });
    sea.position.x = seaBase.position.x = camera.position.x; sea.position.z = seaBase.position.z = camera.position.z;
    seaTex.offset.set(camera.position.x / 355.5 + now * 0.004, -camera.position.z / 355.5);

    const beat = music.beat(), pulse = Math.pow(1 - (beat % 1), 3);
    neonRings.forEach(function (r, i) { const s2 = 1 + pulse * 0.06; r.scale.set(s2, s2, s2); r.rotation.z = now * (i % 2 ? 0.5 : -0.5); });
    animated.forEach(function (o, i) {
      if (o.userData.bob) o.position.y = o.userData.bob.base + Math.sin(now * o.userData.bob.speed + i) * o.userData.bob.amp;
      if (o.userData.spin) o.rotation.y += dt * o.userData.spin;
    });
    portalsVis.forEach(function (p) { p.disc.rotation.z -= dt * 2.5; p.ring.rotation.z += dt * 0.8; });
    padsVis.forEach(function (p) { p.t = Math.max(0, p.t - dt); p.m.scale.y = 1 + p.t * 4; });
    signsVis.forEach(function (s2, i) { s2.sp.position.y = s2.base + Math.sin(now * 3 + i) * 0.35; });
    chevronTex.offset.y -= dt * 2.2;
    if (T) { updateCoins(now); gateVisuals(dt); }

    for (let i = 0; i < sparks.length; i++) {
      const p = sparks[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.m.visible = false; continue; }
      p.vy += G * 0.4 * dt;
      p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt;
      p.m.rotation.x += 6 * dt; p.m.rotation.y += 6 * dt;
      p.m.scale.setScalar(Math.min(1, p.life * 1.6));
    }
    if (confettiOn > 0) {
      confettiOn -= dt;
      for (let i = 0; i < CONF; i++) {
        const d = confData[i];
        d.vy += G * 0.25 * dt; d.vx *= 0.99; d.vz *= 0.99; d.vy = Math.max(d.vy, -4);
        d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.r += d.vr * dt;
        QT.setFromEuler(EU.set(d.r, d.r * 0.7, d.r * 0.3));
        M4.compose(V3.set(d.x, confettiOn > 0 ? d.y : -9999, d.z), QT, SC.set(1, 1, 1));
        confetti.setMatrixAt(i, M4);
      }
      confetti.instanceMatrix.needsUpdate = true;
    }
    box.motion(Math.abs(b.vs), b.grounded, mode === 'playing');
  }
  function drawFx() {
    const w = fx.width, h = fx.height, dpr = fx._dpr || 1;
    fxc.clearRect(0, 0, w, h);
    if (mode === 'playing' && ball.vs > 30) {
      const a = clamp((ball.vs - 30) / 38, 0, 1) * 0.5;
      fxc.strokeStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')'; fxc.lineWidth = 2 * dpr;
      const cx = w / 2, cy = h * 0.45;
      for (let i = 0; i < 26; i++) {
        const ang = Math.random() * PI * 2, r0 = Math.max(w, h) * (0.32 + Math.random() * 0.2), len = (40 + Math.random() * 90) * dpr;
        fxc.beginPath(); fxc.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0); fxc.lineTo(cx + Math.cos(ang) * (r0 + len), cy + Math.sin(ang) * (r0 + len)); fxc.stroke();
      }
    }
    if (ptr.id !== null && ptr.bow && mode === 'playing') {
      const v = new THREE.Vector3(ballRoot.position.x, ballRoot.position.y, ballRoot.position.z).project(camera);
      const bx = (v.x * 0.5 + 0.5) * w, by = (-v.y * 0.5 + 0.5) * h;
      const dx = (ptr.x - ptr.x0) * dpr, dy = (ptr.y - ptr.y0) * dpr, d = Math.hypot(dx, dy);
      if (d > 10) {
        const p = clamp(d / (220 * dpr), 0, 1), nx = dx / d, ny = dy / d;
        fxc.setLineDash([10 * dpr, 8 * dpr]); fxc.strokeStyle = 'rgba(255,255,255,0.9)'; fxc.lineWidth = 4 * dpr;
        fxc.beginPath(); fxc.moveTo(bx, by); fxc.lineTo(bx + nx * d * 0.6, by + ny * d * 0.6); fxc.stroke(); fxc.setLineDash([]);
        const tl = (60 + p * 140) * dpr, tx = bx - nx * tl, ty = by - ny * tl;
        fxc.strokeStyle = '#ffb300'; fxc.lineWidth = 9 * dpr; fxc.lineCap = 'round';
        fxc.beginPath(); fxc.moveTo(bx, by); fxc.lineTo(tx, ty); fxc.stroke();
      }
    }
  }

  // ------------------------------------------------------------------ menus: courses, players, balls, leaderboard
  let selected = Math.max(0, COURSES.findIndex(function (c) { return c.id === store.course; }));
  function bestTime(courseId, pid) {
    const b = (store.boards[courseId] || []).filter(function (e) { return !pid || e.pid === pid; });
    return b.length ? Math.min.apply(null, b.map(function (e) { return e.time; })) : null;
  }
  function renderCourses() {
    const el = $('courses'); el.innerHTML = '';
    const p = player();
    COURSES.forEach(function (c, i) {
      const b = document.createElement('button');
      b.className = 'course' + (i === selected ? ' sel' : '');
      b.setAttribute('aria-label', c.title);
      b.innerHTML = '<span class="badge"></span><span class="ico"></span><span class="ttl"></span><span class="med"></span>';
      b.querySelector('.badge').textContent = c.badge;
      const ico = b.querySelector('.ico'); ico.textContent = c.icon;
      if (/[一-鿿]/.test(c.icon)) ico.classList.add('zh');
      b.querySelector('.ttl').textContent = c.title;
      const m = p && store.medals[c.id] ? store.medals[c.id][p.id] : 0;
      const bt = bestTime(c.id, p ? p.id : null);
      b.querySelector('.med').textContent = (m ? MEDAL[m] + ' ' : '') + (bt ? '⏱' + fmtTime(bt) : '');
      b.addEventListener('click', function () {
        box.unlock();
        if (selected === i) { play(); return; }   // tap again to play
        selected = i; store.course = c.id; saveStore();
        renderCourses();
        say(c.title + '! Tap again to play.');
        setTheme(c.theme, false);
      });
      el.appendChild(b);
    });
  }
  function renderMenuChips() {
    const p = player();
    $('m-player-av').textContent = p ? p.avatar : '👤';
    $('m-player-nm').textContent = p ? p.name : 'Who?';
    $('m-player-pts').textContent = p ? '⭐' + (p.points || 0) : '';
    $('m-skin-ball').style.background = (SKINS.find(function (s) { return s.id === (p ? p.skin : 'classic'); }) || SKINS[0]).css;
    applySkin(p ? p.skin : 'classic');
  }
  let playersCb = null, newAvatar = AVATARS[0];
  function openPlayers(cb) {
    playersCb = cb || null;
    const list = $('p-list'); list.innerHTML = '';
    store.players.forEach(function (p) {
      const b = document.createElement('button');
      b.className = 'chip big' + (p.id === store.current ? ' sel' : '');
      b.innerHTML = '<span class="av"></span><span class="nm"></span>';
      b.querySelector('.av').textContent = p.avatar; b.querySelector('.nm').textContent = p.name;
      b.addEventListener('click', function () { store.current = p.id; saveStore(); closePlayers(p); });
      list.appendChild(b);
    });
    $('p-list-wrap').classList.toggle('hide', !store.players.length);
    const used = store.players.map(function (p) { return p.avatar; });
    newAvatar = AVATARS.find(function (a) { return used.indexOf(a) < 0; }) || AVATARS[0];
    const av = $('p-avatars'); av.innerHTML = '';
    AVATARS.forEach(function (a) {
      const b = document.createElement('button');
      b.className = 'ava' + (a === newAvatar ? ' sel' : ''); b.textContent = a;
      b.addEventListener('click', function () { box.unlock(); newAvatar = a; const p = addPlayer($('p-name').value.trim(), a); say('Hi ' + p.name + '!'); closePlayers(p); });
      av.appendChild(b);
    });
    $('p-name').value = ''; $('p-name').placeholder = AVATAR_NAME[newAvatar];
    $('players').classList.remove('hide');
    say("Who's playing?");
  }
  function closePlayers(p) {
    $('players').classList.add('hide');
    renderMenuChips(); renderCourses();
    const cb = playersCb; playersCb = null;
    if (p && cb) cb(p);
  }
  $('p-add').addEventListener('click', function () { box.unlock(); const p = addPlayer($('p-name').value.trim(), newAvatar); say('Hi ' + p.name + '!'); closePlayers(p); });
  $('p-close').addEventListener('click', function () { closePlayers(null); });
  $('m-player').addEventListener('click', function () { box.unlock(); openPlayers(null); });
  function openSkins() {
    const p = player(), pts = p ? p.points || 0 : 0, el = $('s-list');
    el.innerHTML = '';
    $('s-points').textContent = '⭐ ' + pts;
    SKINS.forEach(function (s) {
      const b = document.createElement('button');
      const open = pts >= s.need;
      b.className = 'skin' + (open ? '' : ' locked') + ((p ? p.skin : 'classic') === s.id ? ' sel' : '');
      b.innerHTML = '<i></i><span class="nm"></span><span class="need"></span>';
      b.querySelector('i').style.background = s.css;
      b.querySelector('.nm').textContent = s.name;
      b.querySelector('.need').textContent = open ? '' : '🔒 ⭐' + s.need;
      b.addEventListener('click', function () {
        if (!open) { say('Get ' + s.need + ' points to unlock the ' + s.name + ' ball!'); return; }
        if (p) emit({ op: 'skin', pid: p.id, skin: s.id });
        applySkin(s.id); renderMenuChips(); openSkins();
      });
      el.appendChild(b);
    });
    $('skins').classList.remove('hide');
  }
  $('m-skin').addEventListener('click', function () { box.unlock(); openSkins(); });
  $('s-close').addEventListener('click', function () { $('skins').classList.add('hide'); });
  $('m-board').addEventListener('click', function () {
    box.unlock();
    $('lb-title').textContent = COURSES[selected].title;
    renderBoard($('lb-list'), COURSES[selected].id, null, 10);
    $('lb-sync').textContent = syncNote();
    $('leader').classList.remove('hide');
    flushSoon(0);
  });
  $('lb-close').addEventListener('click', function () { $('leader').classList.add('hide'); });

  function play() {
    if (!player()) { openPlayers(function () { startCourse(selected); }); return; }
    startCourse(selected);
  }
  let countTimer = null;
  function prepareWorld(i) {
    course = COURSES[i]; courseIdx = i;
    resetTrack(course.theme, (Date.now() & 0xffffff) + i * 7919);
    passedPortals = new Set(); Object.keys(sideFails).forEach(function (k) { delete sideFails[k]; });
    appendChunk([['W', 9], ['RAILS', 1], ['S', 22]]);
    for (let k = 0; k < 6 && T.n - 1 < S.lookAhead; k++) appendChunk([['GATE']].concat(filler()));
    checkpoint = { s: 1 };
    setTheme(course.theme, true);
    placeBall(1, true);
    trailHist.length = 0; resetGlitterTrail();
  }
  function startCourse(i) {
    box.unlock();
    selected = i; store.course = COURSES[i].id; saveStore();
    prepareWorld(i);
    const rnd = mulberry32((Date.now() & 0xffffff) ^ 0x5bd1);
    const items = course.build(rnd);
    run = { items: items, queue: items.slice(), done: [], total: items.length, miss: 0, right: 0, streak: 0, best: 0, superGates: 0,
      score: 0, time: 0, top: 0, hint: false, finishing: false, rnd: rnd, tiles: [] };
    falls = 0; pendingArm = null; lastEntry = null; resultUntil = 0; clearTimeout(promptTimer);
    $('score-n').textContent = '0'; $('course-ico').textContent = course.icon;
    $('menu').classList.add('hide'); $('win').classList.add('hide'); $('hud').classList.remove('hide'); $('prompt').classList.add('hide');
    buildStrip(); updateStreak();
    music.play(course.song, course.key, course.bpm, course.lead);
    if (!box.musicOn) box.setMusic(false);
    mode = 'countdown'; cam.init = false;
    const el = $('count');
    let n = 3;
    clearInterval(countTimer);
    function tick() {
      if (n < 0) { clearInterval(countTimer); el.classList.remove('pop'); el.textContent = ''; return; }
      if (n > 0) { el.textContent = String(n); box.beep(false); }
      else { el.textContent = 'GO!'; box.beep(true); mode = 'playing'; ball.autoT = 0; armNext([]); }
      el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
      n--;
    }
    tick();
    countTimer = setInterval(tick, 650);
    say(course.title + '! Roll under the right answer!');
    showBanner(course.badge, course.title);
  }
  function showMenu() {
    mode = 'menu'; music.stop(); clearInterval(countTimer); $('count').textContent = '';
    clearTimeout(sayTimer); stopVoice(); if (window.speechSynthesis) window.speechSynthesis.cancel();
    $('hud').classList.add('hide'); $('win').classList.add('hide'); $('menu').classList.remove('hide');
    renderCourses(); renderMenuChips();
    flushSoon(0);
    if (run) { run = null; prepareWorld(selected); }
  }
  $('b-play').addEventListener('click', function () { box.unlock(); play(); });
  $('w-next').addEventListener('click', function () { box.unlock(); startCourse((courseIdx + 1) % COURSES.length); });
  $('w-again').addEventListener('click', function () { box.unlock(); startCourse(courseIdx); });
  $('w-home').addEventListener('click', function () { box.unlock(); showMenu(); });
  $('b-home').addEventListener('click', function () { showMenu(); });
  $('p-say').addEventListener('click', function () { box.unlock(); if (run && run.gate && run.gate.item && !run.finishing) say(run.gate.item.prompt); });
  $('b-music').addEventListener('click', function () { box.unlock(); box.setMusic(!box.musicOn); $('b-music').classList.toggle('off', !box.musicOn); });
  $('b-sound').addEventListener('click', function () {
    box.unlock(); box.setSfx(!box.sfxOn);
    $('b-sound').textContent = box.sfxOn ? '🔊' : '🔇';
    if (!box.sfxOn) { clearTimeout(sayTimer); stopVoice(); if (window.speechSynthesis) window.speechSynthesis.cancel(); }
  });
  document.addEventListener('visibilitychange', function () { if (box.ctx) { if (document.hidden) box.ctx.suspend(); else { const r = box.ctx.resume(); if (r && r.catch) r.catch(function () { /* the next tap resumes it */ }); } } });

  // ------------------------------------------------------------------ resize + main loop
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    camera.aspect = w / h; camera.updateProjectionMatrix();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    fx.width = Math.round(w * dpr); fx.height = Math.round(h * dpr); fx._dpr = dpr;
    fx.style.width = w + 'px'; fx.style.height = h + 'px';
    if (run) stripUpdate();
  }
  window.addEventListener('resize', resize);
  resize();

  if (DEBUG.player && !store.players.length) addPlayer(DEBUG.player, '🤖');
  const qc = COURSES.findIndex(function (c) { return c.id === DEBUG.course; });
  if (qc >= 0) selected = qc;
  prepareWorld(selected);
  renderCourses(); renderMenuChips();
  flushSoon(0);   // send anything waiting, then fetch the family board

  let last = performance.now();
  function frame(t) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    if (T) ensureTrack();
    if (pendingArm && mode === 'playing') armNext(pendingArm);
    for (let k = 0; k < DEBUG.speedup; k++) {
      let rem = dt;
      while (rem > 1e-6) { const hh = Math.min(rem, 1 / 120); now += hh; update(hh); rem -= hh; }
    }
    stepWeights(dt);
    visuals(dt);
    updateCamera(dt);
    hudFrame(dt);
    renderer.render(scene, camera);
    drawFx();
    if (T && mode === 'playing') cleanupChunks();
  }
  requestAnimationFrame(frame);

  // a small window for tests (the lab's robot and tools/ scripts); harmless for players
  window.LearningBalls = {
    voice: function () { return { loaded: !!VOICE.bank, clips: VOICE.man ? Object.keys(VOICE.man.clips).length : 0, played: VOICE.played.slice(), tts: VOICE.tts.slice() }; },
    state: function () {
      return { mode: mode, course: course && course.id, s: ball.s, u: ball.u, trackLen: T.n, chunks: chunks.length, vs: ball.vs,
        done: run ? run.done.length : 0, doneIds: run ? run.done.map(function (i) { return i.id; }) : [], itemIds: run ? run.items.map(function (i) { return i.id; }) : [], total: run ? run.total : 0, right: run ? run.right : 0, miss: run ? run.miss : 0,
        score: run ? run.score : 0, time: run ? run.time : 0, falls: falls, theme: themeNow, gates: T.gates.length,
        armed: !!nextArmedGate(), goalS: T.goalS, sync: sync.state, pending: pending.length, players: store.players.length, board: course ? (store.boards[course.id] || []).length : 0 };
    },
    start: function (i) { startCourse(i); },
    courses: function () { return COURSES.map(function (c) { return c.id; }); }
  };
})();
