"use client";
import { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, Float, Environment, ContactShadows } from "@react-three/drei";
import { Santa } from "@/components/Santa";

export default function Home() {
  return (
    <div style={{ width: "100vw", height: "100vh", background: "#fffbea" }}>
      <Canvas camera={{ position: [0, 0, 5] }}>
        <Environment preset="studio" />
        <Suspense fallback={null}>
          <Float speed={1.5} floatIntensity={0.6} floatingRange={[-0.1, 0.1]}>
            <Santa />
          </Float>
          <ContactShadows
            position={[0, -2.2, 0]}
            opacity={0.35}
            scale={6}
            blur={2.5}
            far={3}
          />
        </Suspense>
        <OrbitControls />
      </Canvas>
    </div>
  );
}
