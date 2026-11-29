// Shared song types + helpers. Field names and category values match the
// existing Firestore data — don't rename them.

export type Category = "90lar" | "sevgililer" | "genz";
export type SongStatus = "pending" | "approved" | "rejected";

export type Song = {
  id: string;
  studentName: string;
  songTitle: string;
  songLink?: string | null;
  karaokeLink: string;
  status: SongStatus;
  category?: Category;
  createdAt?: any;
  studentId?: string;
};

export const CATEGORY_ORDER: Category[] = ["sevgililer", "90lar", "genz"];

export const CATEGORIES: Record<
  Category,
  { label: string; short: string; emoji: string; blurb: string; tile: string; btn: string }
> = {
  sevgililer: {
    label: "Sevgi listesi",
    short: "Sevgi",
    emoji: "💘",
    blurb: "Duygusal anlar, ortak nakaratlar.",
    tile: "bg-bubble text-white",
    btn: "btn-bubble",
  },
  "90lar": {
    label: "90'lar listesi",
    short: "90'lar",
    emoji: "📼",
    blurb: "Annenlerin de bildiği bangerlar.",
    tile: "bg-sky text-white",
    btn: "btn-sky",
  },
  genz: {
    label: "Gen Z listesi",
    short: "Gen Z",
    emoji: "🫶",
    blurb: "TikTok'ta dönen her şey.",
    tile: "bg-mint text-ink",
    btn: "bg-mint",
  },
};

/** Missing/unknown category = legacy data, which always lived in the 90s list. */
export function categoryOf(s: Pick<Song, "category">): Category {
  return s.category === "sevgililer" || s.category === "genz" ? s.category : "90lar";
}

export function normalizeText(s: string) {
  return (s || "").replace(/\s+/g, " ").trim();
}

/** Only http(s) links are accepted — blocks javascript:/data: URLs. */
export function isHttpUrl(s: string) {
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

/** Same limits firestore.rules enforces. */
export const LIMITS = { name: 120, title: 200, url: 2048 } as const;

/** Normalized form to store (lower-case scheme etc.) — matches the rules regex. */
export function normalizeUrl(s: string) {
  return new URL(s.trim()).href;
}

/** Returns a user-facing problem with a song's fields, or null if valid. */
export function songProblem(f: { studentName: string; songTitle: string; karaokeLink: string; songLink?: string | null }) {
  if (!f.songTitle) return "Şarkı adı boş olamaz.";
  if (f.songTitle.length > LIMITS.title) return `Şarkı adı en fazla ${LIMITS.title} karakter olabilir.`;
  if (f.studentName.length > LIMITS.name) return `İsim en fazla ${LIMITS.name} karakter olabilir.`;
  if (!isHttpUrl(f.karaokeLink) || f.karaokeLink.length > LIMITS.url) return "Karaoke linki https:// ile başlamalı.";
  if (f.songLink && (!isHttpUrl(f.songLink) || f.songLink.length > LIMITS.url)) return "Orijinal link https:// ile başlamalı.";
  return null;
}

/** Use when rendering a stored link as href. Unsafe or empty → undefined. */
export function safeHref(s?: string | null) {
  return s && isHttpUrl(s) ? s : undefined;
}

export function createdAtMs(s: { createdAt?: any }) {
  const v = s.createdAt;
  if (v?.toDate) return v.toDate().getTime();
  if (v instanceof Date) return v.getTime();
  if (typeof v === "number") return v;
  return 0;
}

/** Split an array into chunks (Firestore batches max out at 500 writes). */
export function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}
