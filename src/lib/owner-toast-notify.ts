"use client";

import { useEffect, useRef } from "react";
import type { toast as toastFn } from "@/hooks/use-toast";
import { createdAtMs, type Song } from "@/lib/songs";

/**
 * Shows a toast in the owner panel when a new *pending* request arrives.
 *
 * Uses a createdAt watermark rather than "last id": approving, rejecting or
 * deleting the newest request would otherwise make an older one look new.
 * The first snapshot only sets the watermark, so opening the panel is quiet.
 */
export function useOwnerSongRequestToast(opts: {
  role: "admin" | "owner" | null;
  songs: Song[] | null | undefined;
  toast: typeof toastFn;
}) {
  const { role, songs, toast } = opts;
  const watermark = useRef<number | null>(null);

  useEffect(() => {
    if (role !== "owner" || !songs) return;
    const newestMs = songs.reduce((m, s) => Math.max(m, createdAtMs(s)), 0);
    if (watermark.current === null) {
      watermark.current = newestMs;
      return;
    }
    const fresh = songs
      .filter((s) => s.status === "pending" && createdAtMs(s) > watermark.current!)
      .sort((a, b) => createdAtMs(b) - createdAtMs(a));
    watermark.current = Math.max(watermark.current, newestMs);
    if (!fresh.length) return;
    const s = fresh[0];
    toast({
      title: fresh.length > 1 ? `${fresh.length} yeni istek 🎤` : "Yeni istek 🎤",
      description: `${s.studentName} · ${s.songTitle}`,
    });
  }, [role, songs, toast]);
}
