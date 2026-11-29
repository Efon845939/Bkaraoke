"use client";

import { useEffect } from "react";

const GLYPHS = ["✦", "★", "♥", "✧", "♪"];
const COLORS = ["#FF3E9D", "#3E6BFF", "#1C0F3A", "#2BD99A"];

/**
 * Tiny sticker-sparkle on tap/click. Silent, decorative, skipped entirely
 * when the user prefers reduced motion. Replaces the old VHS overlay.
 */
export default function ClickSparks() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let n = 0;
    function onDown(e: PointerEvent) {
      const el = document.createElement("span");
      el.className = "click-spark";
      el.setAttribute("aria-hidden", "true");
      el.textContent = GLYPHS[n % GLYPHS.length];
      el.style.color = COLORS[n % COLORS.length];
      el.style.left = `${e.clientX}px`;
      el.style.top = `${e.clientY}px`;
      n++;
      document.body.appendChild(el);
      window.setTimeout(() => el.remove(), 450);
    }
    window.addEventListener("pointerdown", onDown, { passive: true });
    return () => window.removeEventListener("pointerdown", onDown);
  }, []);
  return null;
}
