/*
 * 소금 합성음: 화면에서 부르는 창구 (sogeum-sound.js)  v1.0  2026-12-27
 *
 *   import { SogeumSound } from './sogeum-sound.js';
 *   const sound = new SogeumSound({ notes: fingerings.notes });     // fingerings.json의 notes
 *   button.onclick = async () => {
 *     await sound.init();                    // 누르는 동작 안에서 한 번 부른다
 *     sound.play('H05', { dur: 0.9 });       // 번호(H05), 율명('청황', { system: '당악계' }), 미디 번호로 부른다
 *   };
 *
 * 소리는 옆에 둔 sogeum-engine.js가 그 자리에서 만든다. 소리 파일은 쓰지 않는다.
 * AudioWorklet을 쓸 수 있으면 그것으로, 아니면 ScriptProcessor로 같은 소리를 낸다.
 */
import { SogeumPlayer, makeRoomIR, noteParams, reverbGain, PRESETS, DEFAULT_PARAMS, VERSION } from './sogeum-engine.js';

export { PRESETS, DEFAULT_PARAMS, VERSION };

export class SogeumSound {
  /**
   * notes     운지 자료의 음 목록(id, name, system, midi, fingering)
   * a4        기준음(Hz). 기본 440
   * transpose 반음. -12면 한 옥타브 낮게 듣는다
   * reverb    공간의 울림 0~1. 기본 0.25
   * preset    'plain' 곧게, 'natural' 자연스럽게, 'yoseong' 요성
   */
  constructor(o = {}) {
    this.notes = o.notes || [];
    this.a4 = o.a4 ?? 440; this.transpose = o.transpose ?? 0; this.reverb = o.reverb ?? 0.25;
    this.params = { ...DEFAULT_PARAMS, ...PRESETS[o.preset || 'natural'], ...(o.params || {}) };
    this.engineUrl = o.engineUrl || new URL('./sogeum-engine.js', import.meta.url).href;
    this.ctx = o.context || null; this.backend = null; this.node = null; this.player = null; this._post = null;
  }

  get ready() { return !!this._post; }
  /** 오디오 시계의 지금 시각(초). 3D 동작과 맞출 때 이 값을 기준으로 쓴다 */
  get now() { return this.ctx ? this.ctx.currentTime : 0; }

  /** 소리 낼 준비를 한다. 누르는 동작(클릭, 터치, 키) 안에서 불러야 한다. 여러 번 불러도 된다 */
  init() {
    if (this._post && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    if (!this._init) this._init = this._setup().catch((e) => { this._init = null; throw e; });
    return this._init;
  }

  async _setup() {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) throw new Error('이 브라우저에서는 소리를 만들 수 없습니다(Web Audio를 지원하지 않음).');
    if (!this.ctx) this.ctx = new AC({ latencyHint: 'interactive' });
    const ctx = this.ctx;
    if (ctx.state !== 'running') await ctx.resume().catch(() => {});
    let node = null;
    if (ctx.audioWorklet && globalThis.AudioWorkletNode) {
      const direct = () => ctx.audioWorklet.addModule(this.engineUrl);
      const viaBlob = async () => {
        const url = URL.createObjectURL(new Blob([await (await fetch(this.engineUrl)).text()], { type: 'text/javascript' }));
        try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
      };
      for (const load of [direct, viaBlob]) {
        try {
          await load();
          node = new AudioWorkletNode(ctx, 'sogeum-synth', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
          this.backend = 'worklet'; break;
        } catch (e) { this.lastError = e; }
      }
    }
    let post;
    if (node) post = (m) => node.port.postMessage(m);
    else {
      const player = (this.player = new SogeumPlayer(ctx.sampleRate));
      node = ctx.createScriptProcessor(1024, 1, 1);
      node.onaudioprocess = (e) => player.process(e.outputBuffer.getChannelData(0), e.playbackTime ?? ctx.currentTime);
      post = (m) => player.post(m); this.backend = 'script';
    }
    // 소리의 길: 엔진 → (그대로) → 출력,  엔진 → 공간의 울림 → 출력
    const master = (this.master = ctx.createGain()), wet = (this.wet = ctx.createGain()), conv = ctx.createConvolver();
    const ir = makeRoomIR(ctx.sampleRate), buf = ctx.createBuffer(2, ir[0].length, ctx.sampleRate);
    buf.getChannelData(0).set(ir[0]); buf.getChannelData(1).set(ir[1]);
    conv.normalize = false; conv.buffer = buf; wet.gain.value = reverbGain(this.reverb);
    node.connect(master); node.connect(conv); conv.connect(wet); wet.connect(master); master.connect(ctx.destination);
    this.node = node; this._post = post;
    post({ type: 'params', params: this.params });
    return this;
  }

  /** 음을 찾는다. key: 번호('H05'), 율명('청황'), 미디 번호(87), 또는 음 자료 그대로 */
  find(key, system) {
    if (key && typeof key === 'object') return key;
    if (typeof key === 'number') return { id: `M${key}`, midi: key, fingering: null };
    return this.notes.find((n) => (n.id === key || n.name === key) && (!system || n.system === system)) || null;
  }

  _need() { if (!this._post) throw new Error('먼저 init()을 불러 주세요(누르는 동작 안에서).'); }

  /**
   * 음을 시작한다. 끝낼 때까지 이어진다.
   * o.artic  'tongue' 혀로 끊어 시작(기본), 'soft' 부드럽게 시작, 'legato' 숨을 끊지 않고 이어서
   * o.level  세기 0.5~1.2 (기본 1),  o.when 시작할 시각(오디오 시계, 초. 없으면 바로),  o.system 율명으로 부를 때의 '향악계' 또는 '당악계'
   */
  noteOn(key, o = {}) {
    this._need();
    const n = this.find(key, o.system);
    if (!n) throw new Error(`소금 운지표에 없는 음입니다: ${key}`);
    this._post({ type: 'on', t: o.when ?? 0, note: noteParams(n, { a4: this.a4, transpose: o.transpose ?? this.transpose, level: o.level ?? 1, artic: o.artic || 'tongue' }) });
    return n;
  }

  /** 음을 끝낸다. o.release가 'stop'이면 혀로 막듯이 짧게 끝낸다 */
  noteOff(o = {}) { this._need(); this._post({ type: 'off', t: o.when ?? 0, release: o.release, tau: o.tau }); }

  /** 음 하나를 정한 길이만큼 낸다 */
  play(key, o = {}) {
    const t = o.when ?? this.now, n = this.noteOn(key, { ...o, when: t });
    this.noteOff({ when: t + (o.dur ?? 0.8), release: o.release });
    return n;
  }

  /**
   * 여러 음을 차례로 낸다. items: ['H01', 'H02', ...] 또는 [{ key, dur, artic, level, system }]
   * o.step 한 음의 길이(기본 0.9초),  o.artic 둘째 음부터의 시작 방법,  o.when 첫 음의 시각
   * 돌려주는 값: { start, end, times }  (오디오 시계 기준. 3D 동작을 이 시각에 맞추면 된다)
   */
  playSeq(items, o = {}) {
    this._need();
    const step = o.step ?? 0.9, start = o.when ?? this.now + 0.06, times = []; let t = start;
    items.forEach((it, i) => {
      const x = it && typeof it === 'object' && 'key' in it ? it : { key: it };
      this.noteOn(x.key, { system: x.system ?? o.system, level: x.level ?? o.level, transpose: o.transpose, when: t, artic: x.artic || (i === 0 ? 'tongue' : o.artic || 'tongue') });
      times.push(t); t += x.dur ?? step;
    });
    this.noteOff({ when: t - 0.04 });
    return { start, end: t, times };
  }

  /** 예약한 것을 모두 지우고 바로 조용히 한다 */
  stop() { if (this._post) this._post({ type: 'panic' }); }

  /** 조절 값을 바꾼다(숨소리 breath, 밝기 bright, 음량 volume, 떨림 vibDepth·vibRate 등). 소리 나는 중에도 된다 */
  set(o) { Object.assign(this.params, o); if (this._post) this._post({ type: 'params', params: o }); }
  /** 떨림 묶음을 고른다: 'plain', 'natural', 'yoseong' */
  preset(name) { if (PRESETS[name]) this.set(PRESETS[name]); }
  /** 공간의 울림 0~1 */
  setReverb(r) { this.reverb = r; if (this.wet) this.wet.gain.setTargetAtTime(reverbGain(r), this.ctx.currentTime, 0.03); }

  /** 파형이나 스펙트럼을 그릴 때 쓰는 분석기 */
  analyser(fftSize = 4096) { this._need(); const a = this.ctx.createAnalyser(); a.fftSize = fftSize; a.smoothingTimeConstant = 0.6; this.master.connect(a); return a; }

  /** 쓰던 것을 모두 닫는다 */
  async dispose() {
    this.stop(); try { this.node?.disconnect(); this.master?.disconnect(); } catch {}
    if (this.node && 'onaudioprocess' in this.node) this.node.onaudioprocess = null;
    this._post = null; this._init = null; this.node = null;
  }
}
