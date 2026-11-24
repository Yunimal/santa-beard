// Web Audio API — 효과음
// playReceipt():       반짝이 "샤라라~" (수염 영수증 등장)
// playHappyDing():     짧은 "띵!" (산타 happy 전환)
// playErrorBuzz():     "뿌뿌" 오류음 (소원 없이 수염 잡으려 할 때)
// playThud(v):         "툭/톡" (수염 바닥 낙하 — v: 볼륨 배율)
// playTick():          "띡" 클릭음 (탭/버튼)
// playCashierChime():  "챠킹!" (답장 도착 — 금전등록기 벨)

import { isMuted } from "./murmurAudio";
import { duckBgMusic } from "./bgMusic";
import { devLog } from "./devMode";

export interface SfxParams {
  receiptVolume:    number;
  receiptCount:     number;
  receiptFreqMin:   number;
  receiptFreqMax:   number;
  receiptDuration:  number;
  receiptWindVol:   number;
  receiptReverbWet: number;
  dingVolume:       number;
  dingPitch:        number;
  errorVolume:      number;
  errorFreq1:       number;
  errorFreq2:       number;
  thudVolume:       number;
  thudFreq:         number;
  tickVolume:       number;
  tickFreq:         number;
  dismissSadVolume: number;
  dismissSadPitch:  number;
  cashierVolume:    number;
  cashierPitch:     number;
  cashierDelay:     number;
  cashierBellGap:   number;
}

export const sfxParams: SfxParams = {
  receiptVolume:    0.30,
  receiptCount:     40,
  receiptFreqMin:   5000,
  receiptFreqMax:   9200,
  receiptDuration:  1.6,
  receiptWindVol:   0.01,
  receiptReverbWet: 0.30,
  dingVolume:       0.18,
  dingPitch:        1.65,
  errorVolume:      0.21,
  errorFreq1:       250,
  errorFreq2:       250,
  thudVolume:       0.22,
  thudFreq:         150,
  tickVolume:       0.15,
  tickFreq:         1700,
  dismissSadVolume: 0.18,
  dismissSadPitch:  1.1,
  cashierVolume:    0.25,
  cashierPitch:     1.0,
  cashierDelay:     0.5,
  cashierBellGap:   0.18,
};

let _ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!_ctx) {
    try { _ctx = new AudioContext(); } catch { return null; }
  }
  return _ctx;
}

// 반짝이 가루가 흩날리는 "샤라라~"
export function playReceipt(): void {
  if (isMuted()) return;
  const ctx = getCtx();
  if (!ctx) return;

  const run = () => {
    if (ctx.state !== "running") return;
    const p   = sfxParams;
    const now = ctx.currentTime;

    // ── 잔향 버스 (delay feedback) ──────────────────────────
    const reverbDelay = ctx.createDelay(1.0);
    reverbDelay.delayTime.value = 0.12;
    const reverbFB    = ctx.createGain();
    reverbFB.gain.value = Math.min(0.70, p.receiptReverbWet * 0.65);
    const reverbOut   = ctx.createGain();
    reverbOut.gain.value = p.receiptReverbWet * 0.35;
    reverbDelay.connect(reverbFB);
    reverbFB.connect(reverbDelay);
    reverbDelay.connect(reverbOut);
    reverbOut.connect(ctx.destination);

    // ── 바람 소리 (high bandpass noise) ────────────────────
    if (p.receiptWindVol > 0.001) {
      const windTotal = p.receiptDuration + 1.0;
      const bufLen    = Math.ceil(ctx.sampleRate * windTotal);
      const noiseBuf  = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const data      = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;

      const noiseNode = ctx.createBufferSource();
      noiseNode.buffer = noiseBuf;

      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 4200;
      bp.Q.value = 1.8;

      const windEnv = ctx.createGain();
      windEnv.gain.setValueAtTime(0, now);
      windEnv.gain.linearRampToValueAtTime(p.receiptWindVol, now + 0.30);
      windEnv.gain.setValueAtTime(p.receiptWindVol, now + p.receiptDuration);
      windEnv.gain.linearRampToValueAtTime(0, now + p.receiptDuration + 1.0);

      noiseNode.connect(bp);
      bp.connect(windEnv);
      windEnv.connect(ctx.destination);
      windEnv.connect(reverbDelay);

      noiseNode.start(now);
      noiseNode.stop(now + windTotal + 0.05);
    }

    // ── 반짝이 가루 ─────────────────────────────────────────
    const normVol    = p.receiptVolume / Math.sqrt(Math.max(1, p.receiptCount));
    const freqRange  = p.receiptFreqMax - p.receiptFreqMin;

    for (let i = 0; i < p.receiptCount; i++) {
      const r     = Math.random();
      const tNorm = Math.pow(r, 1.8);
      const t     = now + tNorm * p.receiptDuration;

      const freqLow = p.receiptFreqMin + tNorm * freqRange * 0.25;
      const freq    = freqLow + Math.random() * freqRange * 0.75;
      const vol     = normVol * (0.4 + Math.random() * 0.6);

      const attackSec = 0.010 + Math.random() * 0.010;
      const decayTC   = (0.065 + Math.random() * 0.070);

      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = freq;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(vol, t + attackSec);
      env.gain.setTargetAtTime(0.0001, t + attackSec, decayTC);

      osc.connect(env);
      env.connect(ctx.destination);
      env.connect(reverbDelay);

      const dur = attackSec + decayTC * 5 + 0.05;
      osc.start(t);
      osc.stop(t + dur);
    }
  };

  duckBgMusic(2200);
  if (ctx.state === "suspended") {
    ctx.resume().then(run).catch(() => {});
  } else {
    run();
  }
}

// "뿌뿌" 오류음 — 소원 없이 수염 잡으려 할 때
export function playErrorBuzz(): void {
  if (isMuted()) return;
  const ctx = getCtx();
  if (!ctx) return;

  const run = () => {
    if (ctx.state !== "running") return;
    const p = sfxParams;
    const now = ctx.currentTime;
    const notes = [
      { t: 0,     freq: p.errorFreq1 },
      { t: 0.110, freq: p.errorFreq2 },
    ];
    for (const n of notes) {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = n.freq;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, now + n.t);
      env.gain.linearRampToValueAtTime(p.errorVolume, now + n.t + 0.008);
      env.gain.linearRampToValueAtTime(0, now + n.t + 0.090);
      osc.connect(env);
      env.connect(ctx.destination);
      osc.start(now + n.t);
      osc.stop(now + n.t + 0.10);
    }
  };

  duckBgMusic(900);
  if (ctx.state === "suspended") {
    ctx.resume().then(run).catch(() => {});
  } else {
    run();
  }
}

// "툭/톡" — 수염 바닥 낙하. volMult=1.0이 첫 번째 큰 튕김, 0.4가 두 번째 작은 튕김
export function playThud(volMult = 1.0): void {
  if (isMuted()) return;
  const ctx = getCtx();
  if (!ctx) return;

  const run = () => {
    if (ctx.state !== "running") return;
    const p = sfxParams;
    const now = ctx.currentTime;
    const base = p.thudFreq;
    const vol  = p.thudVolume * volMult;

    // 주파수 빠르게 하강하는 사인파
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(base * 1.4, now);
    osc.frequency.exponentialRampToValueAtTime(base * 0.4, now + 0.08);
    const env = ctx.createGain();
    env.gain.setValueAtTime(vol, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(env);
    env.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);

    // 아주 짧은 충격 노이즈
    const noiseDur = 0.025;
    const noiseBuf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * noiseDur), ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noiseNode = ctx.createBufferSource();
    noiseNode.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = base * 1.2;
    bp.Q.value = 2;
    const noiseEnv = ctx.createGain();
    noiseEnv.gain.setValueAtTime(vol * 0.5, now);
    noiseEnv.gain.exponentialRampToValueAtTime(0.0001, now + noiseDur);
    noiseNode.connect(bp);
    bp.connect(noiseEnv);
    noiseEnv.connect(ctx.destination);
    noiseNode.start(now);
    noiseNode.stop(now + noiseDur + 0.01);
  };

  if (ctx.state === "suspended") {
    ctx.resume().then(run).catch(() => {});
  } else {
    run();
  }
}

// "띡" — 탭/버튼 클릭
export function playTick(): void {
  if (isMuted()) return;
  const ctx = getCtx();
  if (!ctx) return;

  const run = () => {
    if (ctx.state !== "running") return;
    devLog("탭 소리");
    const p = sfxParams;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = p.tickFreq;
    const env = ctx.createGain();
    env.gain.setValueAtTime(p.tickVolume, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);
    osc.connect(env);
    env.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.025);
  };

  if (ctx.state === "suspended") {
    ctx.resume().then(run).catch(() => {});
  } else {
    run();
  }
}

// 공통 "띵" 합성 — vol: 최대 볼륨, pitch: 1300 Hz 기준 배율
function _playDing(vol: number, pitch: number): void {
  const ctx = getCtx();
  if (!ctx) return;

  const run = () => {
    if (ctx.state !== "running") return;
    const now  = ctx.currentTime;
    const freq = 1300 * pitch;

    const osc1 = ctx.createOscillator();
    osc1.type = "sine";
    osc1.frequency.value = freq;
    const env1 = ctx.createGain();
    env1.gain.setValueAtTime(0, now);
    env1.gain.linearRampToValueAtTime(vol, now + 0.006);
    env1.gain.setTargetAtTime(0.0001, now + 0.006, 0.20);

    const osc2 = ctx.createOscillator();
    osc2.type = "sine";
    osc2.frequency.value = freq * 2.1;
    const env2 = ctx.createGain();
    env2.gain.setValueAtTime(vol * 0.28, now);
    env2.gain.setTargetAtTime(0.0001, now, 0.08);

    osc1.connect(env1); env1.connect(ctx.destination);
    osc2.connect(env2); env2.connect(ctx.destination);
    osc1.start(now); osc1.stop(now + 1.3);
    osc2.start(now); osc2.stop(now + 0.5);
  };

  duckBgMusic(1800);
  if (ctx.state === "suspended") {
    ctx.resume().then(run).catch(() => {});
  } else {
    run();
  }
}

// 카메라 전환 완료 후 "띵!" — 울림 약 1초
export function playHappyDing(): void {
  if (isMuted()) return;
  _playDing(sfxParams.dingVolume, sfxParams.dingPitch);
}

// 내려놓기 서운함 "띵" — happy 띵과 같은 소리, 음높이만 낮게
export function playDismissSad(): void {
  if (isMuted()) return;
  _playDing(sfxParams.dismissSadVolume, sfxParams.dismissSadPitch);
}

// "챠킹!" — 금전등록기 벨 (답장 도착 창 탭)
export function playCashierChime(): void {
  if (isMuted()) return;
  const ctx = getCtx();
  if (!ctx) return;

  const run = () => {
    if (ctx.state !== "running") return;
    const p     = sfxParams;
    const vol   = p.cashierVolume;
    const pitch = p.cashierPitch;
    const now   = ctx.currentTime + p.cashierDelay;

    // ── "챠" — 짧은 금속성 철컥 (고주파 노이즈 버스트) ──────────────
    const clickDur  = 0.022;
    const noiseBuf  = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * clickDur), ctx.sampleRate);
    const nd        = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    const noiseNode = ctx.createBufferSource();
    noiseNode.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 3800;
    hp.Q.value = 1.4;
    const clickEnv = ctx.createGain();
    clickEnv.gain.setValueAtTime(0, now);
    clickEnv.gain.linearRampToValueAtTime(vol * 0.55, now + 0.001);
    clickEnv.gain.exponentialRampToValueAtTime(0.0001, now + clickDur);

    noiseNode.connect(hp);
    hp.connect(clickEnv);
    clickEnv.connect(ctx.destination);
    noiseNode.start(now);
    noiseNode.stop(now + clickDur + 0.005);

    // ── "킹!" — 높은 벨 두 음 (살짝 겹쳐서 울림) ─────────────────────
    const bells = [
      { t: 0,              freq: 2093 * pitch },   // C7
      { t: p.cashierBellGap, freq: 2637 * pitch },   // E7
    ];
    const decayTC  = 0.17;
    const bellDur  = decayTC * 7;

    for (const { t, freq } of bells) {
      // 기본음 (사인파)
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = freq;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, now + t);
      env.gain.linearRampToValueAtTime(vol * 0.65, now + t + 0.005);
      env.gain.setTargetAtTime(0.0001, now + t + 0.005, decayTC);

      // 비조화 배음 (금속 벨 질감)
      const osc2 = ctx.createOscillator();
      osc2.type = "sine";
      osc2.frequency.value = freq * 2.756;
      const env2 = ctx.createGain();
      env2.gain.setValueAtTime(vol * 0.12, now + t);
      env2.gain.setTargetAtTime(0.0001, now + t, decayTC * 0.4);

      osc.connect(env);   env.connect(ctx.destination);
      osc2.connect(env2); env2.connect(ctx.destination);
      osc.start(now + t);  osc.stop(now + t + bellDur);
      osc2.start(now + t); osc2.stop(now + t + bellDur);
    }
  };

  duckBgMusic(1500);
  if (ctx.state === "suspended") {
    ctx.resume().then(run).catch(() => {});
  } else {
    run();
  }
}
