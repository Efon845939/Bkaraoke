"use client";

import { useEffect, useState } from "react";

/** True once `active` has stayed true for `ms` (e.g. a load that never finishes). */
export function useSlow(active: boolean, ms = 10000) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!active) return;
    const t = window.setTimeout(() => setSlow(true), ms);
    return () => window.clearTimeout(t);
  }, [active, ms]);
  return slow;
}
