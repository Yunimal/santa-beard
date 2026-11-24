import { useState, useEffect } from "react";

const FONT_SPEC = "400 1em GaeguLetter";
const TIMEOUT_MS = 3000;

/**
 * Returns true when GaeguLetter is ready (or after 3s timeout).
 * Uses document.fonts.load so the promise resolves as soon as the font
 * arrives, without waiting for the full 3s block period.
 */
export function useFontReady(): boolean {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (typeof document === "undefined" || !document.fonts) {
      setReady(true);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      if (!cancelled) setReady(true);
    }, TIMEOUT_MS);

    document.fonts.load(FONT_SPEC, "가나다").then(() => {
      if (!cancelled) {
        clearTimeout(timer);
        setReady(true);
      }
    }).catch(() => {
      if (!cancelled) setReady(true);
    });

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  return ready;
}
