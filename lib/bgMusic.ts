// Web Audio API — 오르골 배경음악
// startBgMusic(fadeInMs)   페이드인하며 시작
// stopBgMusic(fadeOutMs)   페이드아웃하며 정지
// resumeBgMusic()          음소거 해제 후 재시작
// setBgMusicVolume(v)      볼륨 조절 (0–1, leva용)
// setBgMusicEnabled(v)     배경음악만 개별 on/off (leva용)
// duckBgMusic(durationMs?) 덕킹 시작 (durationMs 없으면 unduck 호출까지 유지)
// unduckBgMusic()          덕킹 해제

import { isMuted, addMurmurListener } from "./murmurAudio";
import { SONGS, noteHz, type Song } from "./songs";

let _ctx: AudioContext | null = null;
let _masterGain: GainNode | null = null;
let _duckGain:   GainNode | null = null;
let _reverbDelay: DelayNode | null = null;
let _reverbFB:   GainNode | null = null;
let _reverbOut:  GainNode | null = null;

let _enabled      = true;
let _volume       = 0.08;
let _started      = false;   // startBgMusic가 한 번이라도 호출됐는지
let _stopRequested = false;
let _schedulerId  = 0;
let _scheduledUntil = 0;
let _songIdx      = 0;
let _noteIdx      = 0;
let _duckCount    = 0;       // 중첩 덕킹 카운터
let _visSetUp     = false;
let _tempoMult    = 1.0;

const LOOKAHEAD = 0.35; // s — 미리 스케줄링할 길이

// ── AudioContext & 신호 체인 ────────────────────────────────────────────────
function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!_ctx) {
    try { _ctx = new AudioContext(); } catch { return null; }
  }
  return _ctx;
}

function setupChain(ctx: AudioContext): void {
  if (_masterGain) return;

  // duckGain: 덕킹 전용 (기본값 1.0)
  _duckGain = ctx.createGain();
  _duckGain.gain.value = 1.0;
  _duckGain.connect(ctx.destination);

  // masterGain: 페이드인/아웃 + 볼륨 (0으로 시작)
  _masterGain = ctx.createGain();
  _masterGain.gain.value = 0;
  _masterGain.connect(_duckGain);

  // 잔향 버스 (delay feedback 루프)
  _reverbDelay = ctx.createDelay(0.5);
  _reverbDelay.delayTime.value = 0.065;
  _reverbFB = ctx.createGain();
  _reverbFB.gain.value = 0.28;
  _reverbDelay.connect(_reverbFB);
  _reverbFB.connect(_reverbDelay);           // 피드백 루프
  _reverbOut = ctx.createGain();
  _reverbOut.gain.value = 0.20;
  _reverbDelay.connect(_reverbOut);
  _reverbOut.connect(_masterGain);           // 잔향 출력 → masterGain
}

// ── 음 하나 재생 (오르골 소리) ────────────────────────────────────────────────
function playNoteAt(ctx: AudioContext, hz: number, startTime: number, vol: number): void {
  if (hz === 0 || vol <= 0 || !_masterGain || !_reverbDelay) return;

  const attackT  = 0.009;   // 9ms 빠른 어택
  const decayTC  = 0.38;    // 감쇠 시정수 (s) — 천천히 사라짐
  const totalDur = attackT + decayTC * 7;

  // 기본음 (사인파)
  const osc1 = ctx.createOscillator();
  osc1.type = "sine";
  osc1.frequency.value = hz;

  // 3배음 (사인파, 약하게) — 오르골 특유의 맑은 금속 느낌
  const osc2 = ctx.createOscillator();
  osc2.type = "sine";
  osc2.frequency.value = hz * 3;
  const harmGain = ctx.createGain();
  harmGain.gain.value = 0.13;

  // 엔벨로프: 빠른 어택 → 긴 지수 감쇠
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, startTime);
  env.gain.linearRampToValueAtTime(vol, startTime + attackT);
  env.gain.setTargetAtTime(0.0001, startTime + attackT, decayTC);

  osc2.connect(harmGain);
  osc1.connect(env);
  harmGain.connect(env);
  env.connect(_masterGain);              // 직접 출력 (dry)

  // 잔향 전송
  const rvSend = ctx.createGain();
  rvSend.gain.value = 0.3;
  env.connect(rvSend);
  rvSend.connect(_reverbDelay);

  osc1.start(startTime); osc1.stop(startTime + totalDur);
  osc2.start(startTime); osc2.stop(startTime + Math.min(totalDur, 0.35));
}

// ── 노트 스케줄러 ─────────────────────────────────────────────────────────────
function scheduleNext(): void {
  const ctx = _ctx;
  if (!ctx || !_masterGain) return;

  const song: Song = SONGS[_songIdx];
  const beatSec = 60 / (song.bpm * _tempoMult);

  while (_scheduledUntil < ctx.currentTime + LOOKAHEAD) {
    const n = song.notes[_noteIdx];

    // 멜로디
    if (n.note !== "_") {
      playNoteAt(ctx, noteHz(n.note), _scheduledUntil, 1.0);
    }
    // 반주 저음 (더 작게)
    if (n.bass) {
      playNoteAt(ctx, noteHz(n.bass), _scheduledUntil, 0.38);
    }

    _scheduledUntil += n.dur * beatSec;
    _noteIdx++;

    if (_noteIdx >= song.notes.length) {
      // 곡 끝 → 3초 쉬고 다음 곡
      _scheduledUntil += 3.0;
      _noteIdx = 0;
      _songIdx = (_songIdx + 1) % SONGS.length;
    }
  }
}

function runScheduler(id: number): void {
  if (_stopRequested || id !== _schedulerId) return;
  scheduleNext();
  setTimeout(() => runScheduler(id), 100);
}

// ── 가시성 변화 (백그라운드 ↔ 포그라운드) ─────────────────────────────────────
function setupVisibility(): void {
  if (_visSetUp || typeof document === "undefined") return;
  _visSetUp = true;
  document.addEventListener("visibilitychange", () => {
    if (!_ctx) return;
    if (document.hidden) {
      _ctx.suspend().catch(() => {});
    } else if (!isMuted() && _enabled && _started && !_stopRequested) {
      _ctx.resume().catch(() => {});
    }
  });
}

// ── 웅얼거림 덕킹 연동 ────────────────────────────────────────────────────────
if (typeof window !== "undefined") {
  addMurmurListener(
    () => { duckBgMusic(); },     // 웅얼거림 시작 → 덕킹 (무기한)
    () => { unduckBgMusic(); },   // 웅얼거림 종료 → 덕킹 해제
  );
}

// ── 공개 API ──────────────────────────────────────────────────────────────────

export function startBgMusic(fadeInMs = 2000): void {
  if (isMuted() || !_enabled) return;
  _started = true;
  setupVisibility();
  const ctx = getCtx();
  if (!ctx) return;

  // 이미 재생 중이면 중복 시작 안 함
  if (!_stopRequested && _masterGain && _ctx?.state === "running") return;

  const doStart = () => {
    if (ctx.state !== "running") return;
    setupChain(ctx);
    _stopRequested = false;
    _schedulerId++;
    const id = _schedulerId;

    const mg = _masterGain!;
    const target = _volume;
    mg.gain.cancelScheduledValues(ctx.currentTime);
    mg.gain.setValueAtTime(0.0001, ctx.currentTime);
    mg.gain.linearRampToValueAtTime(target, ctx.currentTime + fadeInMs / 1000);

    // 이미 스케줄된 위치부터 이어서 (or 현재 시각부터)
    if (_scheduledUntil < ctx.currentTime) _scheduledUntil = ctx.currentTime;
    runScheduler(id);
  };

  if (ctx.state === "suspended") {
    ctx.resume().then(doStart).catch(() => {});
  } else {
    doStart();
  }
}

export function stopBgMusic(fadeOutMs = 500): void {
  _stopRequested = true;
  const ctx = _ctx;
  if (!ctx || !_masterGain) return;
  const mg = _masterGain;
  mg.gain.cancelScheduledValues(ctx.currentTime);
  mg.gain.setValueAtTime(mg.gain.value, ctx.currentTime);
  mg.gain.linearRampToValueAtTime(0, ctx.currentTime + fadeOutMs / 1000);
}

export function resumeBgMusic(): void {
  if (!_started) return;
  startBgMusic(1200);
}

export function setBgMusicVolume(v: number): void {
  _volume = v;
  if (!_masterGain || !_ctx || _stopRequested) return;
  _masterGain.gain.cancelScheduledValues(_ctx.currentTime);
  _masterGain.gain.setValueAtTime(_masterGain.gain.value, _ctx.currentTime);
  _masterGain.gain.linearRampToValueAtTime(v, _ctx.currentTime + 0.25);
}

export function setBgMusicEnabled(val: boolean): void {
  _enabled = val;
  if (!val) {
    stopBgMusic(400);
  } else if (_started && !isMuted()) {
    startBgMusic(600);
  }
}

export function isBgMusicStarted(): boolean { return _started; }

export function setBgTempoMultiplier(v: number): void {
  _tempoMult = Math.max(0.5, Math.min(2.0, v));
}

// ── 덕킹 (중첩 카운터 방식) ───────────────────────────────────────────────────
export function duckBgMusic(durationMs?: number): void {
  _duckCount++;
  applyDuck();
  if (durationMs !== undefined) {
    setTimeout(() => {
      _duckCount = Math.max(0, _duckCount - 1);
      if (_duckCount === 0) applyUnduck();
    }, durationMs);
  }
}

export function unduckBgMusic(): void {
  _duckCount = Math.max(0, _duckCount - 1);
  if (_duckCount === 0) applyUnduck();
}

function applyDuck(): void {
  if (!_duckGain || !_ctx) return;
  const now = _ctx.currentTime;
  _duckGain.gain.cancelScheduledValues(now);
  _duckGain.gain.setValueAtTime(_duckGain.gain.value, now);
  _duckGain.gain.linearRampToValueAtTime(0.28, now + 0.15);
}

function applyUnduck(): void {
  if (!_duckGain || !_ctx) return;
  const now = _ctx.currentTime;
  _duckGain.gain.cancelScheduledValues(now);
  _duckGain.gain.setValueAtTime(_duckGain.gain.value, now);
  _duckGain.gain.linearRampToValueAtTime(1.0, now + 0.45);
}
