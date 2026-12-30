/**
 * NabaKitten25D — Warm Semi-Realistic 2.5D Layered Puppet Rig
 * Pure JS (zero external dependencies) | Single WebP Atlas | 0 Forced Reflow in rAF
 *
 * Hierarchy:
 *   .k-actor (transform: translate3d(x, y, 0))
 *     ├── .k-ground-shadow (dynamic scale/opacity vs jump height)
 *     ├── .k-flip-wrap (scaleX(facing))
 *     │     └── .k-squash-wrap (translate3d(0, -jumpY, 0) scale(sx, sy) rotate(tilt))
 *     │           ├── .k-cake-prop (visible in EAT)
 *     │           └── .k-rig-stage (512x512 coordinate space)
 *     │                 ├── tail, paw_bl, paw_fr
 *     │                 ├── body (torso + scarf collar)
 *     │                 ├── paw_br, paw_fl, scarf_end
 *     │                 └── .k-head-group (neck pivot)
 *     │                       ├── ear_right, ear_left, head
 *     │                       ├── .k-eye-glints (subtle gaze tracking)
 *     │                       ├── .k-blush (soft warm cheek glow)
 *     │                       ├── eyelids (closed smiling eyes & blink)
 *     │                       ├── .k-brow-jealous (subtle warm pout curve)
 *     │                       ├── .k-accessory-slot (crown / bow / hat child of head!)
 *     │                       └── .k-pet-hitbox (dedicated head petting touch area)
 *     ├── .k-fx-layer (soft SVG hearts & warm stardust puffs)
 *     └── .k-speech (kept outside flip-wrap so RTL/LTR text never mirrors)
 */
(function (global) {
  'use strict';

  const ATLAS_META = {
    canvas: 512,
    groundY: 486,
    atlasW: 1024,
    atlasH: 428,
    pivots: {
      neck: [316, 250],
      ear_left: [254, 144],
      ear_right: [376, 114],
      tail: [146, 286],
      scarf_end: [314, 260],
      paw_fl: [286, 378],
      paw_fr: [364, 372],
      paw_br: [148, 386],
      paw_bl: [216, 384],
      eye_l: [318, 184],
      eye_r: [392, 170],
      acc: [316, 102],
      headCenter: [324, 184]
    },
    layers: {
      head:      { ax: 6,   ay: 6,   aw: 209, ah: 186, ox: 226, oy: 94,  ow: 209, oh: 186 },
      tail:      { ax: 221, ay: 6,   aw: 105, ah: 186, ox: 76,  oy: 147, ow: 105, oh: 186 },
      body:      { ax: 332, ay: 6,   aw: 303, ah: 182, ox: 114, oy: 233, ow: 303, oh: 182 },
      acc_hat:   { ax: 641, ay: 6,   aw: 137, ah: 166, ox: 0,   oy: 0,   ow: 137, oh: 166 },
      prop_cake: { ax: 784, ay: 6,   aw: 170, ah: 142, ox: 0,   oy: 0,   ow: 170, oh: 142 },
      acc_bow:   { ax: 6,   ay: 198, aw: 144, ah: 131, ox: 0,   oy: 0,   ow: 144, oh: 131 },
      paw_fl:    { ax: 156, ay: 198, aw: 86,  ah: 129, ox: 243, oy: 359, ow: 86,  oh: 129 },
      scarf_end: { ax: 248, ay: 198, aw: 54,  ah: 122, ox: 291, oy: 249, ow: 54,  oh: 122 },
      paw_fr:    { ax: 308, ay: 198, aw: 69,  ah: 120, ox: 327, oy: 359, ow: 69,  oh: 120 },
      acc_crown: { ax: 383, ay: 198, aw: 156, ah: 116, ox: 0,   oy: 0,   ow: 156, oh: 116 },
      eyelids:   { ax: 545, ay: 198, aw: 180, ah: 113, ox: 255, oy: 133, ow: 180, oh: 113 },
      paw_br:    { ax: 731, ay: 198, aw: 65,  ah: 104, ox: 122, oy: 370, ow: 65,  oh: 104 },
      paw_bl:    { ax: 802, ay: 198, aw: 76,  ah: 94,  ox: 184, oy: 369, ow: 76,  oh: 94  },
      ear_left:  { ax: 884, ay: 198, aw: 75,  ah: 86,  ox: 226, oy: 87,  ow: 75,  oh: 86  },
      ear_right: { ax: 6,   ay: 335, aw: 69,  ah: 85,  ox: 343, oy: 68,  ow: 69,  oh: 85  }
    }
  };

  const ACCESSORY_LAYOUT = {
    crown: { layer: 'acc_crown', w: 118, left: 256, top: 40, rot: -10 },
    bow:   { layer: 'acc_bow',   w: 92,  left: 244, top: 68, rot: -8  },
    hat:   { layer: 'acc_hat',   w: 100, left: 264, top: 10, rot: -7  }
  };

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function damp(cur, target, lambda, dt) { return lerp(cur, target, 1 - Math.exp(-lambda * dt)); }
  function springStep(st, target, dt, stiffness, damping, calm = false) {
    if (calm) { st.x = target; st.v = 0; return st.x; }
    const h = dt / 4;
    for (let i = 0; i < 4; i++) {
      st.v += ((target - st.x) * stiffness - st.v * damping) * h;
      st.x += st.v * h;
    }
    if (Math.abs(target - st.x) < 5e-4 && Math.abs(st.v) < 5e-4) {
      st.x = target; st.v = 0;
    }
    return st.x;
  }

  function injectStylesOnce() {
    if (document.getElementById('naba-kitten-25d-styles')) return;
    const style = document.createElement('style');
    style.id = 'naba-kitten-25d-styles';
    style.textContent = `
      .k-actor {
        position: absolute;
        left: 0;
        top: 0;
        width: 512px;
        height: 512px;
        transform-origin: 0 0;
        will-change: transform;
        pointer-events: none;
        user-select: none;
        -webkit-user-select: none;
        z-index: 40;
      }
      .k-scale-box {
        position: relative;
        width: 512px;
        height: 512px;
        transform-origin: 256px 486px;
        pointer-events: none;
      }
      .k-ground-shadow {
        position: absolute;
        left: 112px;
        top: 468px;
        width: 288px;
        height: 36px;
        border-radius: 50%;
        background: radial-gradient(ellipse at center, rgba(16, 10, 18, 0.56) 0%, rgba(16, 10, 18, 0.24) 52%, transparent 78%);
        transform-origin: 50% 50%;
        will-change: transform, opacity;
        pointer-events: none;
      }
      .k-flip-wrap {
        position: absolute;
        inset: 0;
        transform-origin: 256px 486px;
        transition: transform 0.14s ease-out;
        pointer-events: none;
      }
      .k-squash-wrap {
        position: absolute;
        inset: 0;
        transform-origin: 256px 486px;
        will-change: transform;
        pointer-events: none;
      }
      .k-rig-stage {
        position: absolute;
        inset: 0;
        pointer-events: none;
      }
      .k-part {
        position: absolute;
        background-repeat: no-repeat;
        pointer-events: none;
        will-change: transform, opacity;
      }
      .k-body-hitbox {
        position: absolute;
        left: 118px;
        top: 242px;
        width: 284px;
        height: 240px;
        cursor: grab;
        touch-action: none;
        pointer-events: auto;
        border-radius: 120px;
        background: transparent;
      }
      .k-body-hitbox.dragging { cursor: grabbing; }
      .k-pet-hitbox {
        position: absolute;
        left: 218px;
        top: 74px;
        width: 216px;
        height: 178px;
        cursor: pointer;
        touch-action: none;
        pointer-events: auto;
        border-radius: 50%;
        background: transparent;
      }
      .k-head-group {
        position: absolute;
        inset: 0;
        transform-origin: 316px 250px;
        will-change: transform;
        pointer-events: none;
      }
      .k-eye-glints {
        position: absolute;
        inset: 0;
        pointer-events: none;
        will-change: transform, opacity;
      }
      .k-glint {
        position: absolute;
        border-radius: 50%;
        background: radial-gradient(circle, rgba(255, 252, 240, 0.96) 0%, rgba(255, 232, 180, 0.55) 55%, transparent 100%);
      }
      .k-blush {
        position: absolute;
        border-radius: 50%;
        background: radial-gradient(ellipse, rgba(230, 122, 134, 0.52) 0%, rgba(230, 122, 134, 0) 72%);
        pointer-events: none;
        opacity: 0;
        transition: opacity 0.25s ease;
      }
      .k-brow-jealous {
        position: absolute;
        inset: 0;
        pointer-events: none;
        opacity: 0;
        transition: opacity 0.22s ease;
      }
      .k-accessory-slot {
        position: absolute;
        pointer-events: none;
        transform-origin: 50% 85%;
        transition: opacity 0.22s ease;
        will-change: transform, opacity;
        filter: drop-shadow(0 6px 10px rgba(18, 10, 16, 0.34));
      }
      .k-cake-prop {
        position: absolute;
        left: 344px;
        top: 392px;
        width: 118px;
        height: 98px;
        pointer-events: none;
        opacity: 0;
        transform-origin: 50% 85%;
        transform: scale(0.75) translateY(10px);
        transition: opacity 0.28s ease, transform 0.32s cubic-bezier(0.22, 1, 0.36, 1);
        filter: drop-shadow(0 8px 14px rgba(14, 8, 14, 0.45));
      }
      .k-cake-prop.visible {
        opacity: 1;
        transform: scale(1) translateY(0);
      }
      .k-fx-layer {
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: 48;
        overflow: hidden;
      }
      .k-particle {
        position: absolute;
        left: 0;
        top: 0;
        will-change: transform, opacity;
        pointer-events: none;
      }
      .k-speech {
        position: absolute;
        left: 0;
        top: 0;
        right: auto;
        width: max-content;
        max-width: min(214px, 60vw);
        padding: 7px 12px;
        border-radius: 14px;
        background: rgba(27, 22, 36, 0.94);
        border: 1px solid rgba(212, 163, 89, 0.34);
        box-shadow: 0 10px 24px rgba(0, 0, 0, 0.45);
        color: #fbf6ee;
        font-size: 12.5px;
        line-height: 1.5;
        text-align: center;
        pointer-events: none;
        opacity: 0;
        transform-origin: 50% 100%;
        transition: opacity 0.22s ease;
        z-index: 56;
      }
      .k-speech.visible { opacity: 1; }
      .k-sr-live {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
    `;
    document.head.appendChild(style);
  }

  /**
   * CatAudioEngine — Positive-envelope Web Audio purr (zero phase inversion/buzz)
   * plus soft pentatonic chimes for dance, jump landing, and butterfly catch.
   */
  class CatAudioEngine {
    constructor(purrUrls = ['assets/cat_purr.ogg', 'assets/cat_purr.mp3']) {
      this.ctx = null;
      this.muted = false;
      this.purrUrls = purrUrls;
      this.purrBuffer = null;
      this.purrLoading = false;
      this.purrFailed = false;
      this.purrNodes = null;
      this.purrTimer = null;
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          this.stopPurr(0.08);
          if (this.ctx && this.ctx.state === 'running') {
            this.ctx.suspend().catch(() => {});
          }
        }
      });
    }

    ensureCtx() {
      if (this.muted) return null;
      try {
        if (!this.ctx) {
          const Ctx = global.AudioContext || global.webkitAudioContext;
          if (!Ctx) return null;
          this.ctx = new Ctx();
        }
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return this.ctx;
      } catch (e) {
        return null;
      }
    }

    _ensurePurrBuffer(ctx) {
      if (this.purrBuffer || this.purrLoading || this.purrFailed || !ctx || typeof fetch !== 'function') return;
      this.purrLoading = true;
      (async () => {
        for (const url of this.purrUrls) {
          try {
            const res = await fetch(url);
            if (!res.ok) continue;
            const buf = await res.arrayBuffer();
            this.purrBuffer = await ctx.decodeAudioData(buf);
            this.purrLoading = false;
            return;
          } catch (e) {
            // Try next format fallback (e.g. MP3 for older Safari)
          }
        }
        this.purrFailed = true;
        this.purrLoading = false;
      })();
    }

    setMuted(m) {
      this.muted = !!m;
      if (this.muted) this.stopPurr(0.06);
    }

    startPurr(durationMs = 1500) {
      const ctx = this.ensureCtx();
      if (!ctx) return;
      this._ensurePurrBuffer(ctx);
      if (this.purrTimer) clearTimeout(this.purrTimer);
      if (this.purrNodes) {
        // Extend active gentle purr without re-triggering click
        this.purrTimer = setTimeout(() => this.stopPurr(0.34), durationMs);
        return;
      }
      if (this.purrBuffer) {
        try {
          const now = ctx.currentTime;
          const master = ctx.createGain();
          master.gain.setValueAtTime(0.0001, now);
          master.gain.linearRampToValueAtTime(0.58, now + 0.18);
          const src = ctx.createBufferSource();
          src.buffer = this.purrBuffer;
          src.loop = true;
          src.connect(master);
          master.connect(ctx.destination);
          src.start(now);
          this.purrNodes = { kind: 'buf', master, sources: [src] };
          this.purrTimer = setTimeout(() => this.stopPurr(0.34), durationMs);
          return;
        } catch (e) {}
      }
      try {
        const now = ctx.currentTime;
        // Master envelope
        const master = ctx.createGain();
        master.gain.setValueAtTime(0.0001, now);
        master.gain.linearRampToValueAtTime(0.14, now + 0.18);

        // Strictly positive 24.5 Hz pulse modulator: DC (0.62) + LFO (0.30 * sin) => [0.32, 0.92]
        const ampMod = ctx.createGain();
        ampMod.gain.setValueAtTime(0, now);
        const dc = ctx.createConstantSource();
        dc.offset.setValueAtTime(0.62, now);
        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(24.5, now);
        const lfoDepth = ctx.createGain();
        lfoDepth.gain.setValueAtTime(0.30, now);
        dc.connect(ampMod.gain);
        lfo.connect(lfoDepth);
        lfoDepth.connect(ampMod.gain);

        // Slow natural breathing envelope (~2.4s): DC (0.82) + LFO (0.16 * sin) => [0.66, 0.98]
        const breathMod = ctx.createGain();
        breathMod.gain.setValueAtTime(0, now);
        const bDc = ctx.createConstantSource();
        bDc.offset.setValueAtTime(0.82, now);
        const bLfo = ctx.createOscillator();
        bLfo.type = 'sine';
        bLfo.frequency.setValueAtTime(0.42, now);
        const bDepth = ctx.createGain();
        bDepth.gain.setValueAtTime(0.16, now);
        bDc.connect(breathMod.gain);
        bLfo.connect(bDepth);
        bDepth.connect(breathMod.gain);

        // Multi-harmonic chest oscillators (26/52/104/156 Hz for smartphone speaker clarity)
        const oscSpecs = [
          ['sine', 26, 0.40],
          ['triangle', 52, 0.28],
          ['sine', 104, 0.22],
          ['sine', 156, 0.14]
        ];
        const oscNodes = oscSpecs.map(([type, freq, level]) => {
          const osc = ctx.createOscillator();
          osc.type = type;
          osc.frequency.setValueAtTime(freq, now);
          const g = ctx.createGain();
          g.gain.setValueAtTime(level, now);
          osc.connect(g);
          g.connect(ampMod);
          return osc;
        });

        // Soft breath texture routed through dual warm formant bandpass filters (195 Hz + 330 Hz)
        const bufLen = Math.floor(ctx.sampleRate * 1.4);
        const nBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
        const data = nBuf.getChannelData(0);
        for (let i = 0; i < bufLen; i++) data[i] = (Math.random() * 2 - 1) * 0.42;
        const noise = ctx.createBufferSource();
        noise.buffer = nBuf;
        noise.loop = true;
        const bp1 = ctx.createBiquadFilter();
        bp1.type = 'bandpass'; bp1.frequency.setValueAtTime(195, now); bp1.Q.setValueAtTime(1.3, now);
        const nG1 = ctx.createGain(); nG1.gain.setValueAtTime(0.32, now);
        const bp2 = ctx.createBiquadFilter();
        bp2.type = 'bandpass'; bp2.frequency.setValueAtTime(330, now); bp2.Q.setValueAtTime(1.1, now);
        const nG2 = ctx.createGain(); nG2.gain.setValueAtTime(0.20, now);
        noise.connect(bp1); bp1.connect(nG1); nG1.connect(ampMod);
        noise.connect(bp2); bp2.connect(nG2); nG2.connect(ampMod);

        // Warm lowpass to eliminate harsh harmonics or buzz
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(480, now);
        lp.Q.setValueAtTime(0.7, now);

        ampMod.connect(breathMod);
        breathMod.connect(lp);
        lp.connect(master);
        master.connect(ctx.destination);

        const sources = [dc, lfo, bDc, bLfo, ...oscNodes, noise];
        sources.forEach((s) => s.start(now));
        this.purrNodes = { kind: 'synth', master, sources };
        this.purrTimer = setTimeout(() => this.stopPurr(0.34), durationMs);
      } catch (e) {}
    }

    stopPurr(fadeSec = 0.28) {
      if (this.purrTimer) { clearTimeout(this.purrTimer); this.purrTimer = null; }
      const nodes = this.purrNodes;
      if (!nodes || !this.ctx) return;
      this.purrNodes = null;
      try {
        const now = this.ctx.currentTime;
        nodes.master.gain.cancelScheduledValues(now);
        nodes.master.gain.setValueAtTime(Math.max(0.0001, nodes.master.gain.value), now);
        nodes.master.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
        const stopAt = now + fadeSec + 0.05;
        nodes.sources.forEach((s) => { try { s.stop(stopAt); } catch (e) {} });
      } catch (e) {}
    }

    playChime(notes = [523.25, 659.25, 783.99], vol = 0.045) {
      const ctx = this.ensureCtx();
      if (!ctx) return;
      const jitter = 0.97 + Math.random() * 0.06;
      notes.forEach((f, i) => {
        const now = ctx.currentTime + i * 0.065;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f * jitter, now);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(vol, now + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
        osc.connect(g); g.connect(ctx.destination);
        osc.start(now); osc.stop(now + 0.38);
      });
    }

    playSoftHop() {
      const ctx = this.ensureCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(560, now + 0.11);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.04, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(now); osc.stop(now + 0.15);
    }
  }

  class KittenRig25D {
    constructor(opts = {}) {
      injectStylesOnce();
      this.atlasUrl = opts.atlasUrl || 'assets/kitten_atlas.webp';
      this.mount = opts.mount || document.body;
      this.stageBoundsEl = opts.stageBoundsEl || null;
      this.scale = typeof opts.scale === 'number' ? opts.scale : 0.36;
      this.onStateChange = opts.onStateChange || (() => {});
      this.onFpsSample = opts.onFpsSample || (() => {});
      this.audio = new CatAudioEngine(opts.purrUrls);
      this._rmMql = global.matchMedia ? global.matchMedia('(prefers-reduced-motion: reduce)') : null;
      this.reducedMotion = !!(this._rmMql && this._rmMql.matches);
      this._onRmChange = (e) => { this.reducedMotion = !!e.matches; };
      if (this._rmMql && this._rmMql.addEventListener) {
        this._rmMql.addEventListener('change', this._onRmChange);
      }

      // Ground-point coordinates (px relative to mount container)
      this.x = opts.x ?? 180;
      this.y = opts.y ?? 320;
      this.targetX = this.x;
      this.targetY = this.y;
      this.facing = 1; // 1 right, -1 left
      this.accessory = opts.accessory || 'none';
      this.lookTarget = opts.lookTarget || null; // {x, y}

      // SafeZones cached strictly on resize/state updates (never inside rAF!)
      this.safeZones = [];
      this.bounds = { minX: 48, maxX: 340, minY: 110, maxY: 440 };

      // FSM state
      this.state = 'IDLE';
      this.stateTime = 0;
      this.stateDuration = 0; // 0 = indefinite (until changed or done)
      this.returnState = 'IDLE';
      this.dragged = false;
      this.pettingUntil = 0;
      this.isPettingActive = false;

      // Physics (delta-time driven)
      this.vx = 0;
      this.vy = 0;
      this.jumpY = 0;
      this.jumpVy = 0;
      this.gravity = 1650;
      this.arcActive = false;
      this.arcT = 0;
      this.arcDur = 0.62;
      this.arcStartX = 0;
      this.arcStartY = 0;
      this.arcEndX = 0;
      this.arcEndY = 0;
      this.arcPeakH = 110;
      this.arcOnLand = null;

      // Animation accumulators & critically-damped / snappy springs
      this.clock = 0;
      this.walkPhase = 0;
      this.sx = 1;
      this.sy = 1;
      this.bodyTilt = 0;
      this.headTilt = 0;
      this.sxSpring = { x: 1, v: 0 };
      this.sySpring = { x: 1, v: 0 };
      this.bodyTiltSpring = { x: 0, v: 0 };
      this.headTiltSpring = { x: 0, v: 0 };
      this.headY = 0;
      this.earLRot = 0;
      this.earRRot = 0;
      this.tailRot = 0;
      this.scarfRot = 0;
      this.gazeX = 0;
      this.gazeY = 0;
      this.eyelidOpacity = 0;
      this.blushOpacity = 0;
      this.jealousOpacity = 0;
      this.tailPhaseLag = 0;
      this.scarfPhaseLag = 0;
      this.lastStepSign = 1;

      // Blink & ear twitch timers
      this.nextBlinkAt = 2.6 + Math.random() * 2.2;
      this.blinkProgress = -1;
      this.doubleBlinkQueued = false;
      this.nextTwitchAt = 3.8 + Math.random() * 3.0;
      this.twitchProgress = -1;

      // Particles (DOM pooled SVG hearts/stars updated via transform)
      this.particles = [];
      this.petHeartCd = 0;
      this.danceSparkCd = 0;

      // Speech bubble timer
      this.speechTimer = null;
      this.speechVisible = false;
      this.speechW = 160;
      this.speechH = 40;

      // rAF, visibility & FPS measurement
      this.rafId = null;
      this.lastFrame = 0;
      this.fpsAcc = 0;
      this.fpsFrames = 0;
      this.fpsReportAt = 0;
      this.isVisible = true;
      this._io = null;
      this._onVisChange = null;
      this.destroyed = false;

      // Pointer drag/pet state
      this.dragOffsetX = 0;
      this.dragOffsetY = 0;
      this.lastPointerX = 0;
      this.lastPointerTime = 0;
      this.petStrokeDist = 0;
      this.petLastX = 0;
      this.petLastY = 0;
      this.petPointerId = null;

      this._buildDOM();
      this._bindInteractions();
      this.updateBounds();
      this.applyTransformNow();
      this._startLoop();
    }

    _makePart(layerKey, parent, extraClass = '') {
      const m = ATLAS_META.layers[layerKey];
      const el = document.createElement('div');
      el.className = `k-part ${extraClass}`.trim();
      el.style.width = `${m.aw}px`;
      el.style.height = `${m.ah}px`;
      el.style.left = `${m.ox}px`;
      el.style.top = `${m.oy}px`;
      el.style.backgroundImage = `url('${this.atlasUrl}')`;
      el.style.backgroundSize = `${ATLAS_META.atlasW}px ${ATLAS_META.atlasH}px`;
      el.style.backgroundPosition = `-${m.ax}px -${m.ay}px`;
      const p = ATLAS_META.pivots[layerKey];
      if (p) {
        el.style.transformOrigin = `${p[0] - m.ox}px ${p[1] - m.oy}px`;
      }
      parent.appendChild(el);
      return el;
    }

    _buildDOM() {
      const actor = document.createElement('div');
      actor.className = 'k-actor';
      actor.setAttribute('aria-label', 'شخصية القطة 2.5D التفاعلية');

      const scaleBox = document.createElement('div');
      scaleBox.className = 'k-scale-box';
      scaleBox.style.transform = `scale(${this.scale})`;
      actor.appendChild(scaleBox);

      // Ground shadow (sibling to squash-wrap so shadow stays grounded!)
      const shadow = document.createElement('div');
      shadow.className = 'k-ground-shadow';
      scaleBox.appendChild(shadow);

      const flipWrap = document.createElement('div');
      flipWrap.className = 'k-flip-wrap';
      scaleBox.appendChild(flipWrap);

      const squashWrap = document.createElement('div');
      squashWrap.className = 'k-squash-wrap';
      flipWrap.appendChild(squashWrap);

      const rigStage = document.createElement('div');
      rigStage.className = 'k-rig-stage';
      squashWrap.appendChild(rigStage);

      // Depth order: tail -> paw_bl -> paw_fr -> body -> paw_br -> paw_fl -> scarf_end -> headGroup
      this.elTail = this._makePart('tail', rigStage);
      this.elPawBL = this._makePart('paw_bl', rigStage);
      this.elPawFR = this._makePart('paw_fr', rigStage);
      this.elBody = this._makePart('body', rigStage);
      this.elPawBR = this._makePart('paw_br', rigStage);
      this.elPawFL = this._makePart('paw_fl', rigStage);
      this.elScarf = this._makePart('scarf_end', rigStage);

      const headGroup = document.createElement('div');
      headGroup.className = 'k-head-group';
      rigStage.appendChild(headGroup);

      this.elEarR = this._makePart('ear_right', headGroup);
      this.elEarL = this._makePart('ear_left', headGroup);
      this.elHead = this._makePart('head', headGroup);

      // Subtle moving eye catchlights for gaze tracking
      const glints = document.createElement('div');
      glints.className = 'k-eye-glints';
      const gL = document.createElement('span');
      gL.className = 'k-glint';
      gL.style.cssText = 'left:315px;top:174px;width:9px;height:9px;';
      const gR = document.createElement('span');
      gR.className = 'k-glint';
      gR.style.cssText = 'left:389px;top:161px;width:8px;height:8px;';
      glints.appendChild(gL);
      glints.appendChild(gR);
      headGroup.appendChild(glints);

      // Soft warm cheek blush overlay (enhances petting / eating / dance)
      const blushL = document.createElement('div');
      blushL.className = 'k-blush';
      blushL.style.cssText = 'left:270px;top:196px;width:54px;height:30px;';
      const blushR = document.createElement('div');
      blushR.className = 'k-blush';
      blushR.style.cssText = 'left:384px;top:184px;width:44px;height:26px;';
      headGroup.appendChild(blushL);
      headGroup.appendChild(blushR);

      // Closed smiling eyelids layer extracted pixel-exact from warm edit
      this.elEyelids = this._makePart('eyelids', headGroup);
      this.elEyelids.style.opacity = '0';

      // Subtle jealous pout brow SVG overlay (warm dark brown, soft stroke)
      const jealousSvg = document.createElement('div');
      jealousSvg.className = 'k-brow-jealous';
      jealousSvg.innerHTML = `<svg viewBox="0 0 512 512" width="512" height="512">
        <path d="M294,158 Q318,166 340,170" fill="none" stroke="#6c4228" stroke-width="5.5" stroke-linecap="round" opacity="0.72"/>
        <path d="M409,147 Q391,154 374,157" fill="none" stroke="#6c4228" stroke-width="5" stroke-linecap="round" opacity="0.72"/>
      </svg>`;
      headGroup.appendChild(jealousSvg);

      // Accessory slot INSIDE headGroup so crown/bow/hat tilt & flip organically!
      const accSlot = document.createElement('div');
      accSlot.className = 'k-accessory-slot';
      headGroup.appendChild(accSlot);

      // Strawberry cake slice prop (visible during EAT)
      const cakeProp = document.createElement('div');
      cakeProp.className = 'k-cake-prop';
      const cm = ATLAS_META.layers.prop_cake;
      const cw = 118;
      const ch = Math.round(cw * (cm.ah / cm.aw));
      cakeProp.style.width = `${cw}px`;
      cakeProp.style.height = `${ch}px`;
      cakeProp.style.backgroundImage = `url('${this.atlasUrl}')`;
      cakeProp.style.backgroundSize = `${(ATLAS_META.atlasW * cw / cm.aw).toFixed(2)}px ${(ATLAS_META.atlasH * ch / cm.ah).toFixed(2)}px`;
      cakeProp.style.backgroundPosition = `-${(cm.ax * cw / cm.aw).toFixed(2)}px -${(cm.ay * ch / cm.ah).toFixed(2)}px`;
      squashWrap.appendChild(cakeProp);

      // Hitboxes (body = drag / tap, head = petting stroke!)
      const bodyHit = document.createElement('div');
      bodyHit.className = 'k-body-hitbox';
      bodyHit.setAttribute('role', 'button');
      bodyHit.setAttribute('tabindex', '0');
      bodyHit.setAttribute('aria-label', 'اسحبي القطة أو انقري عليها للتفاعل');
      rigStage.appendChild(bodyHit);

      const petHit = document.createElement('div');
      petHit.className = 'k-pet-hitbox';
      petHit.setAttribute('role', 'button');
      petHit.setAttribute('tabindex', '0');
      petHit.setAttribute('aria-label', 'امسحي رأس القطة للتدليل والخُرخُرة');
      headGroup.appendChild(petHit);

      // Speech bubble mounted directly on stage (outside actor stacking context & flipWrap)
      const speech = document.createElement('div');
      speech.className = 'k-speech';

      // Live screen reader region
      const sr = document.createElement('div');
      sr.className = 'k-sr-live';
      sr.setAttribute('aria-live', 'polite');
      actor.appendChild(sr);

      // Particle FX overlay mounted on body
      const fx = document.createElement('div');
      fx.className = 'k-fx-layer';

      this.mount.appendChild(actor);
      this.mount.appendChild(speech);
      document.body.appendChild(fx);

      this.elActor = actor;
      this.elScaleBox = scaleBox;
      this.elShadow = shadow;
      this.elFlip = flipWrap;
      this.elSquash = squashWrap;
      this.elHeadGroup = headGroup;
      this.elGlints = glints;
      this.elBlush = [blushL, blushR];
      this.elJealous = jealousSvg;
      this.elAcc = accSlot;
      this.elCake = cakeProp;
      this.elBodyHit = bodyHit;
      this.elPetHit = petHit;
      this.elSpeech = speech;
      this.elSr = sr;
      this.elFx = fx;

      this.setAccessory(this.accessory);
    }

    _bindInteractions() {
      // Dedicated head PETTING gesture (touch/mouse stroke or tap)
      this.elPetHit.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.stopPropagation();
        this.petPointerId = e.pointerId;
        this.petLastX = e.clientX;
        this.petLastY = e.clientY;
        this.petStrokeDist = 0;
        this.isPettingActive = true;
        this.elPetHit.setPointerCapture(e.pointerId);
        this.triggerPetting(1800);
      });
      this.elPetHit.addEventListener('pointermove', (e) => {
        if (!this.isPettingActive || e.pointerId !== this.petPointerId) return;
        e.stopPropagation();
        const dx = e.clientX - this.petLastX;
        const dy = e.clientY - this.petLastY;
        this.petStrokeDist += Math.hypot(dx, dy);
        this.petLastX = e.clientX;
        this.petLastY = e.clientY;
        this.setLookTarget(e.clientX, e.clientY);
        this.pettingUntil = Math.max(this.pettingUntil, this.clock + 1.35);
        this.audio.startPurr(1300);
        if (this.petStrokeDist > 26) {
          this.petStrokeDist = 0;
          this.spawnHeartAtHead(1);
        }
      });
      const endPet = () => {
        this.isPettingActive = false;
        this.petPointerId = null;
      };
      this.elPetHit.addEventListener('pointerup', endPet);
      this.elPetHit.addEventListener('pointercancel', endPet);
      this.elPetHit.addEventListener('lostpointercapture', endPet);
      this.elPetHit.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.triggerPetting(2100);
        }
      });

      // Body DRAG gesture with pointer capture & inertia tilt
      this.elBodyHit.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.stopPropagation();
        const mRect = this.mount.getBoundingClientRect();
        this.dragOffsetX = (e.clientX - mRect.left) - this.x;
        this.dragOffsetY = (e.clientY - mRect.top) - this.y;
        this.lastPointerX = e.clientX;
        this.lastPointerTime = performance.now();
        this.dragMoved = false;
        this.dragged = true;
        this.arcActive = false;
        this.elBodyHit.classList.add('dragging');
        this.elBodyHit.setPointerCapture(e.pointerId);
        this.setState('DRAGGED', 0);
      });
      this.elBodyHit.addEventListener('pointermove', (e) => {
        if (!this.dragged) return;
        e.stopPropagation();
        const mRect = this.mount.getBoundingClientRect();
        const nx = (e.clientX - mRect.left) - this.dragOffsetX;
        const ny = (e.clientY - mRect.top) - this.dragOffsetY;
        const now = performance.now();
        const dtm = Math.max(0.008, (now - this.lastPointerTime) / 1000);
        this.vx = damp(this.vx, (e.clientX - this.lastPointerX) / dtm, 16, dtm);
        this.lastPointerX = e.clientX;
        this.lastPointerTime = now;
        if (Math.hypot(nx - this.x, ny - this.y) > 4) this.dragMoved = true;
        this.x = clamp(nx, this.bounds.minX, this.bounds.maxX);
        this.y = clamp(ny, this.bounds.minY, this.bounds.maxY);
        this.targetX = this.x;
        this.targetY = this.y;
        if (Math.abs(this.vx) > 45) this.facing = this.vx > 0 ? 1 : -1;
      });
      const endDrag = () => {
        if (!this.dragged) return;
        this.dragged = false;
        this.elBodyHit.classList.remove('dragging');
        if (this.dragMoved) {
          // Cute gravity drop bounce on release
          this.jumpY = Math.max(this.jumpY, 24);
          this.jumpVy = 40;
          this.setState('IDLE', 0);
          this.say('وصلت بأمان، هيا نكمل اللعب', 2200);
          this.elSr.textContent = 'تحركت القطة إلى موضع جديد';
        } else {
          this.setState('SURPRISED', 1.2);
          this.audio.playChime([587.3, 880], 0.04);
          this.say('مياو! امسحي رأسي لأخرخر لكِ', 2400);
        }
      };
      this.elBodyHit.addEventListener('pointerup', endDrag);
      this.elBodyHit.addEventListener('pointercancel', endDrag);
      this.elBodyHit.addEventListener('lostpointercapture', endDrag);
    }

    setScale(s) {
      this.scale = s;
      this.elScaleBox.style.transform = `scale(${s})`;
      this.updateBounds();
      this.applyTransformNow();
    }

    setFacing(dir) {
      this.facing = dir >= 0 ? 1 : -1;
      this.elFlip.style.transform = `scaleX(${this.facing})`;
    }

    setAccessory(key) {
      this.accessory = key || 'none';
      const cfg = ACCESSORY_LAYOUT[this.accessory];
      if (!cfg) {
        this.elAcc.style.opacity = '0';
        this.elAcc.style.backgroundImage = 'none';
        return;
      }
      const m = ATLAS_META.layers[cfg.layer];
      const w = cfg.w;
      const h = Math.round(w * (m.ah / m.aw));
      this.elAcc.style.width = `${w}px`;
      this.elAcc.style.height = `${h}px`;
      this.elAcc.style.left = `${cfg.left}px`;
      this.elAcc.style.top = `${cfg.top}px`;
      this.elAcc.style.backgroundImage = `url('${this.atlasUrl}')`;
      this.elAcc.style.backgroundSize = `${(ATLAS_META.atlasW * w / m.aw).toFixed(2)}px ${(ATLAS_META.atlasH * h / m.ah).toFixed(2)}px`;
      this.elAcc.style.backgroundPosition = `-${(m.ax * w / m.aw).toFixed(2)}px -${(m.ay * h / m.ah).toFixed(2)}px`;
      this.elAcc.style.transform = `rotate(${cfg.rot}deg)`;
      this.elAcc.style.opacity = '1';
    }

    setLookTarget(pageX, pageY) {
      this.lookTarget = { x: pageX, y: pageY };
    }

    /** Compute mount bounds & safeZones ONLY on resize or stage change (zero rAF reflow!) */
    updateBounds() {
      const mRect = this.mount.getBoundingClientRect();
      const halfW = 190 * this.scale;
      const topPad = 140 * this.scale;
      this.bounds = {
        minX: Math.max(halfW * 0.55, 58),
        maxX: Math.max(120, mRect.width - Math.max(halfW * 0.55, 68)),
        minY: Math.max(topPad, 118),
        maxY: Math.max(180, mRect.height - 46)
      };
      this.mountRect = mRect;
    }

    setSafeZones(selectorsOrRects = []) {
      const mRect = this.mount.getBoundingClientRect();
      this.mountRect = mRect;
      const zones = [];
      for (const item of selectorsOrRects) {
        if (typeof item === 'string') {
          document.querySelectorAll(item).forEach((el) => {
            const r = el.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) {
              zones.push({
                left: r.left - mRect.left - 18,
                right: r.right - mRect.left + 18,
                top: r.top - mRect.top - 18,
                bottom: r.bottom - mRect.top + 18
              });
            }
          });
        } else if (item && typeof item.left === 'number') {
          zones.push(item);
        }
      }
      this.safeZones = zones;
      // Gently nudge out if currently standing inside a safeZone
      const safePt = this._clampOutOfSafeZones(this.x, this.y);
      if (Math.hypot(safePt.x - this.x, safePt.y - this.y) > 4) {
        this.walkTo(safePt.x, safePt.y);
      }
    }

    _clampOutOfSafeZones(tx, ty) {
      let x = clamp(tx, this.bounds.minX, this.bounds.maxX);
      let y = clamp(ty, this.bounds.minY, this.bounds.maxY);
      const padH = 380 * this.scale;
      const padW = 190 * this.scale;
      for (const z of this.safeZones) {
        const hitX = (x + padW * 0.6) > z.left && (x - padW * 0.6) < z.right;
        const hitY = y > z.top && (y - padH) < z.bottom;
        if (hitX && hitY) {
          // Pick closest edge clearly outside safeZone
          const dists = [
            { d: Math.abs((z.bottom + padH + 8) - y), nx: x, ny: z.bottom + padH + 8 },
            { d: Math.abs(y - (z.top - 8)), nx: x, ny: z.top - 8 },
            { d: Math.abs(x - (z.left - padW * 0.65)), nx: z.left - padW * 0.65, ny: y },
            { d: Math.abs((z.right + padW * 0.65) - x), nx: z.right + padW * 0.65, ny: y }
          ].filter(c => c.nx >= this.bounds.minX && c.nx <= this.bounds.maxX && c.ny >= this.bounds.minY && c.ny <= this.bounds.maxY);
          if (dists.length) {
            dists.sort((a, b) => a.d - b.d);
            x = dists[0].nx;
            y = dists[0].ny;
          } else {
            // Fallback: push to bottom floor clear of center box
            y = this.bounds.maxY;
          }
        }
      }
      return { x, y };
    }

    setState(newState, durationSec = 0) {
      const prev = this.state;
      this.state = newState;
      this.stateTime = 0;
      this.stateDuration = durationSec;

      if (newState === 'EAT') {
        this.elCake.classList.add('visible');
        this.audio.playChime([523.25, 659.25], 0.035);
      } else {
        this.elCake.classList.remove('visible');
      }

      if (newState === 'SURPRISED') {
        this.jumpVy = 320;
        this.sx = 0.90; this.sy = 1.13;
        this.sxSpring.x = 0.90; this.sxSpring.v = 0.9;
        this.sySpring.x = 1.13; this.sySpring.v = -1.1;
        this.audio.playChime([587.3, 880, 1046.5], 0.032);
      } else if (newState === 'WIND_BLOWN') {
        this.audio.playSoftHop();
      } else if (newState === 'DANCE') {
        this.audio.playChime([523.25, 659.25, 783.99, 1046.5], 0.04);
      } else if (newState === 'JUMP_ARC' && !this.arcActive) {
        this.jumpArcTo(this.x + this.facing * 52, this.y, { height: 108, duration: 0.68 });
      }

      if (prev !== newState) {
        const srLabels = {
          IDLE: 'القطة في وضع السكون',
          WALK: 'القطة تمشي',
          SURPRISED: 'القطة متفاجئة',
          EAT: 'القطة تأكل الكعكة',
          WIND_BLOWN: 'القطة تواجه نفخة ريح',
          JEALOUS: 'القطة غيورة بلطف',
          JUMP_ARC: 'القطة تقفز بقوس',
          DANCE: 'القطة ترقص فرحاً',
          DRAGGED: 'القطة قيد السحب',
          PETTING: 'القطة تستمتع بمسح الرأس وتخرخر'
        };
        if (this.elSr && srLabels[newState]) this.elSr.textContent = srLabels[newState];
        this.onStateChange(newState);
      }
    }

    triggerPetting(durationMs = 2400) {
      this.pettingUntil = this.clock + durationMs / 1000;
      this.audio.startPurr(durationMs);
      this.spawnHeartAtHead(3);
      this.eyelidOpacity = Math.max(this.eyelidOpacity, 0.85);
      this.blushOpacity = Math.max(this.blushOpacity, 0.72);
      if (this.state === 'IDLE' || this.state === 'WALK' || this.state === 'PETTING') {
        const prev = this.state;
        this.state = 'PETTING';
        this.stateTime = 0;
        this.stateDuration = durationMs / 1000;
        if (prev !== 'PETTING' && this.elSr) {
          this.elSr.textContent = 'القطة تستمتع بمسح الرأس وتخرخر';
        }
        this.onStateChange('PETTING');
      }
    }

    walkTo(tx, ty) {
      const safe = this._clampOutOfSafeZones(tx, ty);
      this.targetX = safe.x;
      this.targetY = safe.y;
      if (Math.abs(safe.x - this.x) > 4) this.setFacing(safe.x > this.x ? 1 : -1);
      this.arcActive = false;
      this.setState('WALK', 0);
    }

    jumpArcTo(tx, ty, opts = {}) {
      const safe = opts.ignoreSafeZones ? { x: clamp(tx, this.bounds.minX, this.bounds.maxX), y: clamp(ty, this.bounds.minY, this.bounds.maxY) } : this._clampOutOfSafeZones(tx, ty);
      this.arcStartX = this.x;
      this.arcStartY = this.y;
      this.arcEndX = safe.x;
      this.arcEndY = safe.y;
      this.arcPeakH = opts.height || 105;
      this.arcDur = opts.duration || 0.64;
      this.arcT = 0;
      this.arcActive = true;
      this.arcOnLand = opts.onLand || null;
      if (Math.abs(safe.x - this.x) > 4) this.setFacing(safe.x > this.x ? 1 : -1);
      // Anticipation squash
      this.sx = 1.14; this.sy = 0.84;
      this.sxSpring.x = 1.14; this.sxSpring.v = -1.2;
      this.sySpring.x = 0.84; this.sySpring.v = 1.4;
      this.state = 'JUMP_ARC';
      this.stateTime = 0;
      this.stateDuration = this.arcDur + 0.12;
      this.audio.playSoftHop();
      if (this.elSr) this.elSr.textContent = 'القطة تقفز بقوس';
      this.onStateChange('JUMP_ARC');
    }

    say(text, durationMs = 2800) {
      if (!text) return;
      this.elSpeech.textContent = text;
      this.elSpeech.classList.add('visible');
      this.speechVisible = true;
      // Measure once outside rAF (zero per-frame layout reflow)
      const r = this.elSpeech.getBoundingClientRect();
      this.speechW = r.width || Math.min(214, Math.max(84, text.length * 7.4));
      this.speechH = r.height || (text.length > 26 ? 56 : 36);
      this._placeSpeechBubble();
      if (this.speechTimer) clearTimeout(this.speechTimer);
      this.speechTimer = setTimeout(() => {
        this.elSpeech.classList.remove('visible');
        this.speechVisible = false;
      }, durationMs);
    }

    _placeSpeechBubble() {
      if (!this.speechVisible) return;
      const mRect = this.mountRect || { width: 390, height: 600 };
      const minX = 10;
      const maxX = Math.max(10, mRect.width - this.speechW - 10);
      const minY = 54;
      const maxY = Math.max(54, mRect.height - this.speechH - 36);

      const headScreenY = this.y - this.jumpY - 405 * this.scale;
      let bx = clamp(this.x - this.speechW * 0.5, minX, maxX);
      let by = headScreenY - this.speechH - 12;

      if (by < minY) {
        by = this.y - this.jumpY - 220 * this.scale;
        bx = this.x < mRect.width * 0.5
          ? Math.min(maxX, this.x + 115 * this.scale)
          : Math.max(minX, this.x - 115 * this.scale - this.speechW);
      }
      bx = clamp(bx, minX, maxX);
      by = clamp(by, minY, maxY);

      const hitsAny = (x, y) => this.safeZones.some((z) =>
        x < z.right && (x + this.speechW) > z.left && y < z.bottom && (y + this.speechH) > z.top
      );

      if (hitsAny(bx, by)) {
        const hitZ = this.safeZones.find((z) =>
          bx < z.right && (bx + this.speechW) > z.left && by < z.bottom && (by + this.speechH) > z.top
        );
        const candidates = [
          { x: bx, y: hitZ.top - this.speechH - 10 },
          { x: bx, y: hitZ.bottom + 10 },
          { x: hitZ.left - this.speechW - 10, y: by },
          { x: hitZ.right + 10, y: by }
        ];
        const picked = candidates.find((c) =>
          c.x >= minX && c.x <= maxX && c.y >= minY && c.y <= maxY && !hitsAny(c.x, c.y)
        );
        if (picked) {
          bx = picked.x;
          by = picked.y;
        } else {
          // Fallback: prefer below or above clamped within viewport
          const below = clamp(hitZ.bottom + 10, minY, maxY);
          const above = clamp(hitZ.top - this.speechH - 10, minY, maxY);
          by = (below > hitZ.bottom) ? below : above;
        }
      }
      bx = clamp(bx, minX, maxX);
      by = clamp(by, minY, maxY);
      this.elSpeech.style.transform = `translate3d(${bx.toFixed(1)}px, ${by.toFixed(1)}px, 0)`;
    }

    spawnHeartAtHead(count = 2) {
      if (this.reducedMotion) return;
      const mRect = this.mountRect || this.mount.getBoundingClientRect();
      for (let i = 0; i < count; i++) {
        const el = document.createElement('div');
        el.className = 'k-particle';
        const sz = 14 + Math.random() * 8;
        el.innerHTML = `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24"><path d="M12 21s-7-4.5-9.2-9C1.1 8.5 3.3 5 6.8 5c2 0 3.7 1.1 5.2 2.8C13.5 6.1 15.2 5 17.2 5c3.5 0 5.7 3.5 4 7-2.2 4.5-9.2 9-9.2 9z" fill="${i % 2 ? '#e88b9a' : '#d4a359'}" opacity="0.92"/></svg>`;
        this.elFx.appendChild(el);
        this.particles.push({
          el,
          x: mRect.left + this.x + (Math.random() - 0.5) * 90 * this.scale,
          y: mRect.top + this.y - this.jumpY - 340 * this.scale,
          vx: (Math.random() - 0.5) * 34,
          vy: -46 - Math.random() * 34,
          rot: (Math.random() - 0.5) * 24,
          life: 1,
          decay: 0.78 + Math.random() * 0.25,
          grav: -8
        });
      }
    }

    spawnLandingDust(count = 8) {
      if (this.reducedMotion) return;
      const mRect = this.mountRect || this.mount.getBoundingClientRect();
      for (let i = 0; i < count; i++) {
        const el = document.createElement('div');
        el.className = 'k-particle';
        const isStar = i % 2 === 0;
        if (isStar) {
          el.innerHTML = `<svg width="11" height="11" viewBox="0 0 24 24"><path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z" fill="#f3d79b"/></svg>`;
        } else {
          el.style.cssText = 'width:8px;height:8px;border-radius:50%;background:radial-gradient(circle, rgba(251,246,238,0.85), rgba(212,163,89,0));';
        }
        this.elFx.appendChild(el);
        const dir = (i / Math.max(1, count - 1)) * 2 - 1;
        this.particles.push({
          el,
          x: mRect.left + this.x + dir * 24 * this.scale,
          y: mRect.top + this.y - 6,
          vx: dir * (48 + Math.random() * 68),
          vy: -24 - Math.random() * 52,
          rot: Math.random() * 90,
          life: 1,
          decay: 1.55 + Math.random() * 0.45,
          grav: 160
        });
      }
    }

    _updateParticles(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= p.decay * dt;
        if (p.life <= 0) {
          p.el.remove();
          this.particles.splice(i, 1);
          continue;
        }
        p.vy += p.grav * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += 35 * dt;
        const sc = 0.65 + (1 - p.life) * 0.45;
        p.el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) rotate(${p.rot.toFixed(1)}deg) scale(${sc.toFixed(2)})`;
        p.el.style.opacity = Math.max(0, p.life).toFixed(3);
      }
    }

    _step(dt) {
      this.clock += dt;
      this.stateTime += dt;
      const rm = this.reducedMotion ? 0.35 : 1.0;

      // Auto-expire timed states
      if (this.stateDuration > 0 && this.stateTime >= this.stateDuration && !this.dragged && !this.arcActive && !this.isPettingActive) {
        if (this.state === 'EAT') {
          // Joyful little dance beat could be triggered externally; default smoothly to IDLE
          this.setState('IDLE', 0);
        } else {
          this.setState('IDLE', 0);
        }
      }

      // Auto-blink timer
      if (this.clock >= this.nextBlinkAt && this.blinkProgress < 0) {
        this.blinkProgress = 0;
        this.doubleBlinkQueued = Math.random() < 0.2;
        this.nextBlinkAt = this.clock + 2.5 + Math.random() * 2.5;
      }
      let blinkAlpha = 0;
      if (this.blinkProgress >= 0) {
        this.blinkProgress += dt / 0.16;
        if (this.blinkProgress >= 1) {
          this.blinkProgress = this.doubleBlinkQueued ? -0.05 : -1;
          if (this.doubleBlinkQueued) {
            this.doubleBlinkQueued = false;
            this.nextBlinkAt = this.clock + 0.18;
          }
        } else {
          blinkAlpha = Math.sin(this.blinkProgress * Math.PI);
        }
      }

      // Subtle ear twitch
      if (this.clock >= this.nextTwitchAt && this.twitchProgress < 0) {
        this.twitchProgress = 0;
        this.nextTwitchAt = this.clock + 3.6 + Math.random() * 3.4;
      }
      let twitchAngle = 0;
      if (this.twitchProgress >= 0) {
        this.twitchProgress += dt / 0.24;
        if (this.twitchProgress >= 1) this.twitchProgress = -1;
        else twitchAngle = Math.sin(this.twitchProgress * Math.PI * 2) * 9 * rm;
      }

      // Default targets for smooth damping
      let tSx = 1, tSy = 1, tBodyTilt = 0, tHeadTilt = 0, tHeadY = 0;
      let tEarL = 0, tEarR = 0, tTail = 0, tScarf = 0;
      let tEyeClose = blinkAlpha, tBlush = 0, tJealous = 0;
      let pawFL = 0, pawFR = 0, pawBL = 0, pawBR = 0;
      let pawFLy = 0, pawFRy = 0, pawBLy = 0, pawBRy = 0;

      // Subtle gaze tracking toward lookTarget (touch / cake / jar)
      let tGazeX = 0, tGazeY = 0;
      if (this.lookTarget && this.mountRect && (this.state === 'IDLE' || this.state === 'PETTING')) {
        const hx = this.mountRect.left + this.x;
        const hy = this.mountRect.top + this.y - 300 * this.scale;
        const dx = (this.lookTarget.x - hx) * this.facing;
        const dy = this.lookTarget.y - hy;
        const dist = Math.hypot(dx, dy) || 1;
        tGazeX = clamp((dx / dist) * 3.2, -3, 3);
        tGazeY = clamp((dy / dist) * 2.5, -2.5, 2.5);
        tHeadTilt += clamp(dy * 0.014, -5, 5) * rm;
      }

      // Gravity physics for vertical bounce (SURPRISED / DRAGGED release)
      if (!this.arcActive && !this.dragged && (this.jumpY > 0 || this.jumpVy > 0)) {
        this.jumpVy -= this.gravity * dt;
        this.jumpY += this.jumpVy * dt;
        if (this.jumpY <= 0) {
          this.jumpY = 0;
          if (Math.abs(this.jumpVy) > 150) {
            this.sx = 1.13; this.sy = 0.87;
            this.sxSpring.x = 1.13; this.sxSpring.v = 0.7;
            this.sySpring.x = 0.87; this.sySpring.v = -0.7;
            this.spawnLandingDust(6);
          }
          this.jumpVy = 0;
        }
      }

      // Check active petting window
      const pettingActive = this.clock < this.pettingUntil || this.state === 'PETTING';

      // ---- STATE MACHINE ----
      if (this.state === 'WALK') {
        const dx = this.targetX - this.x;
        const dy = this.targetY - this.y;
        const dist = Math.hypot(dx, dy);
        const speed = 155;
        if (dist > 4) {
          const stepDist = Math.min(dist, speed * dt);
          const vx = (dx / dist) * (stepDist / dt);
          this.x += (dx / dist) * stepDist;
          this.y += (dy / dist) * stepDist;
          if (Math.abs(dx) > 2) this.setFacing(dx > 0 ? 1 : -1);
          this.walkPhase += dt * 11.2;
          const s = Math.sin(this.walkPhase);
          const c = Math.cos(this.walkPhase);
          // Alternating quadruped walk cycle
          pawFL = s * 17; pawBR = s * 15;
          pawFR = -s * 17; pawBL = -s * 15;
          pawFLy = Math.min(0, -c * 12);
          pawBRy = Math.min(0, -c * 10);
          pawFRy = Math.min(0, c * 12);
          pawBLy = Math.min(0, c * 10);
          // Soft bounce + phase-lagged tail & scarf
          this.tailPhaseLag = damp(this.tailPhaseLag, Math.sin(this.walkPhase - 1.1) * 14, 10, dt);
          this.scarfPhaseLag = damp(this.scarfPhaseLag, 12 + Math.sin(this.walkPhase - 0.8) * 10, 10, dt);
          tTail = this.tailPhaseLag;
          tScarf = this.scarfPhaseLag;
          tHeadY = Math.abs(s) * -4;
          tBodyTilt = Math.sin(this.walkPhase * 2) * 1.4 + clamp(vx * 0.008, -2, 2);
          tSy = 1 + Math.abs(s) * 0.025;
          tSx = 1 - Math.abs(s) * 0.015;
          // Subtle foot dust on zero-crossing
          if (Math.sign(s) !== this.lastStepSign) {
            this.lastStepSign = Math.sign(s);
          }
        } else {
          this.setState('IDLE', 0);
        }
      } else if (this.state === 'JUMP_ARC') {
        if (this.arcActive) {
          this.arcT += dt / this.arcDur;
          const u = clamp(this.arcT, 0, 1);
          // Ease horizontal slightly while vertical follows pure parabolic gravity arc
          const eu = u;
          this.x = lerp(this.arcStartX, this.arcEndX, eu);
          this.y = lerp(this.arcStartY, this.arcEndY, eu);
          this.jumpY = 4 * this.arcPeakH * u * (1 - u);
          const slope = 1 - 2 * u; // +1 going up, -1 going down
          tBodyTilt = -slope * 9 * rm;
          tTail = slope * 20;
          tScarf = 22 + slope * 14;
          pawFL = -22 * Math.sin(u * Math.PI);
          pawFR = -14 * Math.sin(u * Math.PI);
          pawBL = 18 * Math.sin(u * Math.PI);
          pawBR = 22 * Math.sin(u * Math.PI);
          tSx = 0.92; tSy = 1.11;
          tEarL = -7; tEarR = 7;
          if (u >= 1) {
            this.arcActive = false;
            this.jumpY = 0;
            this.sx = 1.18; this.sy = 0.82; // crisp squash on landing
            this.sxSpring.x = 1.18; this.sxSpring.v = 0.8;
            this.sySpring.x = 0.82; this.sySpring.v = -0.8;
            this.spawnLandingDust(9);
            const cb = this.arcOnLand;
            this.arcOnLand = null;
            if (cb) cb();
            this.setState('IDLE', 0);
          }
        }
      } else if (this.state === 'SURPRISED') {
        const w = Math.sin(this.stateTime * 16);
        tEarL = -10; tEarR = 11;
        tTail = 22 + w * 4;
        tScarf = -12 + w * 8;
        tHeadTilt = -5;
        tHeadY = -8;
        tEyeClose = 0;
        tBlush = 0.28;
        tSy = 1.05; tSx = 0.96;
      } else if (this.state === 'EAT') {
        const bob = Math.sin(this.stateTime * 7.8);
        tHeadY = 14 + bob * 7;
        tHeadTilt = 11 + bob * 5;
        tBodyTilt = 2.5 + bob * 1.2;
        tTail = Math.sin(this.stateTime * 8) * 16 + 8;
        tScarf = 8 + bob * 4;
        tEarL = -4; tEarR = 5;
        tEyeClose = bob > -0.15 ? 1.0 : blinkAlpha;
        tBlush = 0.68;
        pawFL = -8 + bob * 5;
      } else if (this.state === 'WIND_BLOWN') {
        const flutter = Math.sin(this.stateTime * 22);
        const flutter2 = Math.sin(this.stateTime * 29 + 0.8);
        this.jumpY = 14 + Math.sin(this.stateTime * 5.2) * 8;
        tBodyTilt = -12 + flutter * 1.6;
        tHeadTilt = -9 + flutter2 * 2;
        tEarL = -18 + flutter * 4;
        tEarR = -15 + flutter2 * 4;
        tScarf = 46 + flutter * 16;
        tTail = -30 + flutter2 * 12;
        pawFL = -16 + flutter * 6;
        pawFR = -10 + flutter2 * 5;
        pawBR = 14; pawBL = 10;
        tEyeClose = 0.22;
      } else if (this.state === 'JEALOUS') {
        const sway = Math.sin(this.stateTime * 3.1);
        tHeadTilt = -10 + sway * 2.5;
        tBodyTilt = -2;
        tEarL = -14; tEarR = 14;
        tTail = Math.sin(this.stateTime * 4.5) * 20 - 8;
        tScarf = -4;
        tEyeClose = 0.14;
        tJealous = 1;
        tBlush = 0.3;
      } else if (this.state === 'DANCE') {
        const beat = this.stateTime * 8.4;
        const hop = Math.abs(Math.sin(beat));
        const sway = Math.sin(beat * 0.5);
        this.jumpY = hop * 22 * rm;
        tBodyTilt = sway * 7 * rm;
        tHeadTilt = -sway * 10 * rm;
        tHeadY = -hop * 4;
        tEarL = sway * 9; tEarR = -sway * 9;
        tTail = Math.sin(beat * 1.1) * 24;
        tScarf = -sway * 18 + 10;
        pawFL = -16 + Math.sin(beat) * 18;
        pawFR = -10 - Math.sin(beat) * 18;
        pawBL = Math.sin(beat) * 10;
        pawBR = -Math.sin(beat) * 10;
        tSx = 1 + (0.5 - hop) * 0.08;
        tSy = 1 - (0.5 - hop) * 0.08;
        tEyeClose = 0.94;
        tBlush = 0.72;
        this.danceSparkCd -= dt;
        if (this.danceSparkCd <= 0) {
          this.danceSparkCd = 0.42;
          this.spawnHeartAtHead(1);
        }
      } else if (this.state === 'DRAGGED') {
        this.jumpY = damp(this.jumpY, 34, 14, dt);
        tBodyTilt = clamp(this.vx * 0.025, -18, 18);
        tHeadTilt = clamp(-this.vx * 0.012, -8, 8);
        tScarf = clamp(-this.vx * 0.06, -34, 34) + Math.sin(this.clock * 7) * 5;
        tTail = clamp(-this.vx * 0.05, -28, 28) + Math.sin(this.clock * 6.5) * 9;
        pawFL = 14 + Math.sin(this.clock * 8) * 6;
        pawFR = 10 - Math.sin(this.clock * 8) * 6;
        pawBL = 18; pawBR = 16;
        tEarL = -6; tEarR = 6;
        tSx = 0.96; tSy = 1.05;
      } else {
        // IDLE — warm living breath, tail sway, ear twitch, gaze tracking
        const breath = Math.sin(this.clock * 2.1);
        tSy = 1 + breath * 0.016 * rm;
        tSx = 1 - breath * 0.008 * rm;
        tHeadY = -breath * 3.5 * rm;
        tTail = Math.sin(this.clock * 1.9) * 8.5 * rm;
        tScarf = Math.sin(this.clock * 1.7 - 0.6) * 3.8 * rm;
        tEarL = twitchAngle;
        tEarR = -twitchAngle * 0.4;
      }

      // Layer PETTING expression gently atop IDLE / WALK / PETTING
      if (pettingActive && this.state !== 'WIND_BLOWN' && this.state !== 'JEALOUS') {
        tEyeClose = Math.max(tEyeClose, 0.98);
        tBlush = Math.max(tBlush, 0.85);
        tHeadTilt += Math.sin(this.clock * 3.6) * 4.5 + 4;
        tHeadY += 4;
        tEarL -= 6; tEarR += 6;
        tTail += Math.sin(this.clock * 6.2) * 14;
        this.petHeartCd -= dt;
        if (this.petHeartCd <= 0) {
          this.petHeartCd = 0.55;
          this.spawnHeartAtHead(1);
        }
      }

      // Snappy sub-stepped springs for weight/overshoot + exponential damping for soft joints
      this.sx = springStep(this.sxSpring, tSx, dt, 260, 22, this.reducedMotion);
      this.sy = springStep(this.sySpring, tSy, dt, 260, 22, this.reducedMotion);
      this.bodyTilt = springStep(this.bodyTiltSpring, tBodyTilt, dt, 180, 20, this.reducedMotion);
      this.headTilt = springStep(this.headTiltSpring, tHeadTilt, dt, 200, 21, this.reducedMotion);
      this.headY = damp(this.headY, tHeadY, 12, dt);
      this.earLRot = damp(this.earLRot, tEarL, 14, dt);
      this.earRRot = damp(this.earRRot, tEarR, 14, dt);
      this.tailRot = damp(this.tailRot, tTail, 11, dt);
      this.scarfRot = damp(this.scarfRot, tScarf, 11, dt);
      this.gazeX = damp(this.gazeX, tGazeX, 10, dt);
      this.gazeY = damp(this.gazeY, tGazeY, 10, dt);
      this.eyelidOpacity = damp(this.eyelidOpacity, tEyeClose, 18, dt);
      this.blushOpacity = damp(this.blushOpacity, tBlush, 8, dt);
      this.jealousOpacity = damp(this.jealousOpacity, tJealous, 10, dt);

      // Apply GPU-composited transforms ONLY (zero left/top/layout mutations!)
      this.elTail.style.transform = `rotate(${this.tailRot.toFixed(2)}deg)`;
      this.elScarf.style.transform = `rotate(${this.scarfRot.toFixed(2)}deg)`;
      this.elEarL.style.transform = `rotate(${this.earLRot.toFixed(2)}deg)`;
      this.elEarR.style.transform = `rotate(${this.earRRot.toFixed(2)}deg)`;
      this.elHeadGroup.style.transform = `translate3d(0, ${this.headY.toFixed(2)}px, 0) rotate(${this.headTilt.toFixed(2)}deg)`;
      this.elGlints.style.transform = `translate3d(${this.gazeX.toFixed(2)}px, ${this.gazeY.toFixed(2)}px, 0)`;
      this.elGlints.style.opacity = (1 - this.eyelidOpacity * 0.92).toFixed(2);
      this.elEyelids.style.opacity = this.eyelidOpacity.toFixed(3);
      this.elBlush[0].style.opacity = this.blushOpacity.toFixed(3);
      this.elBlush[1].style.opacity = this.blushOpacity.toFixed(3);
      this.elJealous.style.opacity = this.jealousOpacity.toFixed(3);

      this.elPawFL.style.transform = `translate3d(0, ${pawFLy.toFixed(1)}px, 0) rotate(${pawFL.toFixed(1)}deg)`;
      this.elPawFR.style.transform = `translate3d(0, ${pawFRy.toFixed(1)}px, 0) rotate(${pawFR.toFixed(1)}deg)`;
      this.elPawBL.style.transform = `translate3d(0, ${pawBLy.toFixed(1)}px, 0) rotate(${pawBL.toFixed(1)}deg)`;
      this.elPawBR.style.transform = `translate3d(0, ${pawBRy.toFixed(1)}px, 0) rotate(${pawBR.toFixed(1)}deg)`;

      this.applyTransformNow();
      this._updateParticles(dt);
    }

    applyTransformNow() {
      // Position actor so (256, 486) ground anchor sits at (this.x, this.y)
      const tx = this.x - 256;
      const ty = this.y - 486;
      this.elActor.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
      this.elSquash.style.transform = `translate3d(0, ${(-this.jumpY / this.scale).toFixed(1)}px, 0) scale(${this.sx.toFixed(3)}, ${this.sy.toFixed(3)}) rotate(${this.bodyTilt.toFixed(2)}deg)`;
      // Ground shadow shrinks & fades with jump height
      const sScale = Math.max(0.36, 1 - this.jumpY / 260);
      const sOp = Math.max(0.16, 0.56 - this.jumpY / 320);
      this.elShadow.style.transform = `scale(${sScale.toFixed(3)}, ${(sScale * 0.92).toFixed(3)})`;
      this.elShadow.style.opacity = sOp.toFixed(3);
      if (this.speechVisible) this._placeSpeechBubble();
    }

    _resumeLoop() {
      if (this.destroyed || this.rafId || !this.isVisible || document.hidden) return;
      this.lastFrame = performance.now();
      this.fpsAcc = 0;
      this.fpsFrames = 0;
      this.fpsReportAt = this.lastFrame + 600;
      this.rafId = requestAnimationFrame(this._tick);
    }

    _pauseLoop() {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }

    _startLoop() {
      this._tick = (now) => {
        if (this.destroyed || !this.isVisible || document.hidden) {
          this.rafId = null;
          return;
        }
        const rawDt = (now - this.lastFrame) / 1000;
        this.lastFrame = now;
        const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
        this._step(dt);

        // Live FPS badge sampling
        this.fpsAcc += rawDt;
        this.fpsFrames++;
        if (now >= this.fpsReportAt) {
          const fps = Math.round(this.fpsFrames / Math.max(0.01, this.fpsAcc));
          this.onFpsSample(fps);
          this.fpsAcc = 0;
          this.fpsFrames = 0;
          this.fpsReportAt = now + 700;
        }
        this.rafId = requestAnimationFrame(this._tick);
      };

      if (typeof IntersectionObserver === 'function') {
        this._io = new IntersectionObserver((entries) => {
          const latest = entries[entries.length - 1];
          this.isVisible = latest.isIntersecting;
          if (this.isVisible) this._resumeLoop();
          else this._pauseLoop();
        }, { rootMargin: '120px 0px' });
        this._io.observe(this.mount);
      }

      this._onVisChange = () => {
        if (document.hidden) this._pauseLoop();
        else this._resumeLoop();
      };
      document.addEventListener('visibilitychange', this._onVisChange);

      this._resumeLoop();
    }

    handleResize() {
      this.updateBounds();
      this.x = clamp(this.x, this.bounds.minX, this.bounds.maxX);
      this.y = clamp(this.y, this.bounds.minY, this.bounds.maxY);
      this.applyTransformNow();
    }

    destroy() {
      this.destroyed = true;
      this._pauseLoop();
      if (this._io) { this._io.disconnect(); this._io = null; }
      if (this._onVisChange) { document.removeEventListener('visibilitychange', this._onVisChange); this._onVisChange = null; }
      if (this._rmMql && this._rmMql.removeEventListener && this._onRmChange) {
        this._rmMql.removeEventListener('change', this._onRmChange);
      }
      if (this.speechTimer) { clearTimeout(this.speechTimer); this.speechTimer = null; }
      this.audio.stopPurr(0.05);
      this.elActor.remove();
      this.elSpeech.remove();
      this.elFx.remove();
    }
  }

  global.NabaKitten25D = {
    create: (opts) => new KittenRig25D(opts),
    ATLAS_META
  };
})(window);
