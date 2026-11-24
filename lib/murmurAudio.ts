// Web Audio API 웅얼거림 엔진
// 사인파 짧은 음을 이어붙이는 "삐비비빅" 방식 — 귀엽고 둥근 소리

import { devLog } from "@/lib/devMode";

let _ctx: AudioContext | null = null;
let _masterGain: GainNode | null = null;
let _compressor: DynamicsCompressorNode | null = null;
let _muted = false;
let _targetVolume = 0.12;
let _stopRequested = false;
let _scheduledUntil = 0;
let _schedulerId = 0;
let _basePitch = 650; // Hz — 현재 구절 기준 음

// 페이드인이 끝나는 AudioContext 시간. 이 시간 이전에는 setMurmurVolume이 gain을 건드리지 않음
let _fadeInUntilAudioTime = 0;
let _devLogIntervalId: ReturnType<typeof setInterval> | null = null;

const SEMITONE = Math.pow(2, 1 / 12);
const LOOKAHEAD = 0.25; // 250ms 앞서 스케줄링

const _callbacks: Set<() => void> = new Set();

type MurmurListener = { onStart: () => void; onStop: () => void };
const _murmurListeners: Set<MurmurListener> = new Set();

export function addMurmurListener(onStart: () => void, onStop: () => void): () => void {
  const entry: MurmurListener = { onStart, onStop };
  _murmurListeners.add(entry);
  return () => { _murmurListeners.delete(entry); };
}

// ── leva로 조절할 파라미터 (MurmurScheduler에서 동기화) ─────────────────────────
export interface MurmurParams {
  freqMin:            number; // Hz — 구절 기준 음 최저
  freqMax:            number; // Hz — 구절 기준 음 최고
  noteDurMs:          number; // 음 하나 길이 (ms)
  noteRateHz:         number; // 초당 음 개수
  attackMs:           number; // 페이드인 (ms)
  releaseMs:          number; // 페이드아웃 (ms)
  pitchBendUp:        number; // 음 안에서 위로 휘는 정도 (반음) — "삐?" 느낌
  noteDriftSemitones: number; // 음간 음정 변화 폭 (±반음)
  phraseNotesMin:     number;
  phraseNotesMax:     number;
  pauseMin:           number; // s
  pauseMax:           number; // s
}

export const murmurParams: MurmurParams = {
  freqMin:            500,
  freqMax:            800,
  noteDurMs:          75,
  noteRateHz:         8,
  attackMs:           7,
  releaseMs:          40,
  pitchBendUp:        1.5,
  noteDriftSemitones: 2.0,
  phraseNotesMin:     4,
  phraseNotesMax:     9,
  pauseMin:           0.20,
  pauseMax:           0.50,
};

if (typeof window !== "undefined") {
  _muted = localStorage.getItem("murmur_muted") === "true";
}

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!_ctx) {
    try { _ctx = new AudioContext(); } catch { return null; }
  }
  return _ctx;
}

// masterGain → DynamicsCompressor → destination
function getChain(ctx: AudioContext): GainNode {
  if (!_masterGain) {
    _compressor = ctx.createDynamicsCompressor();
    _compressor.threshold.value = -18;
    _compressor.knee.value      = 10;
    _compressor.ratio.value     = 4;
    _compressor.attack.value    = 0.003;
    _compressor.release.value   = 0.10;
    _compressor.connect(ctx.destination);

    _masterGain = ctx.createGain();
    _masterGain.gain.setValueAtTime(0, ctx.currentTime);
    _masterGain.connect(_compressor);
  }
  return _masterGain;
}

// ── 구절 하나 스케줄링 ────────────────────────────────────────────────────────
function schedulePhrase(ctx: AudioContext, mg: GainNode, fromTime: number): number {
  const p = murmurParams;

  // 구절마다 기준 음을 조금씩 이동 (±noteDriftSemitones/2)
  const pDrift = (Math.random() - 0.5) * p.noteDriftSemitones;
  _basePitch *= Math.pow(SEMITONE, pDrift);
  _basePitch = Math.max(p.freqMin, Math.min(p.freqMax, _basePitch));

  const count   = p.phraseNotesMin
    + Math.floor(Math.random() * (p.phraseNotesMax - p.phraseNotesMin + 1));
  const period  = 1 / p.noteRateHz;
  const noteDur = Math.min(p.noteDurMs / 1000, period * 0.95);
  const attackT = Math.min(p.attackMs  / 1000, noteDur * 0.15);
  const relT    = Math.min(p.releaseMs / 1000, noteDur * 0.60);

  let time = fromTime;

  for (let i = 0; i < count; i++) {
    // 음별 주파수: 기준에서 ±noteDriftSemitones 이내 랜덤
    const drift    = (Math.random() - 0.5) * 2 * p.noteDriftSemitones;
    const noteFreq = _basePitch * Math.pow(SEMITONE, drift);

    const osc = ctx.createOscillator();
    osc.type = "sine";
    // 음 안에서 pitchBendUp 반음 위로 살짝 휘기 — "삐?" 귀여운 느낌
    osc.frequency.setValueAtTime(noteFreq, time);
    osc.frequency.linearRampToValueAtTime(
      noteFreq * Math.pow(SEMITONE, p.pitchBendUp),
      time + noteDur,
    );

    // 엔벨로프: 아주 짧은 attack → hold → 둥근 release
    const env = ctx.createGain();
    env.gain.setValueAtTime(0,   time);
    env.gain.linearRampToValueAtTime(1.0, time + attackT);
    env.gain.setValueAtTime(1.0, time + noteDur - relT);
    env.gain.linearRampToValueAtTime(0,   time + noteDur);

    osc.connect(env);
    env.connect(mg);

    osc.start(time);
    osc.stop(time + noteDur + 0.005);

    // 글자 파티클 콜백 — 음 시작 시점에 발화
    const delayMs = Math.max(0, (time - ctx.currentTime) * 1000);
    setTimeout(() => {
      if (_stopRequested) return;
      _callbacks.forEach(cb => { try { cb(); } catch { /* ignore */ } });
    }, delayMs);

    time += period;
  }

  const pause = p.pauseMin + Math.random() * (p.pauseMax - p.pauseMin);
  return time + pause;
}

// ── 스케줄러 루프 ─────────────────────────────────────────────────────────────
function runScheduler(ctx: AudioContext, id: number): void {
  if (_stopRequested || id !== _schedulerId) return;
  const now = ctx.currentTime;
  if (_scheduledUntil < now + LOOKAHEAD) {
    const mg = getChain(ctx);
    _scheduledUntil = schedulePhrase(ctx, mg, Math.max(now, _scheduledUntil));
  }
  setTimeout(() => runScheduler(ctx, id), 50);
}

// ── 공개 API ──────────────────────────────────────────────────────────────────

export function unlockAudio(): void {
  if (typeof window === "undefined") return;
  const ctx = getCtx();
  if (!ctx) return;
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
}

export function startMurmur(fadeInMs = 80): void {
  if (_muted) return;
  const ctx = getCtx();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    ctx.resume().then(() => startMurmur(fadeInMs)).catch(() => {});
    return;
  }
  if (ctx.state !== "running") return;

  _stopRequested = false;
  _schedulerId++;
  const id = _schedulerId;

  const fadeInSec = fadeInMs / 1000;
  const targetVol = Math.max(_targetVolume, 0.0001); // exponential ramp은 0 불가
  _fadeInUntilAudioTime = ctx.currentTime + fadeInSec;

  const mg = getChain(ctx);
  mg.gain.cancelScheduledValues(ctx.currentTime);
  // exponentialRamp은 직전에 anchor가 필요하고, 시작값이 0이면 안 됨
  mg.gain.setValueAtTime(0.0001, ctx.currentTime);
  mg.gain.exponentialRampToValueAtTime(targetVol, ctx.currentTime + fadeInSec);

  devLog(`[웅얼거림] 시작: 페이드인 ${fadeInMs}ms, 목표 볼륨 ${targetVol.toFixed(4)}`);
  _murmurListeners.forEach(l => { try { l.onStart(); } catch { /* ignore */ } });;

  // 개발 모드: 페이드인 동안 0.5초마다 현재 gain 값 출력
  if (_devLogIntervalId) clearInterval(_devLogIntervalId);
  _devLogIntervalId = setInterval(() => {
    if (!_masterGain) return;
    devLog(`[웅얼거림] 현재 볼륨: ${_masterGain.gain.value.toFixed(4)}`);
  }, 500);
  setTimeout(() => {
    if (_devLogIntervalId) { clearInterval(_devLogIntervalId); _devLogIntervalId = null; }
  }, fadeInMs + 500);

  _scheduledUntil = Math.max(_scheduledUntil, ctx.currentTime);
  runScheduler(ctx, id);
}

export function stopMurmur(fadeOutMs = 80): void {
  _stopRequested = true;
  _fadeInUntilAudioTime = 0;
  _murmurListeners.forEach(l => { try { l.onStop(); } catch { /* ignore */ } });
  if (_devLogIntervalId) { clearInterval(_devLogIntervalId); _devLogIntervalId = null; }
  const ctx = getCtx();
  if (!ctx || !_masterGain) return;
  _masterGain.gain.cancelScheduledValues(ctx.currentTime);
  _masterGain.gain.setValueAtTime(_masterGain.gain.value, ctx.currentTime);
  _masterGain.gain.linearRampToValueAtTime(0, ctx.currentTime + fadeOutMs / 1000);
}

export function setMurmurVolume(vol: number): void {
  _targetVolume = vol;
  if (!_masterGain || !_ctx || _stopRequested) return;
  if (_ctx.state !== "running") return;
  // 페이드인 램프가 진행 중이면 _targetVolume만 갱신하고 gain은 건드리지 않음
  if (_ctx.currentTime < _fadeInUntilAudioTime) return;
  _masterGain.gain.cancelScheduledValues(_ctx.currentTime);
  _masterGain.gain.setValueAtTime(_masterGain.gain.value, _ctx.currentTime);
  _masterGain.gain.linearRampToValueAtTime(vol, _ctx.currentTime + 0.12);
}

export function isMuted(): boolean { return _muted; }

export function setMuted(val: boolean): void {
  _muted = val;
  if (typeof window !== "undefined") localStorage.setItem("murmur_muted", String(val));
  if (val) stopMurmur();
}

export function onMurmur(cb: () => void): () => void {
  _callbacks.add(cb);
  return () => { _callbacks.delete(cb); };
}
