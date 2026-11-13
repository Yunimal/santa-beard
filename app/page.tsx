"use client";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, Float } from "@react-three/drei";

export default function Home() {
  return (
    <div style={{ width: "100vw", height: "100vh", background: "#fffbea" }}>
      <Canvas camera={{ position: [0, 0, 5] }}>
        <ambientLight intensity={0.6} />
        <directionalLight position={[3, 5, 2]} intensity={1.2} />
        <Float speed={2} floatIntensity={1}>
          <mesh>
            <sphereGeometry args={[1, 64, 64]} />
            <meshStandardMaterial color="pink" />
          </mesh>
        </Float>
        <OrbitControls />
      </Canvas>
    </div>
  );
}