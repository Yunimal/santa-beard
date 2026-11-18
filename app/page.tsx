"use client";
import { Suspense, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, Float, Environment, ContactShadows } from "@react-three/drei";
import { Santa, Expression } from "@/components/Santa";
import { DevPanel } from "@/components/DevPanel";

export default function Home() {
  const [expression, setExpression] = useState<Expression>("idle");
  const [paintMode, setPaintMode]   = useState(false);

  return (
    <div style={{ width: "100vw", height: "100vh", background: "#fffbea" }}>
      <DevPanel expression={expression} onSelect={setExpression} />
      <Canvas camera={{ position: [0, 0, 5] }}>
        <Environment preset="studio" />
        <Suspense fallback={null}>
          <Float speed={1.5} floatIntensity={0.6} rotationIntensity={0} floatingRange={[-0.1, 0.1]}>
            <Santa expression={expression} onPaintModeChange={setPaintMode} />
          </Float>
          <ContactShadows
            position={[0, -2.2, 0]}
            opacity={0.35}
            scale={6}
            blur={2.5}
            far={3}
          />
        </Suspense>
        <OrbitControls enabled={!paintMode} />
      </Canvas>
    </div>
  );
}
