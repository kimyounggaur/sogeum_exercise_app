/*
 * 소금 합성음 엔진 (sogeum-engine.js)  v1.0  2026-12-27
 *
 * 소리 파일 없이 그 자리에서 소금 소리를 만든다. 이 파일 하나를 AudioWorklet, 주 스레드, Node가 함께 쓴다.
 *
 * 소리의 구성
 *   1. 관의 떨림: 배음을 하나씩 더한다(가산 합성). 음높이와 부는법(평취, 역취)에 따라 배음의 크기가 다르고,
 *      숨이 세지면 높은 배음이 먼저 커진다.
 *   2. 숨소리: 흰 잡음을 '관의 공명'(되먹임 빗살 여과기)에 통과시킨 소리와 취구에서 나는 바람 소리를 섞는다.
 *      관의 공명은 그 운지로 낼 수 있는 가장 낮은 음(저취)에 맞춘다. 그래서 평취는 한 옥타브 아래,
 *      역취는 두 옥타브 아래부터 숨소리의 봉우리가 생긴다.
 *   3. 숨의 세기: 혀를 떼는 순간의 숨소리, 음이 자리 잡는 시간, 숨에 따라 조금 달라지는 음높이, 음을 끝낼 때의 꼬리.
 *   4. 사람이 부는 흔들림: 음높이와 숨의 잔 흔들림, 배음마다 다른 흔들림, 떨림(요성).
 *
 * 음높이는 위상을 직접 쌓아 만들기 때문에 표본화 주파수와 상관없이 정확하다.
 */

const TAU = 6.283185307179586;
const KMAX = 16;             // 배음 수의 상한
const CB = 32;               // 제어 주기(표본 수)
const COMB_N = 4096;         // 관 공명 지연선의 길이(2의 거듭제곱)
const LN2_1200 = Math.LN2 / 1200;

export const VERSION = '1.0.0';

/** 조절 값의 기본 */
export const DEFAULT_PARAMS = {
  volume: 0.8,     // 음량 0~1
  breath: 0.5,     // 숨소리 0~1 (0.5가 기준, 0이면 숨소리 없음)
  bright: 0.5,     // 밝기 0~1 (0.5가 기준)
  vibDepth: 7,     // 떨림 폭. 센트, 가운데에서 한쪽까지
  vibRate: 5.2,    // 떨림이 자리 잡았을 때의 빠르기(Hz)
  vibStart: 0.62,  // 떨림을 시작할 때의 빠르기(자리 잡았을 때의 몇 배인지)
  vibDelay: 0.45,  // 음이 시작되고 떨림이 나오기까지(초)
  vibGrow: 0.7,    // 떨림이 다 커지는 데 걸리는 시간(초)
  drift: 1,        // 사람이 부는 듯한 잔 흔들림 0~1
  crack: 1,        // 혀로 시작할 때 아래 공명이 잠깐 섞이는 정도 0~1
  press: 1,        // 숨의 세기 0.5~1.3. 소리 나는 중에 바꾸면 크기와 밝기가 함께 달라진다
};

/** 떨림 묶음: 곧게, 자연스럽게, 요성 */
export const PRESETS = {
  plain:   { vibDepth: 0,  vibRate: 5.2, vibStart: 0.62, vibDelay: 0.45, vibGrow: 0.7, drift: 0.7 },
  natural: { vibDepth: 7,  vibRate: 5.2, vibStart: 0.62, vibDelay: 0.45, vibGrow: 0.7, drift: 1 },
  yoseong: { vibDepth: 30, vibRate: 6.0, vibStart: 0.55, vibDelay: 0.5,  vibGrow: 1.0, drift: 1 },
};

/**
 * 운지마다 관이 가장 낮게 울리는 높이(저취에 해당하는 음, 미디 번호).
 * 평취 음에서 한 옥타브를 내려 구했고, 역취에만 쓰이는 운지는 가까운 운지에서 어림했다.
 */
export const TUBE_MIDI = {
  '111111': 70, '111110': 72, '111101': 73, '111100': 74, '111000': 75, '110000': 77, '101000': 78, '100000': 79,
  '011001': 80, '000000': 81, '011111': 70, '100001': 79, '000001': 80, '110001': 77, '001000': 78,
};

export function midiToHz(midi, a4 = 440) { return a4 * Math.pow(2, (midi - 69) / 12); }

/**
 * 운지 자료의 음 하나를 엔진이 쓰는 값으로 바꾼다.
 * note = { midi(실제 소리), fingering }. transpose는 반음(-12면 한 옥타브 낮게).
 * mode는 관의 몇째 공명으로 소리 나는지다(평취 2, 역취 4가 보통).
 */
export function noteParams(note, { a4 = 440, transpose = 0, level = 1, artic = 'tongue' } = {}) {
  const midi = note.midi + transpose;
  const tube = TUBE_MIDI[note.fingering] ?? note.midi - 12;
  const mode = Math.max(1, Math.round(Math.pow(2, (midi - tube) / 12)));
  const f0 = midiToHz(midi, a4);
  return { f0, mode, tubeHz: f0 / mode, level, artic };
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// ---------- 여과기 계수 ----------
function biquad(type, f, q, fs) {
  const w = TAU * f / fs, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
  const b = type === 'lp' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : [(1 + c) / 2, -(1 + c), (1 + c) / 2];
  return [b[0] / a0, b[1] / a0, b[2] / a0, (-2 * c) / a0, (1 - al) / a0];
}
function biquadPower(co, w) {
  const c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
  const nr = co[0] + co[1] * c1 + co[2] * c2, ni = co[1] * s1 + co[2] * s2;
  const dr = 1 + co[3] * c1 + co[4] * c2, di = co[3] * s1 + co[4] * s2;
  return (nr * nr + ni * ni) / (dr * dr + di * di);
}
const onePoleK = (f, fs) => 1 - Math.exp(-TAU * f / fs);
const lpPower = (k, w) => { const r = 1 - k; return (k * k) / (1 - 2 * r * Math.cos(w) + r * r); };
const hpPower = (k, w) => { const r = 1 - k; return (r * r * (2 - 2 * Math.cos(w))) / (1 - 2 * r * Math.cos(w) + r * r); };

/** 천천히 흔들리는 값 */
class Wander {
  constructor(tau, sigma) { this.tau = tau; this.sigma = sigma; this.x = 0; }
  step(dt, g) { const k = dt / this.tau; this.x += -this.x * k + this.sigma * Math.sqrt(2 * k) * g; return this.x; }
}

// =====================================================================================
//  소금 한 대 (한 번에 한 음)
// =====================================================================================
export class SogeumSynth {
  constructor(sampleRate, seed = 20261227) {
    const fs = (this.fs = sampleRate);
    this.dt = CB / fs;
    this._s = (seed | 0) || 1;                 // 제어용 난수
    this._n = ((seed * 2654435761) | 0) || 7;  // 잡음용 난수
    this.p = { ...DEFAULT_PARAMS };

    // 음의 상태
    this.gate = false; this.pending = null; this.idle = true; this.cb = 0;
    this.phase = 0; this.inc = 0; this.dInc = 0; this.logF = Math.log(932); this.logFT = this.logF; this.glideTau = 0.005;
    this.env = 0; this.envTau = 0.01; this.os = 0; this.a = 0;
    this.tNote = 0; this.tAtt = 0; this.tDip = 1; this.dipLen = 0.03; this.dipDepth = 0;
    this.chiff = 0; this.chiffTau = 0.018; this.vibPhase = 0;
    this.ph2 = 0; this.sub = 0; this.dSub = 0; this.subPeak = 0; this.subTau = 0.012; this.tSub = 1;
    this.level = 1; this.mode = 2; this.f0 = 932; this.tauBuild = 0.02; this.tauDecay = 0.01;
    this.noteGain = 1; this.noteGainT = 1; this.noiseRel = 0.05; this.noiseRelT = 0.05;
    this.master = 0; this.dMaster = 0; this.press = 1;

    // 배음
    this.l2 = new Float64Array(KMAX + 1); this.dyn = new Float64Array(KMAX + 1);
    this.cosT = new Float64Array(KMAX + 1); this.sinT = new Float64Array(KMAX + 1);
    for (let k = 1; k <= KMAX; k++) {
      this.l2[k] = Math.log2(k); this.dyn[k] = 0.55 * Math.pow(k - 1, 0.75);
      const th = k === 1 ? 0 : (k * k * 0.6180339887 * TAU) % TAU;   // 배음마다 정해 둔 위상
      this.cosT[k] = Math.cos(th); this.sinT[k] = Math.sin(th);
    }
    this.base = new Float64Array(KMAX + 1).fill(-200); this.baseCur = new Float64Array(KMAX + 1).fill(-200);
    this.aC = new Float64Array(KMAX + 1); this.aS = new Float64Array(KMAX + 1);
    this.dC = new Float64Array(KMAX + 1); this.dS = new Float64Array(KMAX + 1); this.K = 0;
    this.flu = []; for (let k = 0; k <= KMAX; k++) this.flu.push(new Wander(0.12, Math.min(0.6 + 0.25 * k, 2.5)));

    // 흔들림
    this.wF1 = new Wander(0.6, 1.4); this.wF2 = new Wander(0.06, 0.8);       // 음높이(센트)
    this.wP1 = new Wander(0.35, 0.022); this.wP2 = new Wander(0.05, 0.009);  // 숨의 세기
    this.wN = new Wander(0.008, 1); this.wR = new Wander(0.4, 1);            // 숨소리의 펄럭임, 떨림 빠르기

    // 숨소리
    this.comb = new Float32Array(COMB_N); this.wi = 0; this.D = 100; this.DT = 100; this.dD = 0;
    this.kIn = onePoleK(6000, fs); this.kHp = onePoleK(300, fs); this.kLoop = onePoleK(5000, fs); this.gLoop = 0.74;   // 숨소리 봉우리의 날카로움(Q는 첫 공명에서 12쯤)
    this.loopDelay = (1 - this.kLoop) / this.kLoop;
    this.lpz = 0; this.hpz = 0; this.loop = 0;
    this.bqH = biquad('hp', 700, 0.7071, fs); this.bqL = biquad('lp', 9000, 0.7071, fs);
    this.h1 = 0; this.h2 = 0; this.l1 = 0; this.l2s = 0;
    this.gRes = 0; this.gAir = 0; this.dRes = 0; this.dAir = 0;
    let pa = 0, pc = 0; const N = 4096;
    for (let i = 0; i < N; i++) {
      const w = (Math.PI * (i + 0.5)) / N;
      pa += biquadPower(this.bqH, w) * biquadPower(this.bqL, w);
      const g2 = this.gLoop * this.gLoop * lpPower(this.kLoop, w) * (1 - (1 - Math.cos(w)) / 3);
      pc += (lpPower(this.kIn, w) * hpPower(this.kHp, w)) / (1 - g2);
    }
    this.mixAir = Math.sqrt(0.45) / Math.sqrt(pa / N);   // 두 길의 크기를 맞춘 뒤 힘을 45 : 55로 나눈다
    this.mixRes = Math.sqrt(0.55) / Math.sqrt(pc / N);
  }

  _rnd() { let x = this._s; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this._s = x; return (x >>> 0) * 2.3283064365386963e-10; }
  _gauss() { return (this._rnd() + this._rnd() + this._rnd() + this._rnd() - 2) * 1.7320508; }

  /** 조절 값을 바꾼다. 소리가 나는 중에 바꿔도 된다 */
  setParams(o) { for (const k in o) if (k in this.p && Number.isFinite(+o[k])) this.p[k] = +o[k]; }

  // 음에 따라 달라지는 값
  _setNote(n) {
    const fs = this.fs, f0 = n.f0, mode = n.mode || 2, x = Math.log2(f0 / 932.33);
    // 둘째 배음의 크기(dB). 높은 음일수록, 높은 공명으로 불수록 순음에 가까워진다
    // 저취(첫째 공명)는 한 옥타브 낮춰 들을 때만 쓴다
    const low = mode <= 1, h2 = low ? clamp(-9 - 2 * x, -30, -6) : clamp(-11 - 4 * x - (mode >= 3 ? 3 : 0), -30, -4), bend = low ? 1.45 : 1.25;
    for (let k = 1; k <= KMAX; k++) {
      const fk = k * f0; let db = k === 1 ? 0 : h2 * Math.pow(this.l2[k], bend);
      if (fk > 6000) db -= 6 * Math.log2(fk / 6000);                      // 지공이 받쳐 주지 못하는 높은 대역
      this.base[k] = fk < 0.45 * fs ? db : -200;
    }
    this.noteGainT = Math.pow(10, (x >= 0 ? -3.2 * x : -1 * x) / 20);       // 높은 음이 찌르지 않게 한 옥타브에 3.2dB씩 줄인다
    const nr = mode >= 3 ? -30 - 1.5 * (x - 1) : low ? -21 - 2 * (x + 1) : -25 - 2 * x;
    this.noiseRelT = Math.pow(10, nr / 20);                                // 소리에 견준 숨소리의 크기
    this.DT = clamp(fs / n.tubeHz - this.loopDelay, 2, COMB_N - 4);
    this.tauBuild = 0.012 + 8 / f0; this.tauDecay = 0.005 + 6 / f0;
    this.logFT = Math.log(f0); this.level = n.level ?? 1; this.mode = mode; this.f0 = f0;
  }

  /**
   * 음을 시작한다. n = { f0, mode, tubeHz, level, artic }
   * artic: 'tongue' 혀로 끊어 시작, 'soft' 숨으로 부드럽게 시작, 'legato' 숨을 끊지 않고 운지만 바꿈
   */
  noteOn(n) {
    const sounding = this.env > 0.06 || this.a > 0.03;
    if (n.artic === 'legato' && this.gate && sounding && !this.pending) { this._legato(n); return; }
    if (sounding) {             // 나던 음을 혀로 잠깐 막았다가 새 음을 시작한다
      this.pending = { note: n, wait: Math.round(0.014 * this.fs) }; this.gate = true; this.envTau = 0.003; return;
    }
    this._start(n);
  }

  _start(n) {
    const soft = n.artic === 'soft' || n.artic === 'legato';
    const silent = this.env < 1e-3 && this.a < 1e-3;
    this._setNote(n);
    this.logF = this.logFT;
    if (silent) {
      this.phase = 0; this.inc = (TAU * n.f0) / this.fs; this.baseCur.set(this.base);
      this.noteGain = this.noteGainT; this.noiseRel = this.noiseRelT; this.D = this.DT;
    }
    this.gate = true; this.idle = false; this.tNote = 0; this.tAtt = 0; this.vibPhase = 0;
    const v1 = 0.85 + 0.3 * this._rnd(), v2 = 0.8 + 0.45 * this._rnd();   // 불 때마다 조금씩 다르게
    this.envTau = (soft ? 0.028 : 0.007) * v1; this.os = soft ? 0 : 0.14 * v2;
    this.chiff += (soft ? 2.5 : 8) * v2; this.chiffTau = soft ? 0.03 : 0.018;
    // 아래 공명이 잠깐 섞인다. 역취(높은 공명)일수록 크고, 불 때마다 조금씩 다르다
    const db = (this.mode >= 3 ? -17 : -24) + (soft ? -8 : 0) + 4 * (this._rnd() * 2 - 1);
    this.subPeak = this.mode > 1 ? Math.pow(10, db / 20) : 0; this.subTau = this.mode >= 3 ? 0.016 : 0.012; this.tSub = 0;
  }

  _legato(n) {
    const prevMode = this.mode, prevF = this.f0;
    this._setNote(n);
    const semis = Math.abs(12 * Math.log2(n.f0 / prevF)), jump = prevMode !== this.mode;
    this.glideTau = 0.005; this.tDip = 0; this.dipLen = jump ? 0.036 : 0.026;
    this.dipDepth = clamp(0.2 + 0.03 * Math.min(semis, 8) + (jump ? 0.12 : 0), 0, 0.6);
    this.chiff += jump ? 2.2 : 1.2; this.chiffTau = 0.02;
    if (jump && this.mode > prevMode) { this.subPeak = Math.pow(10, (-22 + 3 * (this._rnd() * 2 - 1)) / 20); this.subTau = 0.012; this.tSub = 0; }
    this.tNote = 0; this.vibPhase = 0; this.gate = true;
  }

  /** 음을 끝낸다. release: 'stop'이면 혀로 막듯이 짧게, 아니면 숨을 풀어 끝낸다 */
  noteOff(o = {}) { this.gate = false; this.pending = null; this.envTau = o.release === 'stop' ? 0.012 : o.tau || 0.04; }

  /** 바로 조용히 한다 */
  panic() { this.gate = false; this.pending = null; this.envTau = 0.004; }

  // 제어 주기마다 한 번
  _control() {
    const p = this.p, dt = this.dt, fs = this.fs;
    if (this.pending) {
      this.pending.wait -= CB;
      if (this.pending.wait <= 0) { const n = this.pending.note; this.pending = null; this._start(n); }
    }
    this.tNote += dt; this.tAtt += dt;

    // 숨의 세기
    let target = 0;
    if (this.pending) target = 0.03; else if (this.gate) target = 1 + this.os * Math.exp(-this.tAtt / 0.035);
    this.env += (target - this.env) * (1 - Math.exp(-dt / this.envTau));
    this.idle = !this.gate && !this.pending && this.env < 2e-5 && this.a < 2e-5;

    // 떨림(요성)
    let vc = 0, va = 0; const tv = this.tNote - p.vibDelay;
    const wr = this.wR.step(dt, this._gauss());
    if (tv > 0 && p.vibDepth > 0) {
      const u = Math.min(1, tv / Math.max(0.05, p.vibGrow)), ext = p.vibDepth * u * u * (3 - 2 * u);
      const rate = p.vibRate * (p.vibStart + (1 - p.vibStart) * (1 - Math.exp(-tv / 0.9))) * (1 + 0.04 * wr);
      this.vibPhase += TAU * rate * dt; if (this.vibPhase > TAU) this.vibPhase -= TAU;
      const v = Math.sin(this.vibPhase) + 0.1 * Math.sin(2 * this.vibPhase + 0.7);
      vc = ext * v; va = ext * 0.006 * v;   // 음이 올라갈 때 조금 세지고 밝아진다
    }

    const wob = (this.wP1.step(dt, this._gauss()) + this.wP2.step(dt, this._gauss())) * p.drift;
    this.press += (clamp(p.press, 0.3, 1.5) - this.press) * (1 - Math.exp(-dt / 0.03));
    const P = Math.max(0, this.level * this.press * this.env * (1 + wob + va));

    // 관의 떨림이 자라고 잦아드는 것
    const ass = P > 0.2 ? Math.pow((P - 0.2) / 0.8, 0.9) : 0;
    this.a += (ass - this.a) * (1 - Math.exp(-dt / (ass > this.a ? this.tauBuild : this.tauDecay)));
    let dip = 1;
    if (this.tDip < this.dipLen) { dip = 1 - this.dipDepth * 0.5 * (1 - Math.cos((TAU * this.tDip) / this.dipLen)); this.tDip += dt; }

    // 음높이: 숨이 약하면 낮아지고 세면 조금 높아진다
    const cents = clamp(16 * Math.log(this.env < 0.05 ? 0.05 : this.env), -30, 6)
      + (this.wF1.step(dt, this._gauss()) + this.wF2.step(dt, this._gauss())) * p.drift + vc;
    this.logF += (this.logFT - this.logF) * (1 - Math.exp(-dt / this.glideTau));
    const f = Math.exp(this.logF + cents * LN2_1200);
    this.dInc = ((TAU * f) / fs - this.inc) / CB;

    // 배음의 크기
    const sm = 1 - Math.exp(-dt / 0.004);
    this.noteGain += (this.noteGainT - this.noteGain) * sm; this.noiseRel += (this.noiseRelT - this.noiseRel) * sm;
    const tilt = (p.bright - 0.5) * 12, Pdb = 20 * Math.log10(clamp(P, 0.05, 1.6)), kNy = (0.45 * fs) / f;
    const amp = this.idle ? 0 : this.a * dip * this.noteGain;
    let K = 0;
    for (let k = 1; k <= KMAX; k++) {
      this.baseCur[k] += (this.base[k] - this.baseCur[k]) * sm;
      let A = 0;
      if (amp > 0 && k < kNy && this.baseCur[k] > -90) {
        const fl = k > 1 ? this.flu[k].step(dt, this._gauss()) * p.drift : 0;
        A = amp * Math.pow(10, (this.baseCur[k] + tilt * this.l2[k] + this.dyn[k] * Pdb + fl) / 20);
      }
      const tc = A * this.cosT[k], ts = A * this.sinT[k];
      this.dC[k] = (tc - this.aC[k]) / CB; this.dS[k] = (ts - this.aS[k]) / CB;
      if (A > 1e-9 || Math.abs(this.aC[k]) + Math.abs(this.aS[k]) > 1e-9) K = k;
    }
    this.K = K;
    let sub = 0;
    if (this.tSub < 0.2) { sub = this.idle ? 0 : this.subPeak * p.crack * this.noteGain * this.level * (1 - Math.exp(-this.tSub / 0.003)) * Math.exp(-this.tSub / this.subTau) * Math.min(1, this.env * 1.5); this.tSub += dt; }
    this.dSub = (sub - this.sub) / CB;

    // 숨소리
    this.chiff *= Math.exp(-dt / this.chiffTau);
    const flut = 1 + 0.2 * clamp(this.wN.step(dt, this._gauss()), -2.5, 2.5);
    const nb = this.idle || p.breath <= 0 ? 0 : Math.pow(10, ((p.breath - 0.5) * 22) / 20) * this.noteGain * this.noiseRel * 0.7071 * Math.pow(P, 1.3) * flut;
    this.dRes = (nb * this.mixRes * (1 + this.chiff) - this.gRes) / CB;
    this.dAir = (nb * this.mixAir * (1 + 0.7 * this.chiff) - this.gAir) / CB;
    this.dD = ((this.DT - this.D) * (1 - Math.exp(-dt / 0.004))) / CB;
    this.dMaster = (p.volume * 0.3 - this.master) / CB;
  }

  /** out[off .. off+n)에 표본을 쓴다(한 채널) */
  render(out, off, n) {
    let i = off; const end = off + n;
    while (i < end) {
      if (this.cb === 0) { this._control(); this.cb = CB; }
      const m = Math.min(end - i, this.cb);
      if (this.idle && this.gRes === 0 && this.gAir === 0) { out.fill(0, i, i + m); this.master += this.dMaster * m; }
      else this._run(out, i, m);
      this.cb -= m; i += m;
    }
  }

  _run(out, off, m) {
    const aC = this.aC, aS = this.aS, dC = this.dC, dS = this.dS, buf = this.comb, mask = COMB_N - 1, K = this.K;
    const h = this.bqH, l = this.bqL, kIn = this.kIn, kHp = this.kHp, kLoop = this.kLoop, g = this.gLoop;
    const dInc = this.dInc, dD = this.dD, dRes = this.dRes, dAir = this.dAir, dMaster = this.dMaster, dSub = this.dSub;
    let ph = this.phase, ph2 = this.ph2, sub = this.sub, inc = this.inc, s = this._n, wi = this.wi, D = this.D, gRes = this.gRes, gAir = this.gAir, master = this.master;
    let lpz = this.lpz, hpz = this.hpz, loop = this.loop, h1 = this.h1, h2 = this.h2, l1 = this.l1, l2 = this.l2s;
    for (let i = off, e = off + m; i < e; i++) {
      // 배음 더하기: sin(kφ), cos(kφ)를 점화식으로 구한다
      const c1 = Math.cos(ph), s1 = Math.sin(ph), tc = 2 * c1;
      let sk1 = 0, ck1 = 1, sk = s1, ck = c1, tone = 0;
      for (let k = 1; k <= K; k++) {
        tone += aC[k] * sk + aS[k] * ck; aC[k] += dC[k]; aS[k] += dS[k];
        const sn = tc * sk - sk1, cn = tc * ck - ck1; sk1 = sk; ck1 = ck; sk = sn; ck = cn;
      }
      if (sub !== 0 || dSub !== 0) { tone += sub * Math.sin(ph2); sub += dSub; }
      ph += inc; ph2 += 0.5 * inc; inc += dInc; if (ph > TAU) ph -= TAU; if (ph2 > TAU) ph2 -= TAU;
      // 흰 잡음
      s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
      const w = s * 8.0654e-10;
      // 취구의 바람 소리
      const xa = h[0] * w + h1; h1 = h[1] * w - h[3] * xa + h2; h2 = h[2] * w - h[4] * xa;
      const ya = l[0] * xa + l1; l1 = l[1] * xa - l[3] * ya + l2; l2 = l[2] * xa - l[4] * ya;
      // 관의 공명을 거친 숨소리
      lpz += kIn * (w - lpz); hpz += kHp * (lpz - hpz);
      let rp = wi - D; if (rp < 0) rp += COMB_N;
      const i0 = rp | 0, yd = buf[i0] + (rp - i0) * (buf[(i0 + 1) & mask] - buf[i0]);
      loop += kLoop * (yd - loop);
      const yc = lpz - hpz + g * loop; buf[wi] = yc; wi = (wi + 1) & mask; D += dD;
      out[i] = (tone + ya * gAir + yc * gRes) * master;
      gAir += dAir; gRes += dRes; master += dMaster;
    }
    this.phase = ph; this.ph2 = ph2; this.sub = sub; this.inc = inc; this._n = s; this.wi = wi; this.D = D; this.gRes = gRes; this.gAir = gAir; this.master = master;
    this.lpz = lpz; this.hpz = hpz; this.loop = loop; this.h1 = h1; this.h2 = h2; this.l1 = l1; this.l2s = l2;
    if (this.idle) {   // 다 잦아들었으면 남은 값을 지운다
      if (Math.abs(gRes) < 1e-9 && Math.abs(gAir) < 1e-9) { this.gRes = 0; this.gAir = 0; this.dRes = 0; this.dAir = 0; }
    }
  }
}

// =====================================================================================
//  공간의 울림: 작은 연주홀의 충격 응답을 계산으로 만든다 (ConvolverNode에 넣어 쓴다)
// =====================================================================================
function filt(x, co) {
  const y = new Float64Array(x.length); let z1 = 0, z2 = 0;
  for (let i = 0; i < x.length; i++) { const v = co[0] * x[i] + z1; z1 = co[1] * x[i] - co[3] * v + z2; z2 = co[2] * x[i] - co[4] * v; y[i] = v; }
  return y;
}

/**
 * 좌우 두 채널의 충격 응답을 돌려준다. 같은 값(seed)이면 언제나 같은 응답이 나온다.
 * rt는 중간 대역의 잔향 시간(초). 낮은 대역은 조금 길고 높은 대역은 짧다.
 */
export function makeRoomIR(fs, { seconds = 1.7, rt = 1.05, seed = 20261227 } = {}) {
  const n = Math.round(seconds * fs), out = [new Float32Array(n), new Float32Array(n)];
  let s = (seed | 0) || 1;
  const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) * 2.3283064365386963e-10; };
  const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.7320508;
  const bands = [[0, 500, 1.12, 1], [500, 2000, 1, 1], [2000, 6000, 0.82, 0.9], [6000, 0, 0.5, 0.6]];   // 아래, 위(Hz), 잔향 배율, 크기
  const early = [[9.7, 14.9, 19.3, 24.1, 29.9, 36.7, 43.3, 52.1], [11.3, 13.7, 21.1, 26.3, 31.7, 38.9, 46.1, 55.3]];   // 첫 반사음(ms)
  for (let ch = 0; ch < 2; ch++) {
    const nz = new Float64Array(n), late = new Float64Array(n);
    for (let i = 0; i < n; i++) nz[i] = gauss();
    for (const [lo, hi, rm, gain] of bands) {
      let y = nz;
      if (hi) { const c = biquad('lp', hi, 0.7071, fs); y = filt(filt(y, c), c); }
      if (lo) { const c = biquad('hp', lo, 0.7071, fs); y = filt(filt(y, c), c); }
      const k = 6.9078 / (rt * rm * fs);
      for (let i = 0; i < n; i++) late[i] += y[i] * gain * Math.exp(-k * i);
    }
    // 반사가 드물다가 촘촘해지는 것을 흉내 내어 늦은 울림을 12ms부터 45ms에 걸쳐 올린다
    const t0 = 0.012 * fs, t1 = 0.045 * fs; let eLate = 0;
    for (let i = 0; i < n; i++) {
      if (i < t1) { const u = i < t0 ? 0 : (i - t0) / (t1 - t0); late[i] *= u * u * (3 - 2 * u); }
      const tail = (n - i) / (0.05 * fs); if (tail < 1) late[i] *= tail;        // 끝은 부드럽게 닫는다
      eLate += late[i] * late[i];
    }
    const o = out[ch], gl = 1 / Math.sqrt(eLate);
    for (let i = 0; i < n; i++) o[i] = late[i] * gl;
    let eEarly = 0; const taps = [];
    for (const ms of early[ch]) { const g = Math.pow(9 / ms, 1.1) * (rnd() < 0.5 ? -1 : 1); taps.push([Math.round((ms / 1000) * fs), g]); eEarly += g * g * (0.36 + 0.16 + 0.04); }
    const ge = Math.sqrt(0.35 / eEarly);   // 첫 반사음의 힘은 늦은 울림의 0.35배
    for (const [i, g] of taps) { o[i] += 0.6 * g * ge; o[i + 1] += 0.4 * g * ge; o[i + 2] += 0.2 * g * ge; }
    let e = 0; for (let i = 0; i < n; i++) e += o[i] * o[i];
    const gn = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) o[i] *= gn;       // 채널의 힘을 1로 맞춘다
  }
  return out;
}

/** 울림 조절 값(0~1)을 울림 쪽 음량으로 바꾼다 */
export const reverbGain = (r) => 0.6 * clamp(r, 0, 1);

// =====================================================================================
//  예약된 일을 시각에 맞춰 처리하는 틀 (AudioWorklet과 ScriptProcessor가 함께 쓴다)
// =====================================================================================
export class SogeumPlayer {
  constructor(sampleRate, seed) { this.fs = sampleRate; this.synth = new SogeumSynth(sampleRate, seed); this.q = []; }
  /** m = { type: 'on' | 'off' | 'params' | 'panic' | 'clear', t(초, 없으면 바로), ... } */
  post(m) {
    if (m.type === 'clear') { this.q.length = 0; return; }
    if (m.type === 'panic') { this.q.length = 0; this.synth.panic(); return; }
    const t = m.t ?? 0; let i = this.q.length;
    while (i > 0 && this.q[i - 1].t > t) i--;
    this.q.splice(i, 0, { ...m, t });
  }
  _apply(m) {
    if (m.type === 'on') this.synth.noteOn(m.note);
    else if (m.type === 'off') this.synth.noteOff(m);
    else if (m.type === 'params') this.synth.setParams(m.params);
  }
  /** t0(초)에서 시작하는 구간을 out에 쓴다 */
  process(out, t0) {
    const n = out.length, fs = this.fs; let pos = 0;
    while (pos < n) {
      let next = n;
      while (this.q.length) {
        const at = Math.round((this.q[0].t - t0) * fs);
        if (at <= pos) this._apply(this.q.shift()); else { if (at < n) next = at; break; }
      }
      this.synth.render(out, pos, next - pos); pos = next;
    }
  }
}

// AudioWorklet 안에서 불리면 처리기를 등록한다
if (typeof AudioWorkletProcessor !== 'undefined' && typeof registerProcessor === 'function') {
  const Processor = class extends AudioWorkletProcessor {
    constructor(options) {
      super();
      this.player = new SogeumPlayer(sampleRate, options && options.processorOptions ? options.processorOptions.seed : undefined);
      this.port.onmessage = (e) => this.player.post(e.data);
    }
    process(inputs, outputs) {
      const out = outputs[0];
      this.player.process(out[0], currentTime);
      for (let c = 1; c < out.length; c++) out[c].set(out[0]);
      return true;
    }
  };
  try { registerProcessor('sogeum-synth', Processor); } catch (e) { /* 같은 이름으로 이미 등록되어 있으면 그대로 둔다 */ }
}
