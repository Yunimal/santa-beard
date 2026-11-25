import { create } from "zustand";
import type { WishItem } from "@/components/mockWishes";

export type GamePhase =
  | "intro" | "writing" | "sent" | "pulled" | "receipt"
  | "floor" | "reading" | "replying" | "sending_reply" | "replied" | "finish"
  | "revisit" | "crisis" | "dismissing";

export interface MyWishReply {
  id: number;
  text: string;
  created_at: string;
  from_wish_id: number;
}

export interface MyWishData {
  id: number;
  text: string;
  reply_count: number;
  curl: number;
  thickness: number;
  replies: MyWishReply[];
}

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
  wishType: string | null;
  wishApiError: boolean;
  wishAbusive: boolean;
  wishDailyLimit: boolean;
  noMatchAvailable: boolean;
  noMatchReason: string | null;

  // 답장 결과
  myWishReplied: boolean;
  replyColor: "red" | "green" | null; // 성공 답장 색상 (연출용)
  replyReverted: number; // 오류 시 증가 → BeardFloor가 감지해 캔디 되돌림
  previewReveal: boolean; // dev: 연출 미리보기
  revealCompleted: boolean; // 연출 탭 완료 → 카메라·표정·마무리 트리거

  // 재방문 흐름
  myWishes: MyWishData[];
  readingMyWish: MyWishData | null;
  readReplyIds: number[];

  advanceToWriting: () => void;
  submitWish: (wish: string) => void;
  markPulled: () => void;
  advanceToReceipt: () => void;
  advanceToFloor: () => void;
  reset: () => void;
  triggerShake: () => void;
  setStrandProps: (thickness: number, curl: number) => void;
  receiptThickness: number;
  receiptCurl: number;
  receiptReady: boolean;
  setReceiptStrand: (thickness: number, curl: number) => void;
  triggerLanding: () => void;
  setSelectedFloorPos: (pos: [number, number, number]) => void;
  setMatchedWish: (wish: WishItem) => void;
  openSelectedWish: (wish: WishItem) => void;
  startReplying: () => void;
  dismissWish: () => void;
  completeDismiss: () => void;
  beginSendReply: () => void;
  revertSendReply: () => void;
  sendReply: () => void;
  advanceToFinish: () => void;
  restartFromWriting: () => void;
  setWishResult: (id: number, ownerToken: string, thickness: number, curl: number, thickPct: number, curlPct: number, wishType: string) => void;
  revertToWriting: () => void;
  clearApiError: () => void;
  setNoMatch: (reason?: string) => void;
  triggerCrisis: () => void;
  setWishAbusive: () => void;
  clearWishAbusive: () => void;
  setWishDailyLimit: () => void;
  setReplyResult: (color?: "red" | "green") => void;
  setPreviewReveal: (v: boolean) => void;
  completeReveal: () => void;

  // 네트워크 에러 (floor/match 실패 시)
  networkError: boolean;
  networkRetryCount: number;
  setNetworkError: () => void;
  clearNetworkError: () => void;
  triggerNetworkRetry: () => void;

  // ?s= 공유 링크로 들어온 경우
  shareFrom: number | null;
  setShareFrom: (n: number | null) => void;

  // 재방문
  enterRevisit: (wishes: MyWishData[], readReplyIds: number[]) => void;
  openMyWishReply: (wish: MyWishData) => void;
  closeMyWishReply: () => void;
  markReplyReadInStore: (replyId: number) => void;
}

export const useGameStore = create<GameState>((set) => ({
  phase: "intro",
  wish: "",
  pullNumber: 0,
  shakeCount: 0,
  mountKey: 0,
  strandThickness: 0,
  strandCurl: 0,
  receiptThickness: 0,
  receiptCurl: 0,
  receiptReady: false,
  landingKey: 0,
  selectedFloorPos: null,
  selectedWish: null,
  strandDismissed: false,
  wishId: null,
  ownerToken: null,
  thickPct: null,
  curlPct: null,
  wishType: null,
  wishApiError: false,
  wishAbusive: false,
  wishDailyLimit: false,
  noMatchAvailable: false,
  noMatchReason: null,
  myWishReplied: false,
  replyColor: null,
  replyReverted: 0,
  previewReveal: false,
  revealCompleted: false,
  myWishes: [],
  readingMyWish: null,
  readReplyIds: [],
  networkError: false,
  networkRetryCount: 0,
  shareFrom: null,

  advanceToWriting:  () => set({ phase: "writing" }),
  submitWish:        (wish) => set({ wish, phase: "sent" }),
  markPulled:        () => set((s) => ({ phase: "pulled", pullNumber: s.pullNumber + 1 })),
  advanceToReceipt:  () => set((s) => s.phase === "pulled" ? { phase: "receipt" } : {}),
  advanceToFloor:    () => set((s) => (s.phase === "receipt" || s.phase === "pulled") ? { phase: "floor" } : {}),
  reset:             () => set((s) => ({
    phase: "intro", wish: "", mountKey: s.mountKey + 1, landingKey: 0,
    selectedFloorPos: null, selectedWish: null, strandDismissed: false,
    wishId: null, ownerToken: null, thickPct: null, curlPct: null, wishType: null,
    wishApiError: false, wishAbusive: false, wishDailyLimit: false,
    noMatchAvailable: false, noMatchReason: null,
    myWishReplied: false,
    replyColor: null,
    previewReveal: false,
    revealCompleted: false,
    receiptThickness: 0, receiptCurl: 0, receiptReady: false,
    myWishes: [], readingMyWish: null, readReplyIds: [],
    networkError: false,
  })),
  triggerShake:      () => set((s) => ({ shakeCount: s.shakeCount + 1 })),
  setStrandProps:    (thickness, curl) => set({ strandThickness: thickness, strandCurl: curl }),
  setReceiptStrand:  (thickness, curl) => set({ receiptThickness: thickness, receiptCurl: curl, receiptReady: true }),
  triggerLanding:    () => set((s) => ({ landingKey: s.landingKey + 1 })),
  setSelectedFloorPos: (pos) => set({ selectedFloorPos: pos }),
  setMatchedWish:     (wish) => set({ selectedWish: wish }),
  openSelectedWish:   (wish) => set({ phase: "reading", selectedWish: wish }),
  startReplying:      () => set({ phase: "replying" }),
  dismissWish:        () => set({ phase: "dismissing", strandDismissed: true }),
  completeDismiss:    () => set({ phase: "finish" }),
  beginSendReply:     () => set({ phase: "sending_reply" }),
  revertSendReply:    () => set((s) => ({ phase: "replying", replyReverted: s.replyReverted + 1 })),
  sendReply:          () => set({ phase: "replied" }),
  advanceToFinish:    () => set({ phase: "finish" }),
  restartFromWriting: () => set((s) => ({
    phase: "writing", wish: "", selectedWish: null, selectedFloorPos: null,
    strandDismissed: false, mountKey: s.mountKey + 1,
    wishId: null, ownerToken: null, thickPct: null, curlPct: null, wishType: null,
    wishApiError: false, wishAbusive: false, wishDailyLimit: false,
    noMatchAvailable: false, noMatchReason: null,
    myWishReplied: false,
    replyColor: null,
    revealCompleted: false,
    receiptThickness: 0, receiptCurl: 0, receiptReady: false,
    myWishes: [], readingMyWish: null,
    networkError: false,
  })),
  setWishResult: (id, ownerToken, thickness, curl, thickPct, curlPct, wishType) =>
    set({ wishId: id, ownerToken, strandThickness: thickness, strandCurl: curl, thickPct, curlPct, wishType }),
  revertToWriting:   () => set((s) => ({
    phase: "writing", wishApiError: true, mountKey: s.mountKey + 1,
    pullNumber: (s.phase === "pulled" || s.phase === "receipt") ? Math.max(0, s.pullNumber - 1) : s.pullNumber,
  })),
  clearApiError:     () => set({ wishApiError: false }),
  setNoMatch:        (reason) => set({ noMatchAvailable: true, noMatchReason: reason ?? null }),
  triggerCrisis:     () => set({ phase: "crisis" }),
  setWishAbusive:    () => set((s) => ({
    phase: "writing", wishAbusive: true, mountKey: s.mountKey + 1,
    pullNumber: (s.phase === "pulled" || s.phase === "receipt") ? Math.max(0, s.pullNumber - 1) : s.pullNumber,
  })),
  clearWishAbusive:  () => set({ wishAbusive: false }),
  setWishDailyLimit: () => set((s) => ({
    phase: "writing", wishDailyLimit: true, mountKey: s.mountKey + 1,
    pullNumber: (s.phase === "pulled" || s.phase === "receipt") ? Math.max(0, s.pullNumber - 1) : s.pullNumber,
  })),
  setReplyResult:  (color) => set({ myWishReplied: true, replyColor: color ?? null }),
  setPreviewReveal: (v) => set({ previewReveal: v }),
  completeReveal: () => set({ revealCompleted: true }),

  setNetworkError: () => set({ networkError: true }),
  clearNetworkError: () => set({ networkError: false }),
  triggerNetworkRetry: () => set((s) => ({ networkRetryCount: s.networkRetryCount + 1, networkError: false })),

  setShareFrom: (n) => set({ shareFrom: n }),

  // 재방문
  enterRevisit: (wishes, readReplyIds) =>
    set({ phase: "revisit", myWishes: wishes, readReplyIds }),
  openMyWishReply:  (wish) => set({ readingMyWish: wish }),
  closeMyWishReply: () => set({ readingMyWish: null }),
  markReplyReadInStore: (replyId) =>
    set((s) => ({
      readReplyIds: s.readReplyIds.includes(replyId)
        ? s.readReplyIds
        : [...s.readReplyIds, replyId],
    })),
}));
