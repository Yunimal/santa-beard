const DEV_KEY_STORAGE = 'devKey';

export function isDevMode(): boolean {
  if (typeof window === 'undefined') return false;
  const { hostname } = window.location;
  if (hostname === 'localhost' || hostname === '127.0.0.1') return true;
  return !!localStorage.getItem(DEV_KEY_STORAGE);
}

export function getDevKey(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(DEV_KEY_STORAGE);
}

export function setDevKey(key: string): void {
  localStorage.setItem(DEV_KEY_STORAGE, key);
}

export function clearDevKey(): void {
  localStorage.removeItem(DEV_KEY_STORAGE);
}

export function devHeaders(): Record<string, string> {
  const key = getDevKey();
  if (!key) return {};
  return { 'x-dev-key': key };
}

export function devLog(...args: unknown[]): void {
  if (isDevMode()) console.log(...args);
}

/** dev 전용 타이밍 측정. reset()으로 t0 찍고, mark()로 delta 출력 */
export const timing = {
  t0: 0,
  reset(label: string) {
    this.t0 = performance.now();
    if (isDevMode()) console.log(`[타이밍 시작] ${label}`);
  },
  mark(label: string) {
    if (!isDevMode()) return;
    const delta = this.t0 ? Math.round(performance.now() - this.t0) : '?';
    console.log(`[타이밍] +${delta}ms ${label}`);
  },
};
