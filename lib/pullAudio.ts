// Web Audio API — 수염 당기는 소리
// 당기기: 삼각파 + 비브라토, 장력에 따라 "끼이이" 올라감
// 손 놓기: 미끄러지며 "뿌웅" 하고 사라짐
// 뽑히기: "뽁!" 짧은 주파수 드롭 + 반짝 소리

import { isMuted } from "./murmurAudio";

export interface PullAudioParams {
  freqMin:      number; // Hz — tension=0 기준 음
  freqMax:      number; // Hz — tension=1 (뽑히기 직전)
  vibratoRate:  number; // Hz — 비브라토 속도
  vibratoDepth: number; // Hz — 비브라토 깊이
  volume:       number; // 마스터 볼륨 (0–1)
  releaseMs:    number; // 손 놓을 때 미끄러짐 길이 (ms)
  popVolume:    number; // 뽁! 볼륨 (0–1)
}

export const pullAudioParams: PullAudioParams = {
  freqMin:      180,
  freqMax:      640,
  vibratoRate:  6,
  vibratoDepth: 10,
  volume:       0.18,
  releaseMs:    300,
  popVolume:    0.22,
};

let _ctx:         AudioContext   | null = null;
let _osc:         OscillatorNode | null = null;
let _lfo:         OscillatorNode | null = null;
let _lfoGain:     GainNode       | null = null;
let _gain:        GainNode       | null = null;
let _active       = false;
let _lastTension  = 0;
let _currentFreq  = 0;
let _currentVol   = 0;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!_ctx) {
    try { _ctx = new AudioContext(); } catch { return null; }
  }
  return _ctx;
}

function cleanup(): void {
  try { if (_osc)     { _osc.stop();     _osc.disconnect();     } } catch { /* noop */ }
  try { if (_lfo)     { _lfo.stop();     _lfo.disconnect();     } } catch { /* noop */ }
  try { if (_lfoGain) { _lfoGain.disconnect();                  } } catch { /* noop */ }
  try { if (_gain)    { _gain.disconnect();                     } } catch { /* noop */ }
  _osc = null; _lfo = null; _lfoGain = null; _gain = null;
  _active = false;
}

export function startPull(): void {
  if (isMuted()) return;
  const ctx = getCtx();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    ctx.resume().then(() => startPull()).catch(() => {});
    return;
  }
  if (ctx.state !== "running") return;

  cleanup();

  const p   = pullAudioParams;
  const now = ctx.currentTime;

  _lfo = ctx.createOscillator();
  _lfo.type = "sine";
  _lfo.frequency.value = p.vibratoRate;

  _lfoGain = ctx.createGain();
  _lfoGain.gain.value = p.vibratoDepth;
  _lfo.connect(_lfoGain);

  _osc = ctx.createOscillator();
  _osc.type = "triangle";
  _osc.frequency.value = p.freqMin;
  _lfoGain.connect(_osc.frequency);

  _gain = ctx.createGain();
  _gain.gain.setValueAtTime(0, now);
  _gain.gain.linearRampToValueAtTime(p.volume * 0.25, now + 0.04);

  _osc.connect(_gain);
  _gain.connect(ctx.destination);

  _osc.start(now);
  _lfo.start(now);

  _active      = true;
  _lastTension = 0;
  _currentFreq = p.freqMin;
  _currentVol  = p.volume * 0.25;
}

export function updatePullTension(tension: number): void {
  if (isMuted()) {
    if (_active) cleanup();
    return;
  }
  if (!_active || !_ctx || !_osc || !_gain) return;

  _lastTension = tension;
  const p   = pullAudioParams;
  const now = _ctx.currentTime;

  _currentFreq = p.freqMin + (p.freqMax - p.freqMin) * tension;
  _currentVol  = p.volume  * (0.25 + 0.75 * tension);

  _osc.frequency.cancelScheduledValues(now);
  _osc.frequency.setTargetAtTime(_currentFreq, now, 0.03);

  _gain.gain.cancelScheduledValues(now);
  _gain.gain.setTargetAtTime(_currentVol, now, 0.03);
}

// leva 슬라이더 변경 시 실행 중인 LFO 파라미터 반영
export function syncPullParams(): void {
  if (!_lfo || !_lfoGain || !_ctx) return;
  const p   = pullAudioParams;
  const now = _ctx.currentTime;
  _lfo.frequency.setValueAtTime(p.vibratoRate,  now);
  _lfoGain.gain.setValueAtTime(p.vibratoDepth, now);
}

export function releasePull(): void {
  if (isMuted() || !_active || !_ctx || !_osc || !_gain) {
    cleanup();
    return;
  }

  const p   = pullAudioParams;
  const ctx = _ctx;

  // 소유권 이전 — cleanup이 이미 멈춘 노드를 중복 처리하지 않도록
  const osc     = _osc;
  const lfo     = _lfo;
  const lfoGain = _lfoGain;
  const gain    = _gain;
  const curFreq = _currentFreq;
  const curVol  = _currentVol;
  _active = false; _osc = null; _lfo = null; _lfoGain = null; _gain = null;

  const now = ctx.currentTime;
  const dur = p.releaseMs / 1000;

  // 주파수: 현재 → 낮은 음으로 미끄러짐 (뿌웅)
  osc.frequency.cancelScheduledValues(now);
  osc.frequency.setValueAtTime(curFreq, now);
  osc.frequency.linearRampToValueAtTime(p.freqMin * 0.35, now + dur);

  // 볼륨: 현재 → 0
  gain.gain.cancelScheduledValues(now);
  gain.gain.setValueAtTime(curVol, now);
  gain.gain.linearRampToValueAtTime(0, now + dur);

  setTimeout(() => {
    try { osc.stop();     osc.disconnect();     } catch { /* noop */ }
    try { if (lfo)     { lfo.stop();     lfo.disconnect();     } } catch { /* noop */ }
    try { if (lfoGain) { lfoGain.disconnect();                 } } catch { /* noop */ }
    try { gain.disconnect(); } catch { /* noop */ }
  }, (dur + 0.15) * 1000);
}

export function popPull(): void {
  cleanup(); // 당기기 오실레이터 즉시 정지

  if (isMuted()) return;
  const ctx = getCtx();
  if (!ctx || ctx.state !== "running") return;

  const p   = pullAudioParams;
  const now = ctx.currentTime;

  // 뽁! — 높은 음에서 빠르게 드롭
  const osc1 = ctx.createOscillator();
  osc1.type = "sine";
  osc1.frequency.setValueAtTime(p.freqMax * 1.4, now);
  osc1.frequency.linearRampToValueAtTime(p.freqMin * 0.55, now + 0.085);

  const env1 = ctx.createGain();
  env1.gain.setValueAtTime(p.popVolume, now);
  env1.gain.linearRampToValueAtTime(0, now + 0.10);

  osc1.connect(env1); env1.connect(ctx.destination);
  osc1.start(now); osc1.stop(now + 0.11);

  // 반짝! — 아주 짧은 고음 하이라이트
  const osc2 = ctx.createOscillator();
  osc2.type = "sine";
  osc2.frequency.setValueAtTime(3600, now);
  osc2.frequency.linearRampToValueAtTime(2000, now + 0.04);

  const env2 = ctx.createGain();
  env2.gain.setValueAtTime(p.popVolume * 0.3, now);
  env2.gain.linearRampToValueAtTime(0, now + 0.045);

  osc2.connect(env2); env2.connect(ctx.destination);
  osc2.start(now); osc2.stop(now + 0.05);
}
