"use client";
import { useEffect, useRef } from "react";
import { useControls } from "leva";
import { getMurmurScreenPos, getMurmurEnvelope } from "@/lib/murmurOverlayStore";
import { onMurmur } from "@/lib/murmurAudio";
import { PARTICLE_POOL } from "@/lib/murmurParticleConfig";

export function FloorMurmurOverlay() {
  const containerRef = useRef<HTMLDivElement>(null);
  const lastIdxRef   = useRef(-1);
  const noteCountRef = useRef(0);

  const { notePerChar, startOffsetPx, riseDistPx, durationMs, wobblePx } = useControls("흘러나오는 글씨", {
    notePerChar:   { value: 3,    min: 1,    max: 5,    step: 1,   label: "음 몇 개당 글자 1개" },
    startOffsetPx: { value: 30,   min: 0,    max: 120,  step: 5,   label: "시작 높이 오프셋 px" },
    riseDistPx:    { value: 245,  min: 40,   max: 400,  step: 10,  label: "떠오르는 거리 px" },
    durationMs:    { value: 2600, min: 1000, max: 6000, step: 100, label: "지속 시간 ms" },
    wobblePx:      { value: 2,    min: 0,    max: 80,   step: 2,   label: "흔들림 정도 px" },
  });

  // leva 값을 ref에 동기화 — rAF 콜백에서 클로저 없이 최신값 읽기
  const ctrlRef = useRef({ notePerChar, startOffsetPx, riseDistPx, durationMs, wobblePx });
  useEffect(() => {
    ctrlRef.current = { notePerChar, startOffsetPx, riseDistPx, durationMs, wobblePx };
  }, [notePerChar, startOffsetPx, riseDistPx, durationMs, wobblePx]);

  useEffect(() => {
    return onMurmur(() => {
      noteCountRef.current++;
      if (noteCountRef.current % ctrlRef.current.notePerChar !== 0) return;

      const pos = getMurmurScreenPos();
      if (!pos || !containerRef.current) return;

      // 엔벨로프: 0 → 1 (fadeInMs 동안). 이 파티클의 최대 불투명도를 고정
      const envelopeAtSpawn = getMurmurEnvelope();

      const { startOffsetPx: sOff, riseDistPx: rise, durationMs: dur, wobblePx: wob }
        = ctrlRef.current;

      // 연속 중복 없이 무작위 조각 선택
      const total = PARTICLE_POOL.length;
      let idx = Math.floor(Math.random() * total);
      if (idx === lastIdxRef.current) idx = (idx + 1) % total;
      lastIdxRef.current = idx;

      const text      = PARTICLE_POOL[idx];
      const initOffX  = (Math.random() - 0.5) * 30; // 초기 가로 산포
      const phase     = Math.random() * Math.PI * 2;  // 흔들림 위상 오프셋
      const startX    = pos.x + initOffX;
      const startY    = pos.y - sOff;                 // 스포트라이트 위쪽에서 출발
      const startTime = performance.now();

      const el = document.createElement("div");
      el.textContent = text;
      el.style.cssText = [
        "position:absolute",
        `left:${startX}px`,
        `top:${startY}px`,
        "font-size:14px",
        "font-family:var(--font-letter),'Gaegu',cursive",
        "color:#5a3e2b",
        "text-shadow:0 0 6px rgba(255,251,234,0.95),0 0 12px rgba(255,251,234,0.7)",
        "pointer-events:none",
        "white-space:nowrap",
        "transform-origin:center bottom",
        "opacity:0",
        "letter-spacing:0.04em",
        "user-select:none",
        "-webkit-user-select:none",
      ].join(";");
      containerRef.current.appendChild(el);

      function animate(now: number) {
        const p = Math.min(1, (now - startTime) / dur);

        // 2차 ease-out: 위로 갈수록 점점 느려짐
        const eased = 1 - Math.pow(1 - p, 2);

        // 위치
        const y = startY - eased * rise;
        // 연기처럼 좌우 흔들림 — 높이에 비례해 폭이 넓어짐
        const wobble = Math.sin(p * Math.PI * 3.0 + phase) * wob * eased;
        const x = startX + wobble;

        // 크기 살짝 커지기 (1.0 → 1.25)
        const scale = 1 + eased * 0.25;

        // 처음 70%는 선명(엔벨로프 적용), 마지막 30%에서 서서히 사라짐
        const opacity = envelopeAtSpawn * (p < 0.70 ? 1.0 : (1.0 - p) / 0.30);

        el.style.left      = `${x}px`;
        el.style.top       = `${y}px`;
        el.style.opacity   = String(Math.max(0, opacity));
        el.style.transform = `translateX(-50%) scale(${scale.toFixed(3)})`;

        if (p < 1) requestAnimationFrame(animate);
        else el.remove();
      }
      requestAnimationFrame(animate);
    });
  }, []);

  return (
    <div
      ref={containerRef}
      style={{
        position: "fixed",
        inset: 0,
        pointerEvents: "none",
        zIndex: 100,
        overflow: "hidden",
      }}
    />
  );
}
