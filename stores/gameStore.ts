import { create } from "zustand";
import type { WishItem } from "@/components/mockWishes";

export type GamePhase =
  | "intro" | "writing" | "sent" | "pulled" | "receipt"
  | "floor" | "reading" | "replying" | "sending_reply" | "strand_lit" | "replied" | "finish";

interface GameState {
  phase: GamePhase;
  wish: string;
  pullNumber: number;
  shakeCount: number;
  mountKey: number;
  strandThickness: number;
  strandCurl: number;
  landingKey: number;
  selectedFloorPos: [number, number, number] | null;
  selectedWish: WishItem | null;
  strandDismissed: boolean;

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
  openSelectedWish: (wish: WishItem) => void;
  startReplying: () => void;
  dismissWish: () => void;
  beginSendReply: () => void;
  advanceToStrandLit: () => void;
  sendReply: () => void;
  advanceToFinish: () => void;
  restartFromWriting: () => void;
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
  selectedWish: null,
  strandDismissed: false,

  advanceToWriting:  () => set({ phase: "writing" }),
  submitWish:        (wish) => set({ wish, phase: "sent" }),
  markPulled:        () => set((s) => ({ phase: "pulled", pullNumber: s.pullNumber + 1 })),
  advanceToReceipt:  () => set((s) => s.phase === "pulled" ? { phase: "receipt" } : {}),
  advanceToFloor:    () => set((s) => (s.phase === "receipt" || s.phase === "pulled") ? { phase: "floor" } : {}),
  reset:             () => set((s) => ({ phase: "intro", wish: "", mountKey: s.mountKey + 1, landingKey: 0, selectedFloorPos: null, selectedWish: null, strandDismissed: false })),
  triggerShake:      () => set((s) => ({ shakeCount: s.shakeCount + 1 })),
  setStrandProps:    (thickness, curl) => set({ strandThickness: thickness, strandCurl: curl }),
  triggerLanding:    () => set((s) => ({ landingKey: s.landingKey + 1 })),
  setSelectedFloorPos: (pos) => set({ selectedFloorPos: pos }),
  openSelectedWish:   (wish) => set({ phase: "reading", selectedWish: wish }),
  startReplying:      () => set({ phase: "replying" }),
  dismissWish:        () => set({ phase: "finish", strandDismissed: true }),
  beginSendReply:     () => set({ phase: "sending_reply" }),
  advanceToStrandLit: () => set({ phase: "strand_lit" }),
  sendReply:          () => set({ phase: "replied" }),
  advanceToFinish:    () => set({ phase: "finish" }),
  restartFromWriting: () => set((s) => ({
    phase: "writing",
    wish: "",
    selectedWish: null,
    selectedFloorPos: null,
    strandDismissed: false,
    mountKey: s.mountKey + 1,
  })),
}));
