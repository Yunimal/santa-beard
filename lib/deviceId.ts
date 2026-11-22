let memoryId: string | null = null;

function uuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function getDeviceId(): string {
  try {
    const stored = localStorage.getItem("santa_device_id");
    if (stored) return stored;
    const id = uuid();
    localStorage.setItem("santa_device_id", id);
    return id;
  } catch {
    if (!memoryId) memoryId = uuid();
    return memoryId;
  }
}

// owner_token 목록을 string[] 으로 저장 (구버전 {wishId, ownerToken}[] 자동 마이그레이션)
export function getMyWishTokens(): string[] {
  try {
    const raw = localStorage.getItem("santa_my_wishes");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return [];
    // 구버전 포맷 마이그레이션
    if (typeof parsed[0] === "object" && parsed[0]?.ownerToken) {
      const tokens = (parsed as Array<{ ownerToken: string }>).map((x) => x.ownerToken);
      localStorage.setItem("santa_my_wishes", JSON.stringify(tokens));
      return tokens;
    }
    return parsed.filter((t): t is string => typeof t === "string");
  } catch {
    return [];
  }
}

export function saveMyWish(ownerToken: string): void {
  try {
    const tokens = getMyWishTokens();
    if (!tokens.includes(ownerToken)) {
      tokens.push(ownerToken);
      localStorage.setItem("santa_my_wishes", JSON.stringify(tokens));
    }
  } catch {}
}

// ?w= URL 파라미터에서 토큰 추가
export function addOwnerToken(token: string): void {
  saveMyWish(token);
}

export function clearMyWishes(): void {
  try {
    localStorage.removeItem("santa_my_wishes");
    localStorage.removeItem("santa_read_replies");
    localStorage.removeItem("santa_wish_tokens");
  } catch {}
}

// wishId → ownerToken 매핑 (카카오 내 수염 저장용)
export function saveMyWishMapping(wishId: number, ownerToken: string): void {
  try {
    const raw = localStorage.getItem("santa_wish_tokens");
    const map: Record<string, string> = raw ? JSON.parse(raw) : {};
    map[String(wishId)] = ownerToken;
    localStorage.setItem("santa_wish_tokens", JSON.stringify(map));
  } catch {}
}

export function getOwnerTokenForWish(wishId: number): string | null {
  try {
    const raw = localStorage.getItem("santa_wish_tokens");
    if (!raw) return null;
    const map: Record<string, string> = JSON.parse(raw);
    return map[String(wishId)] ?? null;
  } catch {
    return null;
  }
}

export function getReadReplyIds(): Set<number> {
  try {
    const raw = localStorage.getItem("santa_read_replies");
    if (!raw) return new Set();
    return new Set(JSON.parse(raw) as number[]);
  } catch {
    return new Set();
  }
}

export function markReplyRead(replyId: number): void {
  try {
    const raw = localStorage.getItem("santa_read_replies");
    const list: number[] = raw ? JSON.parse(raw) : [];
    if (!list.includes(replyId)) {
      list.push(replyId);
      localStorage.setItem("santa_read_replies", JSON.stringify(list));
    }
  } catch {}
}
