import type { Category } from "./categories";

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

export function songTime(s: { createdAt?: any }): number {
  const c = s?.createdAt;
  if (c?.toDate) return c.toDate().getTime();
  if (c instanceof Date) return c.getTime();
  if (typeof c === "number") return c;
  return 0;
}
