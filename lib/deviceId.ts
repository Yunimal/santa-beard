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

export function saveMyWish(wishId: number, ownerToken: string): void {
  try {
    const raw = localStorage.getItem("santa_my_wishes");
    const list: Array<{ wishId: number; ownerToken: string }> = raw ? JSON.parse(raw) : [];
    list.push({ wishId, ownerToken });
    localStorage.setItem("santa_my_wishes", JSON.stringify(list));
  } catch {
    // localStorage 접근 불가 시 무시
  }
}
