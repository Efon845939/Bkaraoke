// Şarkı listeleri (kategoriler) tek yerde tanımlı.
// `id` Firestore'da saklanan değer: ESKİ KAYITLAR BOZULMASIN DİYE "90lar" ve
// "sevgililer" id'lerini DEĞİŞTİRME. Sadece label/emoji vs. değiştirilebilir.
// Yeni liste eklemek = buraya bir obje eklemek + repertoire.ts'e bir array.

import { DEFAULT_90S_TEXT, GENZ_BULK_TEXT, VALENTINES_BULK_TEXT } from "./repertoire";

export type Category = "genz" | "90lar" | "sevgililer";

export type CategoryConfig = {
  id: Category;
  label: string;
  emoji: string;
  tagline: string;
  /** Sistem tarafından eklenen kayıtlarda "istek yapan" olarak görünen isim */
  systemName: string;
  /** Hazır (varsayılan) repertuvar */
  defaults: readonly string[];
  /** Tailwind sınıfları (tam string olmalı ki Tailwind JIT bulabilsin) */
  ui: {
    chip: string;
    card: string;
    title: string;
    link: string;
    tab: string;
    button: string;
  };
};

export const CATEGORIES: readonly CategoryConfig[] = [
  {
    id: "genz",
    label: "Gen Z Bangers",
    emoji: "⚡",
    tagline: "tiktok'ta dönen, kulaklıkta patlayan şarkılar",
    systemName: "Sistem (Gen Z)",
    defaults: GENZ_BULK_TEXT,
    ui: {
      chip: "bg-lime-300 text-black",
      card: "border-lime-300/30 bg-lime-300/5 hover:bg-lime-300/10",
      title: "text-lime-200",
      link: "text-lime-300",
      tab: "data-[state=active]:bg-lime-300 data-[state=active]:text-black",
      button: "bg-lime-300 text-black hover:bg-lime-200",
    },
  },
  {
    id: "90lar",
    label: "90'lar Throwback",
    emoji: "📼",
    tagline: "annenlerin gençliği ama sen de biliyorsun",
    systemName: "Sistem (90'lar)",
    defaults: DEFAULT_90S_TEXT,
    ui: {
      chip: "bg-fuchsia-500 text-white",
      card: "border-fuchsia-500/30 bg-fuchsia-500/5 hover:bg-fuchsia-500/10",
      title: "text-fuchsia-200",
      link: "text-fuchsia-300",
      tab: "data-[state=active]:bg-fuchsia-500 data-[state=active]:text-white",
      button: "bg-fuchsia-500 text-white hover:bg-fuchsia-400",
    },
  },
  {
    id: "sevgililer",
    label: "Sevgi Listesi",
    emoji: "💘",
    tagline: "duygusal anlar için, ağlamak serbest",
    systemName: "Sistem (❤️ Liste)",
    defaults: VALENTINES_BULK_TEXT,
    ui: {
      chip: "bg-pink-500 text-white",
      card: "border-pink-500/30 bg-pink-500/5 hover:bg-pink-500/10",
      title: "text-pink-200",
      link: "text-pink-300",
      tab: "data-[state=active]:bg-pink-500 data-[state=active]:text-white",
      button: "bg-pink-500 text-white hover:bg-pink-400",
    },
  },
] as const;

export const DEFAULT_CATEGORY: Category = "genz";

export function getCategory(id: string | undefined | null): CategoryConfig {
  // Kategorisi olmayan eski kayıtlar her zaman 90'lar listesine aitti.
  const found = CATEGORIES.find((c) => c.id === id);
  return found ?? CATEGORIES.find((c) => c.id === "90lar")!;
}

/** Sadece http/https linklerine izin ver — `javascript:` gibi linkler XSS açığıdır. */
export function isSafeUrl(s: string | undefined | null): boolean {
  if (!s) return false;
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

/** Başlık karşılaştırması için normalize (tekrar eden şarkıları yakalamak için). */
export function titleKey(s: string): string {
  return (s || "")
    .toLocaleLowerCase("tr")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}
