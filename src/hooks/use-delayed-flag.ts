import { useEffect, useState } from "react";

/** Delays showing loading skeletons briefly so fast cache hits never flash. */
export function useDelayedFlag(active: boolean, delayMs = 120): boolean {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!active) {
      setVisible(false);
      return;
    }
    const timer = window.setTimeout(() => setVisible(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [active, delayMs]);

  return active && visible;
}
