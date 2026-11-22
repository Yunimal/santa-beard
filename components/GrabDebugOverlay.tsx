"use client";
import { useEffect, useRef } from "react";
import { grabDebugStore } from "@/stores/grabDebugStore";
import { devLog } from "@/lib/devMode";

export function GrabDebugOverlay() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef    = useRef(0);
  const mouseRef  = useRef({ x: -9999, y: -9999 });

  useEffect(() => {
    devLog("잡기 오버레이 마운트됨");

    const onMove = (e: PointerEvent) => {
      mouseRef.current = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener("pointermove", onMove as EventListener);

    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) { rafRef.current = requestAnimationFrame(draw); return; }

      const ctx = canvas.getContext("2d");
      if (!ctx) { rafRef.current = requestAnimationFrame(draw); return; }

      const { show, grabRadius, dots } = grabDebugStore.get();
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (canvas.width !== w)  canvas.width  = w;
      if (canvas.height !== h) canvas.height = h;
      ctx.clearRect(0, 0, w, h);

      if (show) {
        const { x: mx, y: my } = mouseRef.current;

        ctx.beginPath();
        ctx.arc(mx, my, grabRadius, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255, 100, 0, 0.6)";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = "rgba(255, 60, 0, 0.9)";
        for (const { x, y } of dots) {
          ctx.beginPath();
          ctx.arc(x, y, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);

    return () => {
      window.removeEventListener("pointermove", onMove as EventListener);
      cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        zIndex: 9999,
      }}
    />
  );
}
