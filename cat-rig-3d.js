/**
 * NabaCat3D — Full 93-Bone Articulated Skinned 3D Domestic Cat Engine
 *
 * Uses the optimized CC BY 4.0 rigged domestic cat (assets/cat_rigged_3d.glb):
 * - 93 skeletal joints: Root/Spine1-3/Chest/Neck1-2/Head/Jaw/Tongue1-5/Lips/Eyelids/Eyes/Ears/Tail(6)/4 Legs(IK)
 * - True 2-bone analytic quadruped IK (never stretches/scales leg bones)
 * - Zero-foot-sliding 4-beat gait driven by world displacement
 * - Warm golden-ginger tabby coat shader (preserves eyes, pink nose/mouth/tongue) + Bengal toggle
 * - Procedural 3D knitted pink scarf + 3D crown/bow/hat parented to Head_M + 3D strawberry cake slice
 * - Real earshot cat/purr & cat/meow audio with safe positive-envelope Web Audio fallback
 * - Frame-rate independent (dt <= 0.05), IntersectionObserver & visibilitychange pause, 0 rAF DOM reflow
 */
import { THREE, GLTFLoader, RoomEnvironment } from './assets/vendor/three-cat-runtime.min.js';

const TAU = Math.PI * 2;
const MODEL_SCALE = 0.72;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const smoothstep = (x) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (cur, target, rate, dt) => lerp(cur, target, 1 - Math.exp(-rate * dt));

/** Four-beat feline walk: hind-left -> fore-left -> hind-right -> fore-right (overlap >= 2 paws). */
function pawCycle(phase) {
  const p = ((phase % 1) + 1) % 1;
  const support = 0.72;
  if (p < support) return { z: 0.105 - (0.21 * p) / support, lift: 0, stance: true };
  const k = (p - support) / (1 - support);
  return { z: -0.105 + 0.21 * smoothstep(k), lift: 0.056 * Math.sin(Math.PI * k), stance: false };
}

// Calibrated rest-relative translation deltas extracted directly from the GLB's Google AR rig tracks
const FACE_DELTAS = {
  // Open mouth (weight 0..1.5)
  Jaw_M:      new THREE.Vector3(-0.0019, -0.0040,  0.0),
  LipDn_M_M:  new THREE.Vector3(-0.0211, -0.0031,  0.0),
  LipDn1_R_L: new THREE.Vector3(-0.0182, -0.0033,  0.0),
  LipDn1_R_R: new THREE.Vector3(-0.0178, -0.0035,  0.0),
  LipDn2_R_L: new THREE.Vector3(-0.0158, -0.0035,  0.0),
  LipDn2_R_R: new THREE.Vector3(-0.0158, -0.0035,  0.0),
  LipDn3_R_L: new THREE.Vector3(-0.0138, -0.0031,  0.0),
  LipDn3_R_R: new THREE.Vector3(-0.0138, -0.0031,  0.0),
  LipUp_M_M:  new THREE.Vector3( 0.0018, -0.0003,  0.0),
  LipUp1_R_L: new THREE.Vector3( 0.0016,  0.0002,  0.0),
  LipUp1_R_R: new THREE.Vector3( 0.0016,  0.0002,  0.0),
  LipUp2_R_L: new THREE.Vector3( 0.0016, -0.0002,  0.0),
  LipUp2_R_R: new THREE.Vector3( 0.0016, -0.0002,  0.0),
  LipUp3_R_L: new THREE.Vector3( 0.0038, -0.0002,  0.0),
  LipUp3_R_R: new THREE.Vector3( 0.0042, -0.0002,  0.0),
  // Eyelids (weight 0..1.25)
  EyeLidUp1_R_L: new THREE.Vector3(-0.0044, 0.0009, -0.0005),
  EyeLidUp1_R_R: new THREE.Vector3(-0.0042, 0.0009, -0.0005),
  EyeLidUp2_R_L: new THREE.Vector3(-0.0036, 0.0034, -0.0004),
  EyeLidUp2_R_R: new THREE.Vector3(-0.0034, 0.0033, -0.0004),
  EyeLidDn1_R_L: new THREE.Vector3( 0.0058, 0.0034,  0.0),
  EyeLidDn1_R_R: new THREE.Vector3( 0.0058, 0.0034,  0.0),
  EyeLidDn2_R_L: new THREE.Vector3( 0.0112, 0.0028,  0.0004),
  EyeLidDn2_R_R: new THREE.Vector3( 0.0116, 0.0026,  0.0004)
};

class CatAudio3D {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.buffers = { purr: null, meow: null };
    this.loading = { purr: false, meow: false };
    this.failed = { purr: false, meow: false };
    this.purrNodes = null;
    this.purrTimer = null;
    this._onVis = () => {
      if (document.hidden) {
        this.stopPurr(0.08);
        if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', this._onVis);
  }

  ensureCtx() {
    if (this.muted) return null;
    try {
      if (!this.ctx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        this.ctx = new Ctx();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    } catch {
      return null;
    }
  }

  _ensureBuffer(key, urls, ctx) {
    if (this.buffers[key] || this.loading[key] || this.failed[key] || !ctx) return;
    this.loading[key] = true;
    (async () => {
      for (const u of urls) {
        try {
          const r = await fetch(u);
          if (!r.ok) continue;
          const ab = await r.arrayBuffer();
          this.buffers[key] = await ctx.decodeAudioData(ab);
          this.loading[key] = false;
          return;
        } catch {
          // Try next codec fallback
        }
      }
      this.failed[key] = true;
      this.loading[key] = false;
    })();
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.muted) this.stopPurr(0.06);
  }

  preload() {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    this._ensureBuffer('purr', ['assets/cat_purr.ogg', 'assets/cat_purr.mp3'], ctx);
    this._ensureBuffer('meow', ['assets/cat_meow.ogg', 'assets/cat_meow.mp3'], ctx);
  }

  startPurr(durationMs = 2400) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    this._ensureBuffer('purr', ['assets/cat_purr.ogg', 'assets/cat_purr.mp3'], ctx);
    if (this.purrTimer) clearTimeout(this.purrTimer);
    if (this.purrNodes) {
      this.purrTimer = setTimeout(() => this.stopPurr(0.35), durationMs);
      return;
    }
    if (this.buffers.purr) {
      try {
        const now = ctx.currentTime;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.55, now + 0.22);
        const src = ctx.createBufferSource();
        src.buffer = this.buffers.purr;
        src.loop = true;
        src.connect(g);
        g.connect(ctx.destination);
        src.start(now);
        this.purrNodes = { master: g, sources: [src] };
        this.purrTimer = setTimeout(() => this.stopPurr(0.35), durationMs);
        return;
      } catch {}
    }
    // Positive-envelope multi-formant fallback for smartphone speakers
    try {
      const now = ctx.currentTime;
      const master = ctx.createGain();
      master.gain.setValueAtTime(0.0001, now);
      master.gain.linearRampToValueAtTime(0.12, now + 0.22);
      const ampMod = ctx.createGain();
      ampMod.gain.setValueAtTime(0, now);
      const dc = ctx.createConstantSource();
      dc.offset.setValueAtTime(0.62, now);
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(24.5, now);
      const depth = ctx.createGain();
      depth.gain.setValueAtTime(0.28, now);
      dc.connect(ampMod.gain);
      lfo.connect(depth);
      depth.connect(ampMod.gain);
      const oscs = [[26, 0.38, 'sine'], [52, 0.26, 'triangle'], [104, 0.20, 'sine'], [156, 0.12, 'sine']].map(([f, lv, tp]) => {
        const o = ctx.createOscillator();
        o.type = tp;
        o.frequency.setValueAtTime(f, now);
        const og = ctx.createGain();
        og.gain.setValueAtTime(lv, now);
        o.connect(og); og.connect(ampMod);
        return o;
      });
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(440, now);
      ampMod.connect(lp); lp.connect(master); master.connect(ctx.destination);
      const sources = [dc, lfo, ...oscs];
      sources.forEach((s) => s.start(now));
      this.purrNodes = { master, sources };
      this.purrTimer = setTimeout(() => this.stopPurr(0.35), durationMs);
    } catch {}
  }

  stopPurr(fadeSec = 0.3) {
    if (this.purrTimer) { clearTimeout(this.purrTimer); this.purrTimer = null; }
    const n = this.purrNodes;
    if (!n || !this.ctx) return;
    this.purrNodes = null;
    try {
      const now = this.ctx.currentTime;
      n.master.gain.cancelScheduledValues(now);
      n.master.gain.setValueAtTime(Math.max(0.0001, n.master.gain.value), now);
      n.master.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
      const stopAt = now + fadeSec + 0.05;
      n.sources.forEach((s) => { try { s.stop(stopAt); } catch {} });
    } catch {}
  }

  playMeow() {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    this._ensureBuffer('meow', ['assets/cat_meow.ogg', 'assets/cat_meow.mp3'], ctx);
    if (this.buffers.meow) {
      try {
        const now = ctx.currentTime;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.58, now);
        const src = ctx.createBufferSource();
        src.buffer = this.buffers.meow;
        src.playbackRate.setValueAtTime(0.96 + Math.random() * 0.08, now);
        src.connect(g); g.connect(ctx.destination);
        src.start(now);
        return;
      } catch {}
    }
    // Gentle vocal-formant meow fallback
    try {
      const now = ctx.currentTime;
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(520, now);
      o.frequency.exponentialRampToValueAtTime(760, now + 0.16);
      o.frequency.exponentialRampToValueAtTime(490, now + 0.56);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(920, now);
      bp.frequency.exponentialRampToValueAtTime(1450, now + 0.18);
      bp.frequency.exponentialRampToValueAtTime(780, now + 0.56);
      bp.Q.setValueAtTime(2.4, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
      o.connect(bp); bp.connect(g); g.connect(ctx.destination);
      o.start(now); o.stop(now + 0.62);
    } catch {}
  }

  playChime(notes = [523.25, 659.25, 783.99], vol = 0.04) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const jit = 0.97 + Math.random() * 0.06;
    notes.forEach((f, i) => {
      const now = ctx.currentTime + i * 0.065;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f * jit, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
      o.connect(g); g.connect(ctx.destination);
      o.start(now); o.stop(now + 0.35);
    });
  }

  dispose() {
    this.stopPurr(0.05);
    document.removeEventListener('visibilitychange', this._onVis);
    if (this.ctx) { this.ctx.close().catch(() => {}); this.ctx = null; }
  }
}

// ---- Procedural 3D Props (Knit Textures, Scarf, Crown, Bow, Party Hat, Strawberry Cake Slice) ----
function makeKnitTextures() {
  const cBump = document.createElement('canvas');
  cBump.width = 128; cBump.height = 128;
  const bCtx = cBump.getContext('2d');
  bCtx.fillStyle = '#5f5f5f';
  bCtx.fillRect(0, 0, 128, 128);

  const cMap = document.createElement('canvas');
  cMap.width = 128; cMap.height = 128;
  const mCtx = cMap.getContext('2d');
  mCtx.fillStyle = '#b95871';
  mCtx.fillRect(0, 0, 128, 128);

  // Ribbed stripes + chunky V-stitch wool rows
  for (let y = 0; y < 128; y += 10) {
    const stripe = (Math.floor(y / 20) % 2) === 0;
    for (let x = 0; x < 128; x += 8) {
      bCtx.strokeStyle = '#efefef';
      bCtx.lineWidth = 2.6;
      bCtx.beginPath();
      bCtx.moveTo(x + 1, y + 1);
      bCtx.lineTo(x + 4, y + 8);
      bCtx.lineTo(x + 7, y + 1);
      bCtx.stroke();
      bCtx.strokeStyle = '#2a2a2a';
      bCtx.lineWidth = 1.4;
      bCtx.beginPath();
      bCtx.moveTo(x + 4, y + 8);
      bCtx.lineTo(x + 4, y + 10);
      bCtx.stroke();

      mCtx.strokeStyle = stripe ? '#e39bae' : '#cf7088';
      mCtx.lineWidth = 2.5;
      mCtx.beginPath();
      mCtx.moveTo(x + 1, y + 1);
      mCtx.lineTo(x + 4, y + 8);
      mCtx.lineTo(x + 7, y + 1);
      mCtx.stroke();
      mCtx.strokeStyle = '#8b3e52';
      mCtx.lineWidth = 1.2;
      mCtx.beginPath();
      mCtx.moveTo(x + 4, y + 8);
      mCtx.lineTo(x + 4, y + 10);
      mCtx.stroke();
    }
  }
  const map = new THREE.CanvasTexture(cMap);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(8, 2);

  const bump = new THREE.CanvasTexture(cBump);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(8, 2);
  return { map, bump };
}

function makeStrawberryTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, '#dc3c4c');
  g.addColorStop(0.75, '#b82233');
  g.addColorStop(1, '#8c1724');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#f2cb6c';
  for (let row = 0; row < 6; row++) {
    const off = (row % 2) * 5;
    for (let col = 0; col < 6; col++) {
      ctx.beginPath();
      ctx.ellipse(col * 11 + off + 2, row * 9 + 10, 0.9, 1.6, 0, 0, TAU);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildScarfProp() {
  const group = new THREE.Group();
  const { map, bump } = makeKnitTextures();
  const yarnMat = new THREE.MeshStandardMaterial({
    map,
    color: 0xffffff,
    roughness: 0.95,
    metalness: 0.0,
    bumpMap: bump,
    bumpScale: 0.0045
  });
  const tailMat = yarnMat.clone();
  tailMat.map = map.clone();
  tailMat.map.repeat.set(2, 3);
  tailMat.map.needsUpdate = true;
  tailMat.bumpMap = bump.clone();
  tailMat.bumpMap.repeat.set(2, 3);
  tailMat.bumpMap.needsUpdate = true;

  // Snug world-meter collar hugging cat neck (clears chest ruff cleanly!)
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.0115, 18, 44), yarnMat);
  collar.rotation.x = Math.PI / 2;
  collar.scale.set(0.96, 1.12, 1.0);
  collar.castShadow = true;
  collar.receiveShadow = true;
  group.add(collar);

  // Soft cream inner wrap stripe for boutique hand-knit look
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xf4e3e7, roughness: 0.96 });
  const trimRing = new THREE.Mesh(new THREE.TorusGeometry(0.0585, 0.0032, 10, 44), bandMat);
  trimRing.rotation.x = Math.PI / 2;
  trimRing.scale.set(0.96, 1.12, 1.0);
  trimRing.position.set(0, -0.006, 0);
  group.add(trimRing);

  // Cozy small knot under chin/throat
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.0135, 14, 12), yarnMat);
  knot.scale.set(1.15, 0.88, 0.82);
  knot.position.set(0.014, -0.015, 0.060);
  knot.castShadow = true;
  group.add(knot);

  // Hanging articulated short knitted scarf tail over chest
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0.014, -0.018, 0.064);
  const tailGeo = new THREE.BoxGeometry(0.026, 0.068, 0.007);
  const tailMesh = new THREE.Mesh(tailGeo, tailMat);
  tailMesh.position.set(0, -0.032, 0.003);
  tailMesh.rotation.x = -0.28;
  tailMesh.castShadow = true;
  tailPivot.add(tailMesh);

  // Little cream tassels along bottom hem
  const fringeMat = new THREE.MeshStandardMaterial({ color: 0xf6e6e8, roughness: 0.92 });
  for (let i = -2; i <= 2; i++) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.0017, 0.0014, 0.014, 6), fringeMat);
    t.position.set(i * 0.0052, -0.069, 0.009);
    tailPivot.add(t);
  }
  group.add(tailPivot);
  return { group, tailPivot };
}

function buildCrownProp() {
  const g = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xdcb054, metalness: 0.86, roughness: 0.22 });
  const pearlMat = new THREE.MeshStandardMaterial({ color: 0xfff8f0, roughness: 0.18, metalness: 0.08 });
  const rubyMat = new THREE.MeshPhysicalMaterial({ color: 0xc93f5d, roughness: 0.14, metalness: 0.1, clearcoat: 0.8 });

  // Delicate royal mini-crown sized strictly to sit between cat's ears (earDist ≈ 0.093 m)
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0038, 12, 32), goldMat);
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.0035;
  band.castShadow = true;
  g.add(band);

  const innerBase = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.006, 20), new THREE.MeshStandardMaterial({ color: 0x7a2138, roughness: 0.8 }));
  innerBase.position.y = 0.004;
  g.add(innerBase);

  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * TAU;
    const h = i === 0 ? 0.026 : 0.019;
    const tine = new THREE.Mesh(new THREE.ConeGeometry(0.0068, h, 4), goldMat);
    tine.position.set(Math.sin(ang) * 0.023, 0.006 + h * 0.45, Math.cos(ang) * 0.023);
    tine.rotation.y = ang;
    tine.castShadow = true;
    g.add(tine);

    const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.0032, 10, 8), pearlMat);
    pearl.position.set(Math.sin(ang) * 0.0235, 0.006 + h * 0.92, Math.cos(ang) * 0.0235);
    g.add(pearl);
  }
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.0046, 0), rubyMat);
  gem.position.set(0, 0.006, 0.0275);
  g.add(gem);
  return g;
}

function buildBowProp() {
  const g = new THREE.Group();
  const satin = new THREE.MeshPhysicalMaterial({ color: 0xd46b86, roughness: 0.40, metalness: 0.08, sheen: 0.65, sheenColor: new THREE.Color(0xffcbd6) });
  for (const s of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.SphereGeometry(0.0165, 16, 12), satin);
    loop.scale.set(1.25, 0.72, 0.56);
    loop.position.set(s * 0.018, 0.010, 0.002);
    loop.rotation.z = s * -0.25;
    loop.castShadow = true;
    g.add(loop);

    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.024, 0.0035), satin);
    rib.position.set(s * 0.009, -0.004, 0.005);
    rib.rotation.z = s * 0.35;
    g.add(rib);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.0082, 14, 10), satin);
  knot.position.set(0, 0.009, 0.006);
  knot.scale.set(0.95, 1.0, 0.78);
  g.add(knot);
  g.position.set(0.021, 0.002, 0.008);
  g.rotation.z = -0.26;
  return g;
}

function buildHatProp() {
  const g = new THREE.Group();
  const velvet = new THREE.MeshPhysicalMaterial({ color: 0x7c2940, roughness: 0.76, sheen: 0.8, sheenColor: new THREE.Color(0xc96a7b) });
  const gold = new THREE.MeshStandardMaterial({ color: 0xdcb054, metalness: 0.82, roughness: 0.25 });
  const pomMat = new THREE.MeshStandardMaterial({ color: 0xfbf4e8, roughness: 0.96 });

  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.030, 0.092, 24), velvet);
  cone.position.y = 0.046;
  cone.castShadow = true;
  g.add(cone);

  const trim = new THREE.Mesh(new THREE.TorusGeometry(0.030, 0.0048, 12, 28), gold);
  trim.rotation.x = Math.PI / 2;
  trim.position.y = 0.003;
  g.add(trim);

  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.010, 14, 12), pomMat);
  pom.position.y = 0.095;
  pom.castShadow = true;
  g.add(pom);
  g.rotation.z = -0.14;
  return g;
}

function buildCakeSliceProp() {
  const g = new THREE.Group();
  const porcelain = new THREE.MeshPhysicalMaterial({ color: 0xfbf7f2, roughness: 0.16, clearcoat: 0.75 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd4a359, metalness: 0.85, roughness: 0.25 });
  const sponge = new THREE.MeshStandardMaterial({ color: 0xf0d2a8, roughness: 0.86 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xfff8f0, roughness: 0.65 });
  const glaze = new THREE.MeshPhysicalMaterial({ color: 0xe3889e, roughness: 0.26, clearcoat: 0.5 });
  const berryMat = new THREE.MeshPhysicalMaterial({ map: makeStrawberryTexture(), roughness: 0.28, clearcoat: 0.55 });
  const leaf = new THREE.MeshStandardMaterial({ color: 0x3b6e49, roughness: 0.68, side: THREE.DoubleSide });

  // Porcelain saucer with thin gold rim
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.088, 0.014, 32), porcelain);
  plate.position.y = 0.007;
  plate.receiveShadow = true;
  plate.castShadow = true;
  g.add(plate);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.117, 0.003, 8, 36), gold);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.014;
  g.add(rim);

  // Wedge slice shape
  const shape = new THREE.Shape();
  shape.moveTo(-0.048, -0.055);
  shape.lineTo( 0.048, -0.055);
  shape.lineTo( 0.0,    0.058);
  shape.closePath();

  const mkLayer = (y, h, mat) => {
    const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(0, y, 0.005);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  };
  mkLayer(0.014, 0.022, sponge);
  mkLayer(0.036, 0.010, cream);
  mkLayer(0.046, 0.022, sponge);
  mkLayer(0.068, 0.012, glaze);

  // Plump rounded strawberries with seeds & 5-petal star calyx seated INTO the glaze
  const bPts = [
    new THREE.Vector2(0.001, 0.000),
    new THREE.Vector2(0.006, 0.002),
    new THREE.Vector2(0.012, 0.009),
    new THREE.Vector2(0.014, 0.016),
    new THREE.Vector2(0.011, 0.023),
    new THREE.Vector2(0.005, 0.026),
    new THREE.Vector2(0.000, 0.0265)
  ];
  const berryGeo = new THREE.LatheGeometry(bPts, 18);
  [[-0.019, -0.022], [0.019, -0.019]].forEach(([sx, sz], i) => {
    const bg = new THREE.Group();
    bg.position.set(sx, 0.077, sz);
    bg.rotation.z = i ? -0.18 : 0.16;
    bg.rotation.x = i ? 0.12 : -0.08;
    const b = new THREE.Mesh(berryGeo, berryMat);
    b.castShadow = true;
    bg.add(b);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU;
      const lf = new THREE.Mesh(new THREE.ConeGeometry(0.0038, 0.011, 3), leaf);
      lf.position.set(Math.sin(a) * 0.0045, 0.0255, Math.cos(a) * 0.0045);
      lf.rotation.z = -Math.sin(a) * 1.15;
      lf.rotation.x = Math.cos(a) * 1.15;
      bg.add(lf);
    }
    g.add(bg);
  });

  // Soft two-tier whipped cream rosette on back edge
  const swirl1 = new THREE.Mesh(new THREE.SphereGeometry(0.017, 14, 10), cream);
  swirl1.position.set(0, 0.084, -0.036);
  swirl1.scale.set(1.05, 0.65, 1.05);
  g.add(swirl1);
  const swirl2 = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.016, 12), cream);
  swirl2.position.set(0, 0.094, -0.036);
  g.add(swirl2);

  return g;
}

export function createNabaCat3D(opts = {}) {
  const mount = opts.mount;
  const modelUrl = opts.modelUrl || 'assets/cat_rigged_3d.glb';
  const onStateChange = opts.onStateChange || (() => {});
  const onFpsSample = opts.onFpsSample || (() => {});
  const onLoadProgress = opts.onLoadProgress || (() => {});
  const audio = new CatAudio3D();

  // ---- Renderer & Scene ----
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;z-index:20;touch-action:none;';
  mount.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.62;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 30);

  // Warm 3-point candlelight rig
  const keyLight = new THREE.DirectionalLight(0xffe4bc, 2.35);
  keyLight.position.set(1.6, 3.2, 2.4);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 10;
  keyLight.shadow.camera.left = -1.4;
  keyLight.shadow.camera.right = 1.4;
  keyLight.shadow.camera.top = 1.4;
  keyLight.shadow.camera.bottom = -1.4;
  keyLight.shadow.normalBias = 0.015;
  keyLight.shadow.bias = -0.0002;
  scene.add(keyLight);

  const candleFill = new THREE.PointLight(0xffb570, 1.45, 6, 2);
  candleFill.position.set(-1.1, 0.9, 1.4);
  scene.add(candleFill);

  const rimLight = new THREE.DirectionalLight(0xa3c8ff, 0.98);
  rimLight.position.set(-2.0, 2.1, -2.2);
  scene.add(rimLight);

  const hemiLight = new THREE.HemisphereLight(0xfff1dc, 0x3b2c33, 0.45);
  scene.add(hemiLight);

  // Shadow catcher grounds the 3D cat naturally over any 2D scene backdrop
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(6, 6),
    new THREE.ShadowMaterial({ opacity: 0.36 })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.receiveShadow = true;
  scene.add(shadowPlane);

  // Root transform moves across floor (y = 0)
  const catRoot = new THREE.Group();
  scene.add(catRoot);

  const visual = new THREE.Group();
  visual.scale.setScalar(MODEL_SCALE);
  catRoot.add(visual);

  // 3D strawberry cake slice in cat root space right in front of muzzle during EAT
  const cakeGroup = buildCakeSliceProp();
  cakeGroup.position.set(0, 0, 0.35);
  cakeGroup.scale.setScalar(0.001);
  cakeGroup.visible = false;
  catRoot.add(cakeGroup);

  // FX layer (soft floating SVG hearts, Zzz, stardust sparkles)
  const fxLayer = document.createElement('div');
  fxLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:48;overflow:hidden;';
  mount.appendChild(fxLayer);

  // Speech bubble directly inside mount (escapes WebGL stacking, respects SafeZone)
  const elSpeech = document.createElement('div');
  elSpeech.className = 'k-speech';
  mount.appendChild(elSpeech);

  // Discrete state live region (never per-frame FPS!)
  const elSr = document.createElement('div');
  elSr.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;';
  elSr.setAttribute('aria-live', 'polite');
  mount.appendChild(elSr);

  // ---- Rig State & Runtime Variables ----
  let disposed = false;
  let loaded = false;
  let coatMode = 'ginger';
  let coatUniform = { value: 1.0 };
  let scarfEnabled = true;
  let accessory = 'crown';

  const bonesByName = new Map();
  let rest = [];
  let chains = [];
  let tailBones = [];
  let rootBone, neckBone, neck2Bone, skullBone, jawBone;
  let headMount, scarfMount, scarfTailPivot;
  let accMeshes = {};
  let headRestYawOffset = 0; // Measured dynamically from eyeMid - headPos!
  let earPitchAxis = V(1, 0, 0);
  const prevPose = new Map();

  // FSM & motion variables
  const STATES_SR = {
    IDLE: 'القطة واقفة في وضع السكون',
    WALK: 'القطة تمشي بخطوات رباعية حقيقية',
    EAT: 'القطة تأكل قطعة الكيك وتحرك فكها ولسانها',
    SLEEP: 'القطة ملتفة وتنام بهدوء وأعينها مغلقة',
    LIE_DOWN: 'القطة مستلقية براحة وتراقب المكان',
    STRETCH: 'القطة تتمدد وتتثاءب',
    SIT: 'القطة جالسة برشاقة',
    GROOM: 'القطة تجلس وتنظف كفها بلسانها',
    PETTING: 'القطة تستمتع بمسح الرأس وتخرخر',
    MEOW: 'القطة تموء وتقفز بدهشة لطيفة',
    JUMP_ARC: 'القطة تقفز بقوس جاذبية',
    DANCE: 'القطة ترقص فرحاً',
    WIND_BLOWN: 'القطة تقاوم نفخة الريح',
    JEALOUS: 'القطة غيورة بلطف وتدير نظرها',
    DRAGGED: 'القطة محمولة وقيد السحب'
  };

  let state = 'IDLE';
  let stateTime = 0;
  let clock = 0;
  let phase = 0;
  let targetPos = new THREE.Vector3(0, 0, 0);
  let targetYaw = 0.0;
  let walkSpeed = 0.58;
  let butterflyMode = false;

  // Jump / drag physics
  let jumpY = 0;
  let jumpArc = { active: false, t: 0, dur: 0.68, sx: 0, sz: 0, ex: 0, ez: 0, peak: 0.42, onLand: null };
  let draggingCat = false;
  let dragVelX = 0, dragVelY = 0;

  // Smooth blend weights for seamless transitions across all 15 states
  const w = {
    walk: 0, eat: 0, sleep: 0, lie: 0, stretch: 0, sit: 0,
    groom: 0, pet: 0, meow: 0, jump: 0, dance: 0, wind: 0, jealous: 0, drag: 0,
    cake: 0
  };
  let curMouthOpen = 0;
  let curTongueOut = 0;
  let curEyeClose = 0;
  let curHappy = 0;
  let curGrumpy = 0;

  // Blink / ear twitch / gaze timers
  let nextBlinkAt = 2.6 + Math.random() * 2.2;
  let blinkProg = -1;
  let nextTwitchAt = 3.4 + Math.random() * 3.0;
  let twitchProg = -1;
  let gazeTarget = new THREE.Vector2(0, 0); // normalized -1..1
  let curGaze = new THREE.Vector2(0, 0);
  let fxCd = 0;
  const particles = [];

  // Camera spherical orbit presets
  const CAM_PRESETS = {
    hero: { azim: 0.68, elev: 0.22, dist: 1.72, lookY: 0.28, trackHead: 0.0 },
    face: { azim: 0.48, elev: 0.07, dist: 1.04, lookY: 0.23, trackHead: 0.68 },
    side: { azim: 1.50, elev: 0.14, dist: 2.22, lookY: 0.25, trackHead: 0.0 }
  };
  let camPreset = 'hero';
  let camAzimTarget = CAM_PRESETS.hero.azim;
  let camElevTarget = CAM_PRESETS.hero.elev;
  let camDistTarget = CAM_PRESETS.hero.dist;
  let camAzim = camAzimTarget, camElev = camElevTarget, camDist = camDistTarget;
  const camLook = new THREE.Vector3(0, 0.26, 0);

  // SafeZones & speech bubble
  let safeZones = [];
  let speechTimer = null;
  let speechVisible = false;
  let speechW = 160, speechH = 38;
  let mountRect = mount.getBoundingClientRect();

  // Reduced motion
  const rmMql = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reducedMotion = !!(rmMql && rmMql.matches);
  const onRmChange = (e) => { reducedMotion = !!e.matches; };
  if (rmMql && rmMql.addEventListener) rmMql.addEventListener('change', onRmChange);

  // ---- Bone Transform Helpers (Visual-Space Consistent!) ----
  const boneByPrefix = (prefix) => {
    for (const [k, b] of bonesByName) if (k.startsWith(prefix)) return b;
    return null;
  };
  const vPoint = (obj) => visual.worldToLocal(obj.getWorldPosition(V()));
  const setVPoint = (obj, p) => {
    obj.position.copy(obj.parent.worldToLocal(visual.localToWorld(p.clone())));
    obj.updateMatrixWorld(true);
  };
  const turnVisual = (b, rx, ry = 0, rz = 0) => {
    if (!b) return;
    b.updateWorldMatrix(true, false);
    const axes = visual.getWorldQuaternion(new THREE.Quaternion());
    const delta = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
    delta.premultiply(axes).multiply(axes.clone().invert());
    const world = b.getWorldQuaternion(new THREE.Quaternion()).premultiply(delta);
    b.quaternion.copy(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));
    b.updateMatrixWorld(true);
  };
  const turnLocalHeading = (b, pitch, yaw = 0, roll = 0, headingYaw = 0) => {
    if (!b) return;
    b.updateWorldMatrix(true, false);
    const axes = visual.getWorldQuaternion(new THREE.Quaternion())
      .multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), headingYaw));
    const delta = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
    delta.premultiply(axes).multiply(axes.clone().invert());
    const world = b.getWorldQuaternion(new THREE.Quaternion()).premultiply(delta);
    b.quaternion.copy(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));
    b.updateMatrixWorld(true);
  };
  const aimBone = (b, child, targetWorld) => {
    const origin = b.getWorldPosition(V());
    const from = child.getWorldPosition(V()).sub(origin).normalize();
    const to = targetWorld.clone().sub(origin).normalize();
    if (from.lengthSq() < 1e-6 || to.lengthSq() < 1e-6) return;
    const q = new THREE.Quaternion().setFromUnitVectors(from, to).multiply(b.getWorldQuaternion(new THREE.Quaternion()));
    b.quaternion.copy(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q));
    b.updateMatrixWorld(true);
  };
  const solveLegIK = (leg, toeTarget, foldAmt = 0) => {
    const fLen = leg.footOffset.length();
    const foldedOffset = leg.hind
      ? V(0, -0.022, fLen)
      : V(0, -0.022, fLen);
    const footOffset = leg.footOffset.clone().lerp(foldedOffset, clamp(foldAmt, 0, 1)).normalize().multiplyScalar(fLen);
    const targetWorld = visual.localToWorld(toeTarget.clone().sub(footOffset));
    const a = leg.upper.getWorldPosition(V());
    const b = leg.knee.getWorldPosition(V());
    const c = leg.ankle.getWorldPosition(V());
    const l1 = a.distanceTo(b);
    const l2 = b.distanceTo(c);
    const dir = targetWorld.clone().sub(a);
    const d = clamp(dir.length(), Math.abs(l1 - l2) + 0.0005, l1 + l2 - 0.0005);
    dir.normalize();
    const pole = V(leg.side * 0.12, 0, leg.hind ? 1 : -1).transformDirection(visual.matrixWorld);
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const bend = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    const joint = a.clone().addScaledVector(dir, along).addScaledVector(pole, bend);
    aimBone(leg.upper, leg.knee, joint);
    aimBone(leg.knee, leg.ankle, a.clone().addScaledVector(dir, d));
    const footTurn = new THREE.Quaternion().setFromUnitVectors(leg.footOffset.clone().normalize(), footOffset.clone().normalize());
    const q = visual.getWorldQuaternion(new THREE.Quaternion()).multiply(footTurn).multiply(leg.footQ);
    leg.ankle.quaternion.copy(leg.ankle.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q));
    leg.ankle.updateMatrixWorld(true);
  };

  // ---- Load GLB Model & Build Anatomical Mounts ----
  const loader = new GLTFLoader();
  const ready = loader.loadAsync(modelUrl, (evt) => {
    if (evt.total > 0) onLoadProgress(evt.loaded / evt.total);
  }).then((gltf) => {
    if (disposed) return;
    const model = gltf.scene;
    visual.add(model);

    model.traverse((o) => {
      if (o.isBone) bonesByName.set(o.name, o);
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false; // Essential: crouched/sleeping/jumping skinned mesh never culled!
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const mat of mats) {
        mat.metalness = 0.0;
        mat.roughness = 0.88;
        if (mat.map) {
          mat.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        }
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.uCoatGinger = coatUniform;
          shader.fragmentShader = 'uniform float uCoatGinger;\n' + shader.fragmentShader;
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            vec3 rawCol = diffuseColor.rgb;
            float lum = dot(rawCol, vec3(0.2126, 0.7152, 0.0722));
            // Keep eyes (green/yellow/teal irises) and pink nose/mouth/tongue untouched
            float eyeMask = smoothstep(0.02, 0.09, rawCol.g - rawCol.r * 0.96) * smoothstep(0.02, 0.14, rawCol.g - rawCol.b);
            float pinkMask = smoothstep(0.09, 0.22, rawCol.r - rawCol.g) * smoothstep(0.06, 0.18, rawCol.r - rawCol.b);
            float preserve = clamp(max(eyeMask, pinkMask), 0.0, 1.0);
            // Warm golden-ginger-cream tabby palette preserving every original stripe & fur shadow
            vec3 ginger = vec3(
              pow(max(lum, 0.0001), 0.82) * 1.18 + 0.12,
              pow(max(lum, 0.0001), 0.96) * 0.75 + 0.05,
              pow(max(lum, 0.0001), 1.24) * 0.36 + 0.02
            );
            // Extra creamy warmth on pale belly/muzzle areas
            float belly = smoothstep(0.35, 0.75, lum);
            ginger = mix(ginger, vec3(0.95, 0.84, 0.69), belly * 0.42);
            vec3 targetFur = mix(rawCol, clamp(ginger, 0.0, 1.0), uCoatGinger * (1.0 - preserve));
            diffuseColor.rgb = targetFur;`
          );
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <dithering_fragment>',
            `// Soft warm velvet Fresnel sheen under candlelight
            vec3 vN = normalize(normal);
            vec3 vV = normalize(vViewPosition);
            float rimF = pow(1.0 - max(dot(vN, vV), 0.0), 3.0);
            gl_FragColor.rgb += rimF * 0.16 * vec3(1.0, 0.84, 0.64);
            #include <dithering_fragment>`
          );
        };
        mat.customProgramCacheKey = () => 'naba-cat-ginger-velvet-v1';
        mat.needsUpdate = true;
      }
    });

    catRoot.updateMatrixWorld(true);

    rootBone = boneByPrefix('Root_M_');
    neckBone = boneByPrefix('Neck_M_');
    neck2Bone = boneByPrefix('Neck1_M_');
    skullBone = boneByPrefix('Head_M_');
    jawBone = boneByPrefix('Jaw_M_');

    // Collect ordered 6-segment tail chain
    tailBones = ['Tail0_M_', 'Tail16_M_', 'Tail17_M_', 'Tail18_M_', 'Tail19_M_', 'Tail20_M_']
      .map(boneByPrefix)
      .filter(Boolean);

    // Save exact rest pose for all 93 bones
    rest = [...bonesByName.values()].map((b) => ({
      bone: b,
      p: b.position.clone(),
      q: b.quaternion.clone(),
      s: b.scale.clone()
    }));

    // Build 4 analytic IK leg chains
    for (const side of [-1, 1]) {
      for (const hind of [false, true]) {
        const sfx = side === -1 ? 'R_' : 'L_';
        const upper = boneByPrefix((hind ? 'Hip_' : 'Shoulder_') + sfx);
        const knee = boneByPrefix((hind ? 'Knee_' : 'Elbow_') + sfx);
        const ankle = boneByPrefix((hind ? 'Ankle_' : 'Wrist_') + sfx);
        const toe = boneByPrefix((hind ? 'Toes1_' : 'Fingers1_') + sfx);
        if (!upper || !knee || !ankle || !toe) continue;
        const home = vPoint(toe);
        // Symmetric grounded stance slightly cleaner than raw asymmetric rest
        home.x = side * (hind ? 0.056 : 0.052);
        home.y = hind ? 0.032 : 0.028;
        home.z = hind ? -0.25 : 0.23;
        chains.push({
          upper, knee, ankle, toe, side, hind, home,
          offset: hind ? (side === 1 ? 0 : 0.5) : (side === 1 ? 0.25 : 0.75),
          footOffset: vPoint(toe).sub(vPoint(ankle)),
          footQ: visual.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(ankle.getWorldQuaternion(new THREE.Quaternion()))
        });
      }
    }

    // Measure exact rest head yaw & build orthonormal crown/ear mount directly inside Head_M
    const earL = boneByPrefix('Ear1_R_L_');
    const earR = boneByPrefix('Ear1_R_R_');
    const eyeL = boneByPrefix('Eye_L_');
    const eyeR = boneByPrefix('Eye_R_');
    const pHead = skullBone.getWorldPosition(V());
    const pEarL = earL.getWorldPosition(V());
    const pEarR = earR.getWorldPosition(V());
    const pEyeL = eyeL.getWorldPosition(V());
    const pEyeR = eyeR.getWorldPosition(V());
    const eyeMid = pEyeL.clone().add(pEyeR).multiplyScalar(0.5);
    const earMid = pEarL.clone().add(pEarR).multiplyScalar(0.5);
    const fwdHead = eyeMid.clone().sub(pHead).normalize();
    headRestYawOffset = Math.atan2(fwdHead.x, fwdHead.z);

    // Orthonormal basis at top of skull: +X toward left ear, +Y straight up from skull, +Z forward between eyes
    const xAxis = pEarL.clone().sub(pEarR).normalize();
    let yAxis = new THREE.Vector3().crossVectors(fwdHead, xAxis).normalize();
    if (yAxis.y < 0) yAxis.negate();
    const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();
    const basisMat = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);

    headMount = new THREE.Group();
    const crownWorldPos = earMid.clone().addScaledVector(yAxis, 0.011).addScaledVector(zAxis, 0.003);
    headMount.position.copy(skullBone.worldToLocal(crownWorldPos));
    const headWorldQ = skullBone.getWorldQuaternion(new THREE.Quaternion());
    headMount.quaternion.copy(headWorldQ.clone().invert().multiply(new THREE.Quaternion().setFromRotationMatrix(basisMat)));
    const headWorldScale = skullBone.getWorldScale(V());
    headMount.scale.set(1 / (headWorldScale.x || 1), 1 / (headWorldScale.y || 1), 1 / (headWorldScale.z || 1));
    skullBone.add(headMount);

    accMeshes = {
      crown: buildCrownProp(),
      bow: buildBowProp(),
      hat: buildHatProp()
    };
    Object.values(accMeshes).forEach((m) => headMount.add(m));
    applyAccessoryVisibility();

    // 3D Knitted Pink Scarf attached to Neck1_M (in exact real world meters)
    const sc = buildScarfProp();
    scarfMount = sc.group;
    scarfTailPivot = sc.tailPivot;
    const pNeck = neckBone.getWorldPosition(V());
    const pNeck1 = neck2Bone.getWorldPosition(V());
    const neckDir = pHead.clone().sub(pNeck).normalize();
    scarfMount.position.copy(neck2Bone.worldToLocal(pNeck1.clone().addScaledVector(neckDir, 0.004)));
    const scarfBasisY = neckDir.clone();
    const scarfBasisX = V(1, 0, 0);
    const scarfBasisZ = new THREE.Vector3().crossVectors(scarfBasisX, scarfBasisY).normalize();
    const realScarfX = new THREE.Vector3().crossVectors(scarfBasisY, scarfBasisZ).normalize();
    const sMat = new THREE.Matrix4().makeBasis(realScarfX, scarfBasisY, scarfBasisZ);
    const n1Q = neck2Bone.getWorldQuaternion(new THREE.Quaternion());
    scarfMount.quaternion.copy(n1Q.clone().invert().multiply(new THREE.Quaternion().setFromRotationMatrix(sMat)));
    const n1Scale = neck2Bone.getWorldScale(V());
    scarfMount.scale.set(1 / (n1Scale.x || 1), 1 / (n1Scale.y || 1), 1 / (n1Scale.z || 1));
    neck2Bone.add(scarfMount);
    scarfMount.visible = scarfEnabled;

    loaded = true;
    onLoadProgress(1);
    announceState('IDLE');
  });

  function applyAccessoryVisibility() {
    Object.entries(accMeshes).forEach(([k, m]) => { m.visible = (k === accessory); });
  }

  function announceState(st) {
    if (STATES_SR[st]) elSr.textContent = STATES_SR[st];
    onStateChange(st);
  }

  // ---- Particles (Hearts / Zzz / Golden Stardust) ----
  function spawnParticle(kind, count = 1, worldPos = null) {
    if (reducedMotion || !loaded) return;
    const wp = worldPos ? worldPos.clone() : skullBone.getWorldPosition(V()).add(V(0, 0.14, 0));
    const proj = wp.project(camera);
    const rw = mountRect.width || 390;
    const rh = mountRect.height || 460;
    const sx = (proj.x * 0.5 + 0.5) * rw;
    const sy = (-proj.y * 0.5 + 0.5) * rh;
    for (let i = 0; i < count; i++) {
      const el = document.createElement('div');
      el.style.cssText = 'position:absolute;left:0;top:0;will-change:transform,opacity;pointer-events:none;';
      if (kind === 'heart') {
        const sz = 14 + Math.random() * 8;
        el.innerHTML = `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24"><path d="M12 21s-7-4.5-9.2-9C1.1 8.5 3.3 5 6.8 5c2 0 3.7 1.1 5.2 2.8C13.5 6.1 15.2 5 17.2 5c3.5 0 5.7 3.5 4 7-2.2 4.5-9.2 9-9.2 9z" fill="${i % 2 ? '#e88b9a' : '#d4a359'}" opacity="0.92"/></svg>`;
      } else if (kind === 'zzz') {
        el.textContent = i % 2 ? 'z' : 'Z';
        el.style.cssText += 'color:#f4d8a3;font-size:16px;font-weight:600;text-shadow:0 2px 6px rgba(0,0,0,0.45);';
      } else {
        el.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24"><path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z" fill="#f3d79b"/></svg>`;
      }
      fxLayer.appendChild(el);
      particles.push({
        el,
        x: sx + (Math.random() - 0.5) * 44,
        y: sy + (Math.random() - 0.5) * 20,
        vx: kind === 'star' ? (Math.random() - 0.5) * 90 : (Math.random() - 0.5) * 24,
        vy: kind === 'star' ? -50 - Math.random() * 55 : -36 - Math.random() * 24,
        life: 1,
        decay: kind === 'zzz' ? 0.52 : (kind === 'star' ? 1.4 : 0.72),
        grav: kind === 'star' ? 160 : -10
      });
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= p.decay * dt;
      if (p.life <= 0) {
        p.el.remove();
        particles.splice(i, 1);
        continue;
      }
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const sc = 0.72 + (1 - p.life) * 0.4;
      p.el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) scale(${sc.toFixed(2)})`;
      p.el.style.opacity = Math.max(0, p.life).toFixed(3);
    }
  }

  // ---- Speech Bubble (mounted directly on stage, avoids SafeZones) ----
  function say(text, durationMs = 2800) {
    if (!text) return;
    elSpeech.textContent = text;
    elSpeech.classList.add('visible');
    speechVisible = true;
    const r = elSpeech.getBoundingClientRect();
    speechW = r.width || 160;
    speechH = r.height || 36;
    placeSpeechBubble();
    if (speechTimer) clearTimeout(speechTimer);
    speechTimer = setTimeout(() => {
      elSpeech.classList.remove('visible');
      speechVisible = false;
    }, durationMs);
  }

  function placeSpeechBubble() {
    if (!speechVisible) return;
    const rw = mountRect.width || 390;
    const rh = mountRect.height || 460;
    const minX = 10, maxX = Math.max(10, rw - speechW - 10);
    const minY = 52, maxY = Math.max(52, rh - speechH - 36);
    let anchorX = rw * 0.5, anchorY = rh * 0.25;
    if (loaded && skullBone) {
      const wp = skullBone.getWorldPosition(V()).add(V(0, 0.16, 0));
      const p = wp.project(camera);
      anchorX = (p.x * 0.5 + 0.5) * rw;
      anchorY = (-p.y * 0.5 + 0.5) * rh;
    }
    let bx = clamp(anchorX - speechW * 0.5, minX, maxX);
    let by = clamp(anchorY - speechH - 12, minY, maxY);
    const hits = (x, y) => safeZones.some((z) => x < z.right && x + speechW > z.left && y < z.bottom && y + speechH > z.top);
    if (hits(bx, by)) {
      const z = safeZones.find((zn) => bx < zn.right && bx + speechW > zn.left && by < zn.bottom && by + speechH > zn.top);
      const cands = [
        { x: bx, y: z.top - speechH - 8 },
        { x: bx, y: z.bottom + 8 },
        { x: z.left - speechW - 8, y: by },
        { x: z.right + 8, y: by }
      ];
      const ok = cands.find((c) => c.x >= minX && c.x <= maxX && c.y >= minY && c.y <= maxY && !hits(c.x, c.y));
      if (ok) { bx = ok.x; by = ok.y; }
      else by = clamp(z.bottom + 8, minY, maxY);
    }
    elSpeech.style.transform = `translate3d(${clamp(bx, minX, maxX).toFixed(1)}px, ${clamp(by, minY, maxY).toFixed(1)}px, 0)`;
  }

  // ---- Calibrated Facial Expression Application (Jaw + Lips + Tongue + Eyelids + Eyes) ----
  const zAxisHead = new THREE.Vector3(0, 0, 1);
  function applyFace(openMouth, tongueOut, eyeClose, happySquint, grumpySquint, gazeVec) {
    const o = clamp(openMouth, 0, 1.55);
    const close = clamp(eyeClose, 0, 1.3);
    const happy = clamp(happySquint, 0, 1.0);
    const grumpy = clamp(grumpySquint, 0, 1.0);

    // Jaw + lower lips + subtle upper lip lift (parent-space +Z hinge matching exact Google AR rig!)
    if (o > 0.001) {
      const jawQ = new THREE.Quaternion().setFromAxisAngle(zAxisHead, o * 0.34);
      const jawParts = ['Jaw_M_', 'LipDn_M_M_', 'LipDn1_R_L_', 'LipDn1_R_R_', 'LipDn2_R_L_', 'LipDn2_R_R_', 'LipDn3_R_L_', 'LipDn3_R_R_'];
      for (const prefix of jawParts) {
        const b = boneByPrefix(prefix);
        if (!b) continue;
        const deltaKey = prefix.slice(0, -1);
        if (FACE_DELTAS[deltaKey]) b.position.addScaledVector(FACE_DELTAS[deltaKey], o);
        b.quaternion.premultiply(jawQ);
      }
      ['LipUp_M_M_', 'LipUp1_R_L_', 'LipUp1_R_R_', 'LipUp2_R_L_', 'LipUp2_R_R_', 'LipUp3_R_L_', 'LipUp3_R_R_'].forEach((prefix) => {
        const b = boneByPrefix(prefix);
        const key = prefix.slice(0, -1);
        if (b && FACE_DELTAS[key]) b.position.addScaledVector(FACE_DELTAS[key], o);
      });
    }

    // 5-bone articulated tongue curl (for EAT licking, GROOM paw licking, STRETCH yawn)
    const tOut = clamp(tongueOut, 0, 1.1);
    if (tOut > 0.001) {
      ['Tongue1_M_M_', 'Tongue2_M_M_', 'Tongue3_M_M_', 'Tongue4_M_M_', 'Tongue5_M_M_'].forEach((prefix, i) => {
        const b = boneByPrefix(prefix);
        if (!b) return;
        const curl = (i === 0 ? 0.24 : 0.14 + i * 0.04) * tOut;
        const q = new THREE.Quaternion().setFromAxisAngle(zAxisHead, curl);
        b.quaternion.premultiply(q);
        if (i === 0) b.position.y += 0.006 * tOut;
      });
    }

    // Calibrated eyelids: upper drops, lower rises sharply for smiling squint!
    const upW = clamp(close * 1.18 + grumpy * 0.45 + happy * 0.42, 0, 1.38);
    const dnW = clamp(close * 0.92 + happy * 1.18 + grumpy * 0.25, 0, 1.45);
    ['EyeLidUp1_R_L', 'EyeLidUp1_R_R', 'EyeLidUp2_R_L', 'EyeLidUp2_R_R'].forEach((k) => {
      const b = boneByPrefix(k + '_');
      if (b && FACE_DELTAS[k]) b.position.addScaledVector(FACE_DELTAS[k], upW);
    });
    ['EyeLidDn1_R_L', 'EyeLidDn1_R_R', 'EyeLidDn2_R_L', 'EyeLidDn2_R_R'].forEach((k) => {
      const b = boneByPrefix(k + '_');
      if (b && FACE_DELTAS[k]) b.position.addScaledVector(FACE_DELTAS[k], dnW);
    });

    // Subtle 3D eyeball tracking toward gaze
    ['Eye_L_', 'Eye_R_'].forEach((prefix) => {
      const eye = boneByPrefix(prefix);
      if (eye) turnVisual(eye, gazeVec.y * 0.14, gazeVec.x * 0.22, 0);
    });
  }

  // ---- Main Pose Solver (Called Each Frame) ----
  function updateSkeleton(dt) {
    if (!loaded || disposed) return;
    if (!reducedMotion) clock += dt;
    stateTime += dt;

    // Auto-stop timed one-shot actions
    if (state === 'MEOW' && stateTime > 1.35) setState('IDLE');
    if (state === 'JUMP_ARC' && !jumpArc.active && stateTime > 0.2) setState('IDLE');

    // Walk / Jump root motion (frame-rate independent!)
    let moving = false;
    if (jumpArc.active) {
      jumpArc.t += dt / jumpArc.dur;
      const u = clamp(jumpArc.t, 0, 1);
      catRoot.position.x = lerp(jumpArc.sx, jumpArc.ex, u);
      catRoot.position.z = lerp(jumpArc.sz, jumpArc.ez, u);
      jumpY = 4 * jumpArc.peak * u * (1 - u);
      if (u >= 1) {
        jumpArc.active = false;
        jumpY = 0;
        spawnParticle('star', 8, catRoot.position.clone().add(V(0, 0.04, 0)));
        audio.playChime([523.25, 659.25], 0.025);
        const cb = jumpArc.onLand; jumpArc.onLand = null;
        if (cb) cb();
      }
    } else if (state === 'WALK') {
      const dx = targetPos.x - catRoot.position.x;
      const dz = targetPos.z - catRoot.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.025) {
        moving = true;
        targetYaw = Math.atan2(dx, dz);
        const yawDiff = Math.atan2(Math.sin(targetYaw - catRoot.rotation.y), Math.cos(targetYaw - catRoot.rotation.y));
        catRoot.rotation.y += yawDiff * (1 - Math.exp(-dt * 8.5));
        const step = Math.min(dist, walkSpeed * dt);
        catRoot.position.x += (dx / dist) * step;
        catRoot.position.z += (dz / dist) * step;
        // Zero-foot-sliding phase tied directly to world displacement!
        phase += step / (0.21 * MODEL_SCALE / 0.72);
      } else {
        // Gentle patrol stroll in place/demo mode so WALK button always visibly walks!
        moving = true;
        const patrolAngle = clock * 0.55;
        targetPos.set(Math.sin(patrolAngle) * 0.42, 0, Math.cos(patrolAngle) * 0.22);
      }
    } else {
      // Smoothly return root Y after drag/meow hop
      const targetJump = state === 'DRAGGED' ? 0.24 : (state === 'MEOW' ? Math.max(0, Math.sin(Math.min(stateTime, 0.45) / 0.45 * Math.PI) * 0.14) : 0);
      jumpY = damp(jumpY, targetJump, 10, dt);
    }

    // Smooth crossfade weights for all 15 states
    const blendRate = 7.5;
    w.walk    = damp(w.walk,    moving ? 1 : 0, blendRate, dt);
    w.eat     = damp(w.eat,     state === 'EAT' ? 1 : 0, blendRate, dt);
    w.sleep   = damp(w.sleep,   state === 'SLEEP' ? 1 : 0, blendRate, dt);
    w.lie     = damp(w.lie,     state === 'LIE_DOWN' ? 1 : 0, blendRate, dt);
    w.stretch = damp(w.stretch, state === 'STRETCH' ? 1 : 0, blendRate, dt);
    w.sit     = damp(w.sit,     (state === 'SIT' || state === 'GROOM') ? 1 : 0, blendRate, dt);
    w.groom   = damp(w.groom,   state === 'GROOM' ? 1 : 0, blendRate, dt);
    w.pet     = damp(w.pet,     state === 'PETTING' ? 1 : 0, blendRate, dt);
    w.meow    = damp(w.meow,    state === 'MEOW' ? 1 : 0, 12, dt);
    w.jump    = damp(w.jump,    state === 'JUMP_ARC' ? 1 : 0, 10, dt);
    w.dance   = damp(w.dance,   state === 'DANCE' ? 1 : 0, blendRate, dt);
    w.wind    = damp(w.wind,    state === 'WIND_BLOWN' ? 1 : 0, blendRate, dt);
    w.jealous = damp(w.jealous, state === 'JEALOUS' ? 1 : 0, blendRate, dt);
    w.drag    = damp(w.drag,    state === 'DRAGGED' ? 1 : 0, 10, dt);
    w.cake    = damp(w.cake,    state === 'EAT' ? 1 : 0, 9, dt);

    // Cake prop scale animation
    if (w.cake > 0.02) {
      cakeGroup.visible = true;
      cakeGroup.scale.setScalar(w.cake);
    } else {
      cakeGroup.visible = false;
    }

    // Coat shader crossfade
    coatUniform.value = damp(coatUniform.value, coatMode === 'ginger' ? 1.0 : 0.0, 6, dt);

    // Reset all 93 bones to exact rest pose before solving layer stack
    for (const r of rest) {
      r.bone.position.copy(r.p);
      r.bone.quaternion.copy(r.q);
      r.bone.scale.copy(r.s);
    }
    visual.position.set(0, jumpY, 0);
    visual.rotation.set(0, 0, 0);
    catRoot.updateMatrixWorld(true);

    // Automatic blink & ear twitch
    if (clock >= nextBlinkAt && blinkProg < 0) {
      blinkProg = 0;
      nextBlinkAt = clock + 2.6 + Math.random() * 2.5;
    }
    let blink = 0;
    if (blinkProg >= 0) {
      blinkProg += dt / 0.16;
      if (blinkProg >= 1) blinkProg = -1;
      else blink = Math.sin(blinkProg * Math.PI);
    }
    if (clock >= nextTwitchAt && twitchProg < 0) {
      twitchProg = 0;
      nextTwitchAt = clock + 3.2 + Math.random() * 3.0;
    }
    const twitch = twitchProg >= 0 ? (() => {
      twitchProg += dt / 0.24;
      if (twitchProg >= 1) { twitchProg = -1; return 0; }
      return Math.sin(twitchProg * Math.PI * 2) * 0.22;
    })() : 0;

    curGaze.x = damp(curGaze.x, gazeTarget.x, 8, dt);
    curGaze.y = damp(curGaze.y, gazeTarget.y, 8, dt);

    // ---- STRETCH phase wave (0..1.0: bow down -> big arch + yawn -> relax) ----
    const strCycle = (stateTime % 4.0) / 4.0;
    const strBow = w.stretch * Math.sin(clamp(strCycle / 0.85, 0, 1) * Math.PI);
    const strYawn = w.stretch * Math.max(0, Math.sin(clamp((strCycle - 0.18) / 0.45, 0, 1) * Math.PI));

    // ---- EAT rhythmic bite/lick wave ----
    const eatWave = Math.sin(clock * 7.8) * 0.5 + 0.5;
    const eatLick = Math.max(0, Math.sin(clock * 9.5));

    // ---- GROOM rhythmic paw lick ----
    const groomWave = Math.sin(clock * 6.8) * 0.5 + 0.5;

    // ---- DANCE bouncy beat ----
    const dBeat = clock * 7.2;
    const dHop = Math.abs(Math.sin(dBeat)) * w.dance;
    const dSway = Math.sin(dBeat * 0.5) * w.dance;

    // ---- PELVIS / ROOT HEIGHT & ORIENTATION ----
    const breathFreq = w.sleep > 0.3 ? 1.65 : 2.3;
    const breathAmp = w.sleep > 0.3 ? 0.0085 : 0.004;
    const breath = reducedMotion ? 0 : Math.sin(clock * breathFreq) * breathAmp;

    const pelvis = vPoint(rootBone);
    pelvis.y -= w.lie * 0.255 + w.sleep * 0.255 + w.sit * 0.22 + w.wind * 0.08 + w.eat * 0.04;
    // Authentic stretch keeps hips grounded within hind-leg IK reach while bowing chest low!
    pelvis.y -= strBow * 0.025;
    pelvis.y += breath + Math.sin(phase * TAU * 2) * 0.009 * w.walk + dHop * 0.055;
    setVPoint(rootBone, pelvis);

    const airSlope = jumpArc.active ? (1 - 2 * clamp(jumpArc.t, 0, 1)) : 0;
    const rootPitch = -w.sit * 0.36 + w.lie * 0.03 + w.sleep * 0.05 + strBow * 0.34 + w.eat * 0.08 - w.jump * airSlope * 0.35 + w.drag * clamp(dragVelY * 0.002, -0.25, 0.25);
    const rootRoll = (reducedMotion ? 0 : Math.sin(phase * TAU) * 0.025 * w.walk) + w.sleep * -0.04 + dSway * 0.09 + w.drag * clamp(dragVelX * 0.003, -0.28, 0.28);
    const rootYaw = w.sleep * 0.14;
    turnVisual(rootBone, rootPitch, rootYaw, rootRoll);

    // ---- SPINE ARTICULATION (curl in sleep, arch in stretch/meow, sway in walk!) ----
    const spineChain = ['RootPart1_M_', 'RootPart2_M_', 'Spine1_M_', 'Spine2_M_', 'Spine3_M_'];
    spineChain.forEach((prefix, i) => {
      const b = boneByPrefix(prefix);
      const spBreath = breath * 1.6 * (i === 2 || i === 3 ? 1 : 0.4);
      const spPitch = -w.sit * 0.02 + strBow * (i < 2 ? 0.04 : 0.09) + w.meow * -0.055 + w.eat * 0.045 + w.sleep * 0.03 - spBreath + w.pet * -0.035;
      const spYaw = w.sleep * 0.075 + (reducedMotion ? 0 : Math.sin(phase * TAU - i * 0.4) * 0.02 * w.walk) + dSway * 0.05;
      turnVisual(b, spPitch, spYaw, 0);
    });

    // Always cancel raw GLB +40° rest yaw so head yaw stays fully controlled
    const neutralize = 1;

    // ---- NECK & HEAD ----
    const neckPitch =
      w.sit * 0.26 +
      w.eat * (0.50 + eatWave * 0.08) +
      w.groom * (0.34 + groomWave * 0.08) -
      w.lie * 0.12 +
      w.sleep * 0.56 +
      strBow * -0.26 +
      w.pet * -0.14 +
      w.wind * 0.22 +
      Math.sin(clock * 0.8) * 0.02;
    const neckYaw = -headRestYawOffset * 0.55 * neutralize + w.sleep * 0.20 + w.jealous * -0.45 + w.groom * 0.18 + dSway * 0.12;
    const bodyYaw = rootYaw + w.sleep * 0.075 * 5;
    turnLocalHeading(neckBone, neckPitch * 0.65, neckYaw * 0.6, 0, bodyYaw);
    turnLocalHeading(neck2Bone, neckPitch * 0.42, neckYaw * 0.4, w.pet * 0.12, bodyYaw + neckYaw * 0.6);

    const headPitch =
      w.sit * 0.14 +
      w.eat * (0.26 + eatWave * 0.12) +
      w.groom * (0.28 + groomWave * 0.12) +
      w.sleep * 0.30 +
      strBow * -0.18 +
      w.pet * (-0.12 + Math.sin(clock * 3.8) * 0.06) +
      w.meow * -0.16 +
      curGaze.y * 0.16 * (1 - w.sleep);
    const headYaw =
      -headRestYawOffset * 0.48 * neutralize +
      w.sleep * 0.18 +
      w.jealous * -0.58 +
      dSway * -0.16 +
      curGaze.x * 0.28 * (1 - w.sleep - w.eat);
    const headRoll = w.pet * 0.18 + w.jealous * 0.14 + dSway * 0.15 + (w.sleep * -0.22);
    turnLocalHeading(skullBone, headPitch, headYaw, headRoll, bodyYaw + neckYaw);

    // ---- 6-SEGMENT CONTINUOUS TAIL (two-pass: flatten pitch first, then horizontal curl yaw!) ----
    const tailDownW = clamp(w.sleep + w.lie * 0.85 + w.sit * 0.78, 0, 1);
    const downPitch = [-1.04, -0.25, -0.55, -0.12, 0.42, 0.0];
    tailBones.forEach((b, i) => {
      const tPitch = (w.pet * -0.11 + strBow * -0.14 + w.wind * 0.24) * (1 - tailDownW) + (downPitch[i] || 0) * tailDownW;
      turnVisual(b, tPitch, 0, 0);
    });
    tailBones.forEach((b, i) => {
      const wave = reducedMotion ? 0 : Math.sin(clock * (w.pet > 0.3 || w.dance > 0.3 || w.eat > 0.3 ? 4.8 : 1.55) - i * 0.48);
      const sharpFlick = reducedMotion ? 0 : Math.sin(clock * 6.5 - i * 0.6) * w.jealous * 0.22;
      const tYaw = wave * (0.08 + w.eat * 0.08 + w.pet * 0.14 + w.dance * 0.18) * (1 - w.sleep * 0.85) + sharpFlick - w.sleep * (0.34 + i * 0.02) - (w.lie * 0.22 + w.sit * 0.20);
      turnVisual(b, 0, tYaw, 0);
    });

    // ---- 3-SEGMENT EARS ----
    const earFlat = w.wind * 0.55 + w.jealous * 0.34;
    const earSleep = w.sleep * 0.20;
    const earAlert = w.meow * -0.16 + w.pet * 0.10;
    turnVisual(boneByPrefix('Ear1_R_L_'), -earFlat - earSleep + earAlert, twitch * -0.9 + w.jealous * -0.35, -w.jealous * 0.28 - w.wind * 0.2);
    turnVisual(boneByPrefix('Ear1_R_R_'), -earFlat - earSleep + earAlert, twitch * 0.8 + w.jealous * 0.35, w.jealous * 0.28 + w.wind * 0.2);

    // ---- 4-LEG ANALYTIC 2-BONE IK ----
    const foldAll = clamp(w.lie + w.sleep + w.sit * 0.5, 0, 1);
    for (const leg of chains) {
      const target = leg.home.clone();
      const cyc = pawCycle(phase + leg.offset);
      target.z += cyc.z * w.walk;
      target.y += cyc.lift * w.walk;

      if (leg.hind) {
        target.x += leg.side * (w.sit * 0.025 + (w.lie + w.sleep) * 0.058);
        target.z += w.sit * 0.08 + (w.lie + w.sleep) * 0.045;
        target.y += (w.jump * 0.12) + w.drag * -0.08;
        target.z -= w.jump * 0.14;
      } else {
        target.z += (w.lie + w.sleep) * 0.11 - w.sit * 0.045;
        target.x += w.sleep * leg.side * -0.015;
        // Big feline stretch extends BOTH front paws far forward!
        target.z += strBow * 0.21;
        // Crouch slightly toward cake when eating
        target.z += w.eat * 0.03;
        // Groom lifts right paw toward mouth!
        if (leg.side === -1 && w.groom > 0.02) {
          target.y += w.groom * (0.28 + groomWave * 0.035);
          target.z += w.groom * 0.04;
          target.x += w.groom * 0.025;
        }
        // Happy alternating front paw wave in DANCE
        if (w.dance > 0.02) {
          const waveArm = Math.max(0, Math.sin(dBeat + (leg.side === 1 ? 0 : Math.PI)));
          target.y += w.dance * waveArm * 0.14;
          target.z += w.dance * waveArm * 0.08;
        }
        // Airborne pounce reach
        if (w.jump > 0.02) {
          target.z += w.jump * 0.14;
          target.y += w.jump * 0.06;
        }
        // Dangling paws when dragged
        if (w.drag > 0.02) {
          target.y -= w.drag * 0.06;
          target.z += w.drag * Math.sin(clock * 8 + leg.side) * 0.04;
        }
      }
      solveLegIK(leg, target, leg.hind ? foldAll : clamp(w.lie + w.sleep, 0, 1));
    }

    // ---- FACIAL EXPRESSION WEIGHTS (Jaw + Lips + Tongue + Eyelids + Eyes) ----
    const targetMouth =
      w.eat * (0.42 + eatWave * 0.56) +
      w.meow * (0.95 * Math.sin(clamp(stateTime / 0.85, 0, 1) * Math.PI)) +
      strYawn * 1.48 +
      w.groom * (0.35 + groomWave * 0.36);

    const targetTongue =
      w.eat * (0.4 + eatLick * 0.65) +
      w.groom * (0.5 + groomWave * 0.55) +
      strYawn * 0.85;

    const targetEyeClose = Math.max(
      blink,
      w.sleep * 1.24,
      w.eat * (0.45 + eatWave * 0.35),
      strYawn * 0.92,
      w.wind * 0.48
    );
    const targetHappy = clamp(w.pet * 1.0 + w.dance * 0.88 + w.eat * 0.55, 0, 1);
    const targetGrumpy = clamp(w.jealous * 0.9 + w.wind * 0.4, 0, 1);

    curMouthOpen = damp(curMouthOpen, targetMouth, 14, dt);
    curTongueOut = damp(curTongueOut, targetTongue, 14, dt);
    curEyeClose = damp(curEyeClose, targetEyeClose, 18, dt);
    curHappy = damp(curHappy, targetHappy, 10, dt);
    curGrumpy = damp(curGrumpy, targetGrumpy, 10, dt);

    const effGaze = w.jealous > 0.3 ? V(0.75, 0.05) : curGaze;
    applyFace(curMouthOpen, curTongueOut, curEyeClose, curHappy, curGrumpy, effGaze);

    // Scarf dangling tail inertia
    if (scarfTailPivot && scarfMount.visible) {
      scarfTailPivot.rotation.z = Math.sin(clock * 2.5) * 0.06 + dSway * 0.35 + w.drag * clamp(-dragVelX * 0.008, -0.5, 0.5);
      scarfTailPivot.rotation.x = w.wind * 0.95 + w.walk * 0.25 + w.eat * -0.15;
    }

    // Periodic ambient particles
    fxCd -= dt;
    if (fxCd <= 0) {
      if (state === 'PETTING') { spawnParticle('heart', 1); fxCd = 0.55; }
      else if (state === 'SLEEP') { spawnParticle('zzz', 1); fxCd = 1.25; }
      else if (state === 'DANCE') { spawnParticle('star', 1); fxCd = 0.36; }
      else if (state === 'EAT') { spawnParticle('heart', 1); fxCd = 1.2; }
    }

    // Gentle candle flicker
    candleFill.intensity = 1.42 + Math.sin(clock * 6.5) * 0.08 + Math.sin(clock * 11.3) * 0.04;

    // Gentle per-bone slerp across state blends
    const slerpK = 1 - Math.exp(-dt * 20);
    for (const r of rest) {
      const p = prevPose.get(r.bone);
      if (p) {
        r.bone.quaternion.slerpQuaternions(p.q, r.bone.quaternion.clone(), slerpK);
        r.bone.position.lerpVectors(p.p, r.bone.position, slerpK);
      }
      prevPose.set(r.bone, { p: r.bone.position.clone(), q: r.bone.quaternion.clone() });
    }
    catRoot.updateMatrixWorld(true);
  }

  // ---- Smooth Spherical Camera Follow ----
  function updateCamera(dt) {
    camAzim = damp(camAzim, camAzimTarget, 7, dt);
    camElev = damp(camElev, camElevTarget, 7, dt);
    camDist = damp(camDist, camDistTarget, 7, dt);

    const pr = CAM_PRESETS[camPreset];
    let targetLook = V(catRoot.position.x * 0.65, pr.lookY, catRoot.position.z * 0.65);
    if (loaded && skullBone && pr.trackHead > 0.01) {
      const hp = skullBone.getWorldPosition(V());
      targetLook.lerp(hp, pr.trackHead);
    }
    camLook.lerp(targetLook, 1 - Math.exp(-dt * 8));
    camera.position.set(
      camLook.x + Math.sin(camAzim) * Math.cos(camElev) * camDist,
      camLook.y + Math.sin(camElev) * camDist,
      camLook.z + Math.cos(camAzim) * Math.cos(camElev) * camDist
    );
    camera.lookAt(camLook);
  }

  // ---- Pointer Interactions (Orbit 360°, Head Petting Raycast, Floor Walk/Jump) ----
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  let pDown = false, pMoved = false, pStartX = 0, pStartY = 0, pLastX = 0, pLastY = 0, pMode = 'orbit';

  const toNdc = (e) => {
    const r = mountRect;
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    gazeTarget.set(clamp(ndc.x, -1, 1), clamp(-ndc.y, -1, 1));
  };

  const hitHeadOrBody = (e) => {
    if (!loaded) return null;
    toNdc(e);
    raycaster.setFromCamera(ndc, camera);
    const hp = skullBone.getWorldPosition(V());
    const distHead = raycaster.ray.distanceToPoint(hp);
    if (distHead < 0.145) return 'head';
    const bp = rootBone.getWorldPosition(V()).lerp(neckBone.getWorldPosition(V()), 0.45);
    if (raycaster.ray.distanceToPoint(bp) < 0.18) return 'body';
    return null;
  };

  renderer.domElement.addEventListener('pointerdown', (e) => {
    audio.preload();
    pDown = true; pMoved = false;
    pStartX = pLastX = e.clientX;
    pStartY = pLastY = e.clientY;
    const hit = hitHeadOrBody(e);
    if (hit === 'head') {
      pMode = 'pet';
      setState('PETTING');
      audio.startPurr(2600);
      spawnParticle('heart', 2);
      say('خرخرخر... هذا لطيف جداً', 2400);
    } else if (hit === 'body' && state === 'DRAGGED') {
      pMode = 'drag'; draggingCat = true;
    } else {
      pMode = 'orbit';
    }
    renderer.domElement.setPointerCapture(e.pointerId);
  });

  renderer.domElement.addEventListener('pointermove', (e) => {
    toNdc(e);
    if (!pDown) return;
    const dx = e.clientX - pLastX;
    const dy = e.clientY - pLastY;
    if (Math.hypot(e.clientX - pStartX, e.clientY - pStartY) > 6) pMoved = true;
    pLastX = e.clientX; pLastY = e.clientY;
    if (pMode === 'orbit') {
      camAzimTarget -= dx * 0.0085;
      camElevTarget = clamp(camElevTarget + dy * 0.006, 0.05, 0.92);
    } else if (pMode === 'pet') {
      audio.startPurr(1800);
      if (Math.random() < 0.12) spawnParticle('heart', 1);
    } else if (pMode === 'drag') {
      dragVelX = damp(dragVelX, dx * 20, 12, 0.016);
      dragVelY = damp(dragVelY, -dy * 20, 12, 0.016);
      catRoot.position.x = clamp(catRoot.position.x + dx * 0.0025, -0.7, 0.7);
      catRoot.position.z = clamp(catRoot.position.z + dy * 0.0018, -0.5, 0.5);
    }
  });

  const endPtr = (e) => {
    if (!pDown) return;
    pDown = false;
    draggingCat = false;
    if (pMode === 'orbit' && !pMoved) {
      // Tap empty floor -> turn & walk (or pounce-jump in butterfly mode!)
      toNdc(e);
      raycaster.setFromCamera(ndc, camera);
      const pt = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(floorPlane, pt)) {
        pt.x = clamp(pt.x, -0.72, 0.72);
        pt.z = clamp(pt.z, -0.52, 0.52);
        if (butterflyMode) {
          jumpArcTo(pt.x, pt.z, 0.42);
        } else {
          targetPos.copy(pt);
          setState('WALK');
          say('أتحرك إلى هناك بخطوات حقيقية', 2000);
        }
      }
    }
  };
  renderer.domElement.addEventListener('pointerup', endPtr);
  renderer.domElement.addEventListener('pointercancel', endPtr);

  renderer.domElement.addEventListener('wheel', (e) => {
    e.preventDefault();
    camDistTarget = clamp(camDistTarget + e.deltaY * 0.0009, 0.50, 2.8);
  }, { passive: false });

  // ---- Public API Methods ----
  function setState(newState, opts2 = {}) {
    const prev = state;
    state = newState;
    stateTime = 0;

    if (newState === 'PETTING') {
      audio.startPurr(2800);
      spawnParticle('heart', 2);
    } else if (newState === 'SLEEP') {
      audio.startPurr(3500);
    } else {
      audio.stopPurr(0.28);
    }

    if (newState === 'MEOW') {
      audio.playMeow();
    } else if (newState === 'EAT') {
      audio.playChime([523.25, 659.25], 0.032);
    } else if (newState === 'DANCE') {
      audio.playChime([523.25, 659.25, 783.99, 1046.5], 0.036);
    } else if (newState === 'JUMP_ARC' && !jumpArc.active) {
      const destX = clamp(-catRoot.position.x * 0.8 + (Math.random() - 0.5) * 0.25, -0.52, 0.52);
      jumpArcTo(destX, 0, 0.44);
    } else if (newState === 'WALK' && !opts2.keepTarget) {
      const d = Math.hypot(targetPos.x - catRoot.position.x, targetPos.z - catRoot.position.z);
      if (d < 0.08) targetPos.set(catRoot.position.x > 0 ? -0.46 : 0.46, 0, 0.08);
    }

    if (prev !== newState) announceState(newState);
  }

  function jumpArcTo(tx, tz, peak = 0.42, onLand = null) {
    jumpArc = {
      active: true, t: 0, dur: 0.68,
      sx: catRoot.position.x, sz: catRoot.position.z,
      ex: clamp(tx, -0.68, 0.68), ez: clamp(tz, -0.48, 0.48),
      peak, onLand
    };
    const dx = jumpArc.ex - jumpArc.sx;
    const dz = jumpArc.ez - jumpArc.sz;
    if (Math.hypot(dx, dz) > 0.05) catRoot.rotation.y = Math.atan2(dx, dz);
    state = 'JUMP_ARC';
    stateTime = 0;
    audio.playChime([392, 587.3], 0.028);
    announceState('JUMP_ARC');
  }

  function setCameraPreset(preset) {
    if (!CAM_PRESETS[preset]) return;
    camPreset = preset;
    camAzimTarget = CAM_PRESETS[preset].azim;
    camElevTarget = CAM_PRESETS[preset].elev;
    camDistTarget = CAM_PRESETS[preset].dist;
  }

  function setAccessory(key) {
    accessory = key || 'none';
    if (loaded) applyAccessoryVisibility();
    audio.playChime([587.3, 739.9], 0.025);
  }

  function setScarf(on) {
    scarfEnabled = !!on;
    if (scarfMount) scarfMount.visible = scarfEnabled;
  }

  function setCoat(mode) {
    coatMode = mode === 'bengal' ? 'bengal' : 'ginger';
  }

  function setSafeZones(selectors = []) {
    mountRect = mount.getBoundingClientRect();
    const zones = [];
    selectors.forEach((sel) => {
      document.querySelectorAll(sel).forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          zones.push({
            left: r.left - mountRect.left - 10,
            right: r.right - mountRect.left + 10,
            top: r.top - mountRect.top - 10,
            bottom: r.bottom - mountRect.top + 10
          });
        }
      });
    });
    safeZones = zones;
    placeSpeechBubble();
  }

  function handleResize() {
    mountRect = mount.getBoundingClientRect();
    const wPx = Math.max(1, mountRect.width);
    const hPx = Math.max(1, mountRect.height);
    renderer.setSize(wPx, hPx, false);
    camera.aspect = wPx / hPx;
    camera.updateProjectionMatrix();
    placeSpeechBubble();
  }
  handleResize();

  // ---- Main Render Loop with IntersectionObserver & Visibility Pause ----
  let rafId = null, lastNow = performance.now(), fpsAcc = 0, fpsFrames = 0, fpsReportAt = lastNow + 600;
  let isVisible = true;

  function renderTick(now) {
    if (disposed || !isVisible || document.hidden) { rafId = null; return; }
    const rawDt = (now - lastNow) / 1000;
    lastNow = now;
    const dt = clamp(rawDt, 0.001, 0.05);

    updateSkeleton(dt);
    updateCamera(dt);
    updateParticles(dt);
    if (speechVisible) placeSpeechBubble();
    renderer.render(scene, camera);

    fpsAcc += rawDt;
    fpsFrames++;
    if (now >= fpsReportAt) {
      onFpsSample(Math.round(fpsFrames / Math.max(0.01, fpsAcc)));
      fpsAcc = 0; fpsFrames = 0; fpsReportAt = now + 700;
    }
    rafId = requestAnimationFrame(renderTick);
  }

  const resume = () => {
    if (disposed || rafId || !isVisible || document.hidden) return;
    lastNow = performance.now();
    rafId = requestAnimationFrame(renderTick);
  };
  const pause = () => {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
  };

  const io = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => {
        isVisible = entries[entries.length - 1].isIntersecting;
        if (isVisible) resume(); else pause();
      }, { rootMargin: '120px 0px' })
    : null;
  if (io) io.observe(mount);

  const onVis = () => { if (document.hidden) pause(); else resume(); };
  document.addEventListener('visibilitychange', onVis);
  resume();

  return {
    ready,
    audio,
    get state() { return state; },
    get coat() { return coatMode; },
    get cameraPreset() { return camPreset; },
    get catWorldPos() { return catRoot.position.clone(); },
    setState,
    jumpArcTo,
    setCameraPreset,
    setAccessory,
    setScarf,
    setCoat,
    setSafeZones,
    setButterflyMode: (on) => { butterflyMode = !!on; },
    say,
    handleResize,
    getCatScreenCenter: () => {
      if (!loaded || !rootBone) return { x: mountRect.width * 0.5, y: mountRect.height * 0.5 };
      const p = rootBone.getWorldPosition(V()).project(camera);
      return { x: (p.x * 0.5 + 0.5) * mountRect.width, y: (-p.y * 0.5 + 0.5) * mountRect.height };
    },
    getMetrics: () => ({
      loaded,
      bones: bonesByName.size,
      state,
      coat: coatMode,
      accessory,
      scarfEnabled,
      cameraPreset: camPreset,
      mouthOpen: +curMouthOpen.toFixed(3),
      tongueOut: +curTongueOut.toFixed(3),
      eyeClose: +curEyeClose.toFixed(3),
      jumpY: +jumpY.toFixed(3),
      catPos: catRoot.position.toArray().map((n) => +n.toFixed(3)),
      purrLoaded: !!audio.buffers.purr,
      meowLoaded: !!audio.buffers.meow,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles
    }),
    dispose: () => {
      disposed = true;
      pause();
      if (io) io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      if (rmMql && rmMql.removeEventListener) rmMql.removeEventListener('change', onRmChange);
      if (speechTimer) clearTimeout(speechTimer);
      audio.dispose();
      envTex.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      fxLayer.remove();
      elSpeech.remove();
      elSr.remove();
    }
  };
}
