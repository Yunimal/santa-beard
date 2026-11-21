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

  // 서버에서 받은 소원 정보
  wishId: number | null;
  ownerToken: string | null;
  thickPct: number | null;
  curlPct: number | null;
  wishApiError: boolean;
  noMatchAvailable: boolean;

  // 답장 결과 (서버 응답)
  brightnessIncrease: number | null;
  replyColor: string | null;
  myWishReplied: boolean;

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
  setMatchedWish: (wish: WishItem) => void;
  openSelectedWish: (wish: WishItem) => void;
  startReplying: () => void;
  dismissWish: () => void;
  beginSendReply: () => void;
  advanceToStrandLit: () => void;
  sendReply: () => void;
  advanceToFinish: () => void;
  restartFromWriting: () => void;
  setWishResult: (id: number, ownerToken: string, thickness: number, curl: number, thickPct: number, curlPct: number) => void;
  revertToWriting: () => void;
  clearApiError: () => void;
  setNoMatch: () => void;
  setReplyResult: (brightnessIncrease: number, replyColor: string) => void;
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
  wishId: null,
  ownerToken: null,
  thickPct: null,
  curlPct: null,
  wishApiError: false,
  noMatchAvailable: false,
  brightnessIncrease: null,
  replyColor: null,
  myWishReplied: false,

  advanceToWriting:  () => set({ phase: "writing" }),
  submitWish:        (wish) => set({ wish, phase: "sent" }),
  markPulled:        () => set((s) => ({ phase: "pulled", pullNumber: s.pullNumber + 1 })),
  advanceToReceipt:  () => set((s) => s.phase === "pulled" ? { phase: "receipt" } : {}),
  advanceToFloor:    () => set((s) => (s.phase === "receipt" || s.phase === "pulled") ? { phase: "floor" } : {}),
  reset:             () => set((s) => ({
    phase: "intro", wish: "", mountKey: s.mountKey + 1, landingKey: 0,
    selectedFloorPos: null, selectedWish: null, strandDismissed: false,
    wishId: null, ownerToken: null, thickPct: null, curlPct: null, wishApiError: false, noMatchAvailable: false,
    brightnessIncrease: null, replyColor: null, myWishReplied: false,
  })),
  triggerShake:      () => set((s) => ({ shakeCount: s.shakeCount + 1 })),
  setStrandProps:    (thickness, curl) => set({ strandThickness: thickness, strandCurl: curl }),
  triggerLanding:    () => set((s) => ({ landingKey: s.landingKey + 1 })),
  setSelectedFloorPos: (pos) => set({ selectedFloorPos: pos }),
  setMatchedWish:     (wish) => set({ selectedWish: wish }),
  openSelectedWish:   (wish) => set({ phase: "reading", selectedWish: wish }),
  startReplying:      () => set({ phase: "replying" }),
  dismissWish:        () => set({ phase: "finish", strandDismissed: true }),
  beginSendReply:     () => set({ phase: "sending_reply" }),
  advanceToStrandLit: () => set({ phase: "strand_lit" }),
  sendReply:          () => set({ phase: "replied" }),
  advanceToFinish:    () => set({ phase: "finish" }),
  restartFromWriting: () => set((s) => ({
    phase: "writing", wish: "", selectedWish: null, selectedFloorPos: null,
    strandDismissed: false, mountKey: s.mountKey + 1,
    wishId: null, ownerToken: null, thickPct: null, curlPct: null, wishApiError: false, noMatchAvailable: false,
    brightnessIncrease: null, replyColor: null, myWishReplied: false,
  })),
  setWishResult: (id, ownerToken, thickness, curl, thickPct, curlPct) =>
    set({ wishId: id, ownerToken, strandThickness: thickness, strandCurl: curl, thickPct, curlPct }),
  revertToWriting: () => set((s) => ({ phase: "writing", wishApiError: true, mountKey: s.mountKey + 1 })),
  clearApiError:   () => set({ wishApiError: false }),
  setNoMatch:      () => set({ noMatchAvailable: true }),
  setReplyResult:  (brightnessIncrease, replyColor) =>
    set({ brightnessIncrease, replyColor, myWishReplied: true }),
}));
