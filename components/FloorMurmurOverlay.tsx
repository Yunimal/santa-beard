"use client";
import { useEffect, useRef } from "react";
import { getMurmurScreenPos } from "@/lib/murmurOverlayStore";
import { onMurmur } from "@/lib/murmurAudio";
import { PARTICLE_POOL } from "@/lib/murmurParticleConfig";

export function FloorMurmurOverlay() {
  const containerRef = useRef<HTMLDivElement>(null);
  const lastIdxRef   = useRef(-1);

  useEffect(() => {
    return onMurmur(() => {
      const pos = getMurmurScreenPos();
      if (!pos || !containerRef.current) return;

      // 연속 중복 없이 무작위 조각 선택
      const total = PARTICLE_POOL.length;
      let idx = Math.floor(Math.random() * total);
      if (idx === lastIdxRef.current) idx = (idx + 1) % total;
      lastIdxRef.current = idx;

      const text    = PARTICLE_POOL[idx];
      const offsetX = (Math.random() - 0.5) * 44;
      const startY  = pos.y;

      const el = document.createElement("div");
      el.textContent = text;
      el.style.cssText = [
        "position:absolute",
        `left:${pos.x + offsetX}px`,
        `top:${startY}px`,
        "font-size:14px",
        "font-family:var(--font-letter),'Gaegu',cursive",
        "color:#5a3e2b",
        "text-shadow:0 0 6px rgba(255,251,234,0.95),0 0 12px rgba(255,251,234,0.7)",
        "pointer-events:none",
        "white-space:nowrap",
        "transform:translateX(-50%)",
        "opacity:0",
        "letter-spacing:0.04em",
        "user-select:none",
        "-webkit-user-select:none",
      ].join(";");
      containerRef.current.appendChild(el);

      const duration = 1250;
      const rise     = 58;
      const startTime = performance.now();

      function animate(now: number) {
        const age  = now - startTime;
        const p    = Math.min(1, age / duration);
        const y    = startY - p * rise;
        const opac = p < 0.12 ? (p / 0.12) * 0.88
          : p > 0.60 ? ((1 - p) / 0.40) * 0.88
          : 0.88;
        el.style.top     = `${y}px`;
        el.style.opacity = String(opac);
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
