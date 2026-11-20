import { create } from "zustand";

export type GamePhase = "intro" | "writing" | "sent" | "pulled" | "receipt" | "floor";

interface GameState {
  phase: GamePhase;
  wish: string;
  pullNumber: number;
  shakeCount: number;
  mountKey: number;
  strandThickness: number;  // 0-1, 랜덤 (서버 연결 전 로컬)
  strandCurl: number;       // 0-1, 랜덤 (서버 연결 전 로컬)
  landingKey: number;       // 착지마다 증가 → StrandInfoCard 트리거
  selectedFloorPos: [number, number, number] | null;
  advanceToWriting: () => void;
  submitWish: (wish: string) => void;
  markPulled: () => void;
  advanceToReceipt: () => void;
  advanceToFloor: () => void;
  reset: () => void;
  triggerShake: () => void;
  setStrandProps: (thickness: number, curl: number) => void;
  triggerLanding: () => void;
  setSelectedFloorPos: (pos: [number, number, number]) => void;
}

export const useGameStore = create<GameState>((set) => ({
  phase: "intro",
  wish: "",
  pullNumber: 0,
  shakeCount: 0,
  mountKey: 0,
  strandThickness: 0,
  strandCurl: 0,
  landingKey: 0,
  selectedFloorPos: null,
  advanceToWriting: () => set({ phase: "writing" }),
  submitWish: (wish) => set({ wish, phase: "sent" }),
  markPulled: () => set((s) => ({ phase: "pulled", pullNumber: s.pullNumber + 1 })),
  advanceToReceipt: () => set((s) => s.phase === "pulled" ? { phase: "receipt" } : {}),
  advanceToFloor: () => set((s) => (s.phase === "receipt" || s.phase === "pulled") ? { phase: "floor" } : {}),
  reset: () => set((s) => ({ phase: "intro", wish: "", mountKey: s.mountKey + 1, landingKey: 0, selectedFloorPos: null })),
  triggerShake: () => set((s) => ({ shakeCount: s.shakeCount + 1 })),
  setStrandProps: (thickness, curl) => set({ strandThickness: thickness, strandCurl: curl }),
  triggerLanding: () => set((s) => ({ landingKey: s.landingKey + 1 })),
  setSelectedFloorPos: (pos) => set({ selectedFloorPos: pos }),
}));
