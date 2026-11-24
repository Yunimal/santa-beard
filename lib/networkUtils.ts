import { devLog } from './devMode';

export async function retryFetch(
  url: string,
  options?: RequestInit,
  timeoutMs = 8000,
): Promise<Response> {
  const delays = [1000, 3000];

  for (let attempt = 0; attempt <= delays.length; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timer);
      return response;
    } catch (err) {
      clearTimeout(timer);
      const reason =
        err instanceof DOMException && err.name === 'AbortError'
          ? '타임아웃'
          : err instanceof Error
          ? err.message
          : String(err);
      devLog(`[네트워크] ${url} / ${reason} (시도 ${attempt + 1}/${delays.length + 1})`);

      if (attempt < delays.length) {
        await new Promise<void>((resolve) => setTimeout(resolve, delays[attempt]));
      } else {
        throw err;
      }
    }
  }

  throw new Error('fetch failed');
}
