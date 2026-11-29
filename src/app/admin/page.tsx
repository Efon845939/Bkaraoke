"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { signInAnonymously } from "firebase/auth";
import md5 from "crypto-js/md5";
import {
  collection,
  doc,
  addDoc,
  serverTimestamp,
  writeBatch,
  getDocs,
  updateDoc,
  deleteDoc,
} from "firebase/firestore";
import { formatDistance } from "date-fns";
import { tr } from "date-fns/locale";
import { ShieldAlert, Pencil, Trash2, Save, UploadCloud, LogOut, Check, X, Undo2 } from "lucide-react";

import { useCollection, useFirebase, useMemoFirebase } from "@/firebase";
import GenZBackground from "@/components/GenZBackground";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useOwnerSongRequestToast } from "@/lib/owner-toast-notify";
import { CATEGORIES, getCategory, isSafeUrl, titleKey, type Category } from "@/lib/categories";
import { songTime, type Song } from "@/lib/types";

type Role = "owner" | "admin";

type AuditLog = {
  id: string;
  action: string;
  songTitle: string;
  performedBy: Role;
  timestamp: any;
};

// Firestore tek batch'te en fazla 500 işlem kabul eder. Güvenli tarafta kalıyoruz.
const BATCH_LIMIT = 400;
const ROLE_KEY = "bkaraoke:role";

// --- YARDIMCILAR ---

/** "Şarkı;Link;Karaoke" veya TAB ile ayrılmış satırları parse eder. */
function parseBulkLines(text: string) {
  const rows: { title: string; normal: string; karaoke: string }[] = [];
  let bad = 0;
  for (const raw of (text || "").replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const sep = line.includes("\t") ? "\t" : ";";
    const parts = line.split(sep).map((p) => p.trim());
    const [title = "", normal = "", karaoke = ""] = parts;
    if (parts.length !== 3 || !title || !isSafeUrl(karaoke) || (normal && !isSafeUrl(normal))) {
      bad++;
      continue;
    }
    rows.push({ title, normal, karaoke });
  }
  return { rows, bad };
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// --- GİRİŞ EKRANI ---

function AccessPanel({ onLogin, error }: { onLogin: (pw: string) => void; error: string | null }) {
  const [pw, setPw] = useState("");
  return (
    <div className="relative grid min-h-screen place-items-center">
      <GenZBackground />
      <div className="glass mx-auto w-[min(400px,90%)] p-8">
        <h1 className="mb-1 text-center font-headline text-3xl font-black">
          backstage <span className="gz-gradient-text">🔒</span>
        </h1>
        <p className="mb-6 text-center text-sm text-white/50">sadece ekip girebilir</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onLogin(pw);
          }}
          className="flex flex-col gap-4"
        >
          <input
            type="password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            placeholder="parola"
            autoComplete="current-password"
            className="gz-input text-center"
          />
          {error && <p className="text-center text-sm font-bold text-red-400">{error}</p>}
          <button type="submit" className="gz-btn">
            giriş
          </button>
          <Link href="/" className="mt-2 text-center text-sm text-white/40 transition-colors hover:text-primary">
            ← lobiye dön
          </Link>
        </form>
      </div>
    </div>
  );
}

// --- ŞARKI SATIRI ---

function SongRow({
  song,
  canModerate,
  onStatus,
  onEdit,
  onDelete,
}: {
  song: Song;
  canModerate: boolean;
  onStatus: (s: Song, status: Song["status"]) => void;
  onEdit: (s: Song) => void;
  onDelete: (s: Song) => void;
}) {
  const cat = getCategory(song.category);
  return (
    <div
      className={`flex flex-col items-start justify-between gap-3 rounded-2xl border p-4 transition-colors md:flex-row md:items-center ${cat.ui.card}`}
    >
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
          <span className={`rounded-full px-2 py-0.5 font-bold ${cat.ui.chip}`}>
            {cat.emoji} {cat.label}
          </span>
          <span className="text-white/50">{song.studentName}</span>
        </div>
        <strong className={`block text-lg ${cat.ui.title}`}>{song.songTitle}</strong>
        <div className="mt-1 flex flex-wrap gap-x-4 text-xs">
          {isSafeUrl(song.karaokeLink) ? (
            <a href={song.karaokeLink} target="_blank" rel="noopener noreferrer" className={`hover:underline ${cat.ui.link}`}>
              🎤 karaoke
            </a>
          ) : (
            <span className="text-red-400">⚠ karaoke linki geçersiz</span>
          )}
          {isSafeUrl(song.songLink) && (
            <a href={song.songLink!} target="_blank" rel="noopener noreferrer" className="text-white/60 hover:underline">
              🎵 orijinal
            </a>
          )}
        </div>
      </div>

      {canModerate && (
        <div className="flex w-full items-center justify-end gap-2 md:w-auto">
          {song.status !== "approved" && (
            <Button size="sm" onClick={() => onStatus(song, "approved")} className="bg-lime-300 text-black hover:bg-lime-200">
              <Check className="size-4" /> onayla
            </Button>
          )}
          {song.status === "pending" && (
            <Button size="sm" variant="outline" onClick={() => onStatus(song, "rejected")} className="border-red-500/40 text-red-300 hover:bg-red-500/20">
              <X className="size-4" /> reddet
            </Button>
          )}
          {song.status !== "pending" && (
            <Button size="sm" variant="ghost" onClick={() => onStatus(song, "pending")} className="text-yellow-300 hover:bg-yellow-500/10">
              <Undo2 className="size-4" /> beklemeye al
            </Button>
          )}
          <Button onClick={() => onEdit(song)} size="icon" variant="ghost" className="size-9" aria-label="düzenle">
            <Pencil className="size-4" />
          </Button>
          <Button onClick={() => onDelete(song)} size="icon" variant="ghost" className="size-9 text-red-400 hover:text-red-300" aria-label="sil">
            <Trash2 className="size-4" />
          </Button>
        </div>
      )}
    </div>
  );
}

// --- ANA SAYFA ---

export default function AdminPage() {
  const { firestore, auth } = useFirebase();
  const { toast } = useToast();

  const [role, setRole] = useState<Role | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [bulkText, setBulkText] = useState<Record<Category, string>>({ genz: "", "90lar": "", sevgililer: "" });
  const [busy, setBusy] = useState(false);
  const [showDeleteAll, setShowDeleteAll] = useState(false);
  const [defaultTarget, setDefaultTarget] = useState<Category | null>(null);
  const [editTarget, setEditTarget] = useState<Song | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Song | null>(null);

  // Sayfa yenilenince tekrar parola sormasın (sekme kapanınca unutulur)
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(ROLE_KEY);
      if (saved === "owner" || saved === "admin") setRole(saved);
    } catch {}
  }, []);

  useEffect(() => {
    if (!auth || auth.currentUser) return;
    signInAnonymously(auth).catch((e) => console.error("Anonymous sign-in failed (admin):", e));
  }, [auth]);

  const songRequestsQuery = useMemoFirebase(() => (firestore ? collection(firestore, "song_requests") : null), [firestore]);
  // Denetim kayıtlarını sadece owner'a çek (gereksiz okuma/izin hatası olmasın)
  const auditLogsQuery = useMemoFirebase(
    () => (firestore && role === "owner" ? collection(firestore, "audit_logs") : null),
    [firestore, role]
  );

  const { data: songs, isLoading } = useCollection<Song>(songRequestsQuery);
  const { data: logs, error: logsError } = useCollection<AuditLog>(auditLogsQuery);

  useOwnerSongRequestToast({ role, songs, toast });

  const canModerate = role === "owner" || role === "admin";
  const isOwner = role === "owner";

  const sortedSongs = useMemo(() => [...(songs ?? [])].sort((a, b) => songTime(b) - songTime(a)), [songs]);
  const sortedLogs = useMemo(
    () => [...(logs ?? [])].sort((a, b) => songTime({ createdAt: b.timestamp }) - songTime({ createdAt: a.timestamp })),
    [logs]
  );

  const pending = sortedSongs.filter((s) => s.status === "pending");
  const rejected = sortedSongs.filter((s) => s.status === "rejected");
  const approvedBy = (c: Category) => sortedSongs.filter((s) => s.status === "approved" && getCategory(s.category).id === c);

  function fail(what: string, e: unknown) {
    console.error(what, e);
    const code = (e as any)?.code;
    toast({
      variant: "destructive",
      title: `${what} başarısız`,
      description:
        code === "permission-denied"
          ? "Firestore izin vermedi (firestore.rules). README'deki 'Yönetici izinleri' kısmına bak."
          : (e as any)?.message || "bilinmeyen hata",
    });
  }

  async function addAudit(action: string, songTitle: string) {
    if (!firestore || !role) return;
    try {
      await addDoc(collection(firestore, "audit_logs"), { action, songTitle, performedBy: role, timestamp: serverTimestamp() });
    } catch (e) {
      console.error("Audit log failed:", e);
    }
  }

  async function bulkAdd(cat: Category, source: "manual" | "default") {
    if (!firestore || !auth?.currentUser) return;
    const config = getCategory(cat);
    const text =
      source === "manual"
        ? bulkText[cat]
        : config.defaults
            .map((l) => {
              const [t = "", n = "", k = ""] = l.split("\t").map((p) => p.trim());
              return `${t};${n};${k}`;
            })
            .join("\n");

    const { rows, bad } = parseBulkLines(text);

    // Zaten veritabanında olan şarkıları atla (varsayılanı iki kere yükleyince çift kayıt olmasın)
    const existing = new Set((songs ?? []).map((s) => titleKey(s.songTitle)));
    const fresh = rows.filter((r) => {
      const k = titleKey(r.title);
      if (existing.has(k)) return false;
      existing.add(k);
      return true;
    });
    const skipped = rows.length - fresh.length;

    if (!fresh.length) {
      toast({ title: "eklenecek yeni şarkı yok", description: `${skipped} zaten listede, ${bad} hatalı satır.` });
      setDefaultTarget(null);
      return;
    }

    setBusy(true);
    try {
      for (const part of chunk(fresh, BATCH_LIMIT)) {
        const batch = writeBatch(firestore);
        for (const r of part) {
          batch.set(doc(collection(firestore, "song_requests")), {
            studentName: config.systemName,
            songTitle: r.title,
            songLink: r.normal || null,
            karaokeLink: r.karaoke,
            status: "approved",
            category: cat,
            createdAt: serverTimestamp(),
            studentId: auth.currentUser.uid,
          });
        }
        await batch.commit();
      }
      await addAudit(`Toplu eklendi [${cat}] (${fresh.length} şarkı)`, "TOPLU");
      toast({
        title: `${config.emoji} ${fresh.length} şarkı eklendi`,
        description: `${skipped} zaten vardı, ${bad} satır hatalıydı.`,
      });
      if (source === "manual") setBulkText((p) => ({ ...p, [cat]: "" }));
    } catch (e) {
      fail("Toplu ekleme", e);
    } finally {
      setBusy(false);
      setDefaultTarget(null);
    }
  }

  async function deleteAll() {
    if (!firestore) return;
    setBusy(true);
    try {
      const snap = await getDocs(collection(firestore, "song_requests"));
      for (const part of chunk(snap.docs, BATCH_LIMIT)) {
        const batch = writeBatch(firestore);
        part.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
      await addAudit("Tüm liste silindi", "ALL");
      toast({ title: "tertemiz oldu 🧹" });
    } catch (e) {
      fail("Toplu silme", e);
    } finally {
      setBusy(false);
      setShowDeleteAll(false);
    }
  }

  async function setStatus(song: Song, status: Song["status"]) {
    if (!firestore) return;
    try {
      await updateDoc(doc(firestore, "song_requests", song.id), { status });
      addAudit(`Durum "${status}" olarak değiştirildi`, song.songTitle);
    } catch (e) {
      fail("Durum değiştirme", e);
    }
  }

  async function confirmDelete() {
    if (!firestore || !deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      await deleteDoc(doc(firestore, "song_requests", target.id));
      addAudit("Silindi", target.songTitle);
    } catch (e) {
      fail("Silme", e);
    }
  }

  async function saveEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!firestore || !editTarget) return;
    const fd = new FormData(e.currentTarget);
    const karaokeLink = String(fd.get("karaokeLink") ?? "").trim();
    const songLink = String(fd.get("songLink") ?? "").trim();
    if (!isSafeUrl(karaokeLink) || (songLink && !isSafeUrl(songLink))) {
      toast({ variant: "destructive", title: "linkler https:// ile başlamalı" });
      return;
    }
    const target = editTarget;
    setEditTarget(null);
    try {
      await updateDoc(doc(firestore, "song_requests", target.id), {
        studentName: String(fd.get("studentName") ?? "").trim(),
        songTitle: String(fd.get("songTitle") ?? "").trim(),
        songLink: songLink || null,
        karaokeLink,
        category: String(fd.get("category")) as Category,
      });
      addAudit("Düzenlendi", String(fd.get("songTitle")));
    } catch (err) {
      fail("Düzenleme", err);
    }
  }

  function handleLogin(pw: string) {
    // NOT: Bu kontrol tarayıcıda çalışır, gerçek güvenlik değildir. README'ye bak.
    const hashed = md5(pw).toString();
    const r: Role | null =
      hashed === "0a8a46f5c4a84c9f35cf8f8a231d1936" ? "owner" : hashed === "bfbb9631e2d34e8875654a7402a19f1b" ? "admin" : null;
    if (!r) {
      setLoginError("yanlış parola");
      return;
    }
    setRole(r);
    setLoginError(null);
    try {
      sessionStorage.setItem(ROLE_KEY, r);
    } catch {}
  }

  function logout() {
    setRole(null);
    try {
      sessionStorage.removeItem(ROLE_KEY);
    } catch {}
  }

  if (!role) return <AccessPanel onLogin={handleLogin} error={loginError} />;

  const rowProps = { canModerate, onStatus: setStatus, onEdit: setEditTarget, onDelete: setDeleteTarget };
  const emptyBox = (text: string) => (
    <div className="rounded-2xl border border-dashed border-white/10 p-10 text-center text-white/40">{text}</div>
  );

  return (
    <div className="relative min-h-screen p-4 sm:p-6">
      <GenZBackground />
      <div className="mx-auto w-[min(1200px,100%)]">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h1 className="font-headline text-3xl font-black">
              <span className="gz-gradient-text">{isOwner ? "owner mode" : "yönetici paneli"}</span>
            </h1>
            <p className="mt-1 text-sm text-white/50">istekleri onayla, listeyi yönet.</p>
          </div>
          <div className="flex gap-2">
            <Link href="/" className="rounded-xl border border-white/20 px-4 py-2 text-sm font-semibold transition hover:border-primary hover:text-primary">
              lobiye dön
            </Link>
            <Button variant="ghost" onClick={logout} className="text-white/60">
              <LogOut className="size-4" /> çıkış
            </Button>
          </div>
        </div>

        {isLoading ? (
          <div className="animate-pulse p-10 text-center text-xl font-bold text-primary">yükleniyor...</div>
        ) : (
          <Tabs defaultValue="requests" className="space-y-6">
            <TabsList className="flex h-auto flex-wrap justify-start gap-2 rounded-2xl border border-white/10 bg-black/40 p-1.5">
              <TabsTrigger value="requests" className="rounded-xl py-2 data-[state=active]:bg-yellow-300 data-[state=active]:text-black">
                ⏳ bekleyenler ({pending.length})
              </TabsTrigger>
              {CATEGORIES.map((c) => (
                <TabsTrigger key={c.id} value={c.id} className={`rounded-xl py-2 ${c.ui.tab}`}>
                  {c.emoji} {c.label} ({approvedBy(c.id).length})
                </TabsTrigger>
              ))}
              <TabsTrigger value="rejected" className="rounded-xl py-2 data-[state=active]:bg-red-500 data-[state=active]:text-white">
                🚫 reddedilenler ({rejected.length})
              </TabsTrigger>
              {isOwner && (
                <TabsTrigger value="bulk-add" className="rounded-xl py-2 data-[state=active]:bg-sky-400 data-[state=active]:text-black">
                  🚀 şarkı ekle
                </TabsTrigger>
              )}
              {isOwner && (
                <TabsTrigger value="audit" className="rounded-xl py-2 data-[state=active]:bg-white data-[state=active]:text-black">
                  📋 denetim
                </TabsTrigger>
              )}
            </TabsList>

            <TabsContent value="requests" className="grid gap-3">
              {pending.length === 0 ? emptyBox("bekleyen istek yok, herkes şarkı söylüyor olmalı") : pending.map((s) => <SongRow key={s.id} song={s} {...rowProps} />)}
            </TabsContent>

            {CATEGORIES.map((c) => {
              const list = approvedBy(c.id);
              return (
                <TabsContent key={c.id} value={c.id} className="grid gap-2">
                  {list.length === 0 ? emptyBox("bu liste boş") : list.map((s) => <SongRow key={s.id} song={s} {...rowProps} />)}
                </TabsContent>
              );
            })}

            <TabsContent value="rejected" className="grid gap-2">
              {rejected.length === 0 ? emptyBox("reddedilen yok") : rejected.map((s) => <SongRow key={s.id} song={s} {...rowProps} />)}
            </TabsContent>

            {isOwner && (
              <TabsContent value="bulk-add" className="space-y-6">
                {CATEGORIES.map((c) => (
                  <div key={c.id} className="glass overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 p-4">
                      <h3 className={`font-headline text-lg font-extrabold ${c.ui.title}`}>
                        {c.emoji} {c.label}
                      </h3>
                      {c.defaults.length > 0 && (
                        <Button variant="outline" size="sm" onClick={() => setDefaultTarget(c.id)} disabled={busy}>
                          <UploadCloud className="size-4" /> hazır repertuvarı yükle ({c.defaults.length})
                        </Button>
                      )}
                    </div>
                    <div className="p-4 sm:p-6">
                      <p className="mb-2 text-sm text-white/50">
                        her satıra bir şarkı. format: <code className="text-primary">Sanatçı - Şarkı;OrijinalLink;KaraokeLink</code>{" "}
                        (Excel/Sheets'ten kopyalanan TAB'lı satırlar da olur). Orijinal link boş bırakılabilir ama iki <code>;</code> kalmalı.
                      </p>
                      <Textarea
                        value={bulkText[c.id]}
                        onChange={(e) => setBulkText((p) => ({ ...p, [c.id]: e.target.value }))}
                        placeholder={`Sanatçı - Şarkı;https://...;https://...`}
                        className="gz-input min-h-[140px] font-mono text-xs"
                      />
                      <div className="mt-4 flex justify-end">
                        <Button onClick={() => bulkAdd(c.id, "manual")} disabled={busy || !bulkText[c.id].trim()} className={c.ui.button}>
                          <Save className="size-4" /> {c.label} listesine ekle
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </TabsContent>
            )}

            {isOwner && (
              <TabsContent value="audit" className="space-y-8">
                <div className="gz-scroll grid max-h-[500px] gap-2 overflow-y-auto pr-2">
                  {logsError
                    ? emptyBox("denetim kayıtları okunamadı (firestore.rules izin vermiyor olabilir)")
                    : sortedLogs.length === 0
                      ? emptyBox("kayıt yok")
                      : sortedLogs.map((l) => (
                          <div key={l.id} className="flex justify-between gap-4 rounded-xl border border-white/10 bg-white/5 p-3 text-sm">
                            <div>
                              <span className="font-bold text-sky-300">{l.songTitle}</span> <span className="text-white/70">— {l.action}</span>
                            </div>
                            <div className="shrink-0 text-xs text-white/40">
                              {l.timestamp?.toDate ? formatDistance(l.timestamp.toDate(), new Date(), { addSuffix: true, locale: tr }) : "..."}
                            </div>
                          </div>
                        ))}
                </div>

                <div className="rounded-3xl border border-red-900/60 bg-red-950/20 p-6">
                  <h2 className="mb-4 flex items-center gap-2 text-xl font-bold text-red-400">
                    <ShieldAlert /> tehlikeli bölge
                  </h2>
                  <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
                    <p className="text-sm text-red-200/70">
                      tüm şarkıları (repertuvar dahil) siler, geri alınamaz. hazır listeler kodda durduğu için tekrar yüklenebilir ama
                      öğrenci istekleri gider.
                    </p>
                    <Button variant="destructive" onClick={() => setShowDeleteAll(true)} disabled={busy} className="h-12 w-full font-bold sm:w-auto">
                      TÜM LİSTEYİ SİL
                    </Button>
                  </div>
                </div>
              </TabsContent>
            )}
          </Tabs>
        )}
      </div>

      {/* DÜZENLEME */}
      <Dialog open={!!editTarget} onOpenChange={(o) => !o && setEditTarget(null)}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle className="font-headline text-2xl">şarkıyı düzenle</DialogTitle>
          </DialogHeader>
          {editTarget && (
            <form onSubmit={saveEdit}>
              <div className="flex flex-col gap-4 py-4">
                <label className="space-y-1 text-xs text-white/50">
                  istek yapan
                  <Input name="studentName" defaultValue={editTarget.studentName} />
                </label>
                <label className="space-y-1 text-xs text-white/50">
                  şarkı adı
                  <Input name="songTitle" defaultValue={editTarget.songTitle} required className="font-bold" />
                </label>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="space-y-1 text-xs text-white/50">
                    orijinal link
                    <Input name="songLink" defaultValue={editTarget.songLink || ""} className="text-xs" />
                  </label>
                  <label className="space-y-1 text-xs text-primary">
                    karaoke link
                    <Input name="karaokeLink" defaultValue={editTarget.karaokeLink} required className="text-xs" />
                  </label>
                </div>
                <label className="space-y-1 text-xs text-white/50">
                  liste
                  <Select name="category" defaultValue={getCategory(editTarget.category).id}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CATEGORIES.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.emoji} {c.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>
              </div>
              <DialogFooter className="gap-2">
                <Button type="button" variant="ghost" onClick={() => setEditTarget(null)}>
                  vazgeç
                </Button>
                <Button type="submit">kaydet</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* TEK ŞARKI SİLME ONAYI */}
      <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-headline text-xl">silinsin mi?</DialogTitle>
            <DialogDescription>
              <strong className="text-white">{deleteTarget?.songTitle}</strong> kalıcı olarak silinecek.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              vazgeç
            </Button>
            <Button variant="destructive" onClick={confirmDelete}>
              sil
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* HAZIR LİSTE YÜKLEME ONAYI */}
      <Dialog open={!!defaultTarget} onOpenChange={(o) => !o && setDefaultTarget(null)}>
        <DialogContent>
          {defaultTarget && (
            <>
              <DialogHeader>
                <DialogTitle className="font-headline text-2xl">
                  {getCategory(defaultTarget).emoji} {getCategory(defaultTarget).label} yüklensin mi?
                </DialogTitle>
                <DialogDescription>
                  kodda kayıtlı {getCategory(defaultTarget).defaults.length} şarkı onaylı olarak eklenir. listede zaten olan şarkılar atlanır,
                  yani çift kayıt olmaz.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="gap-2">
                <Button variant="ghost" onClick={() => setDefaultTarget(null)}>
                  iptal
                </Button>
                <Button onClick={() => bulkAdd(defaultTarget, "default")} disabled={busy} className={getCategory(defaultTarget).ui.button}>
                  yükle
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* HEPSİNİ SİL ONAYI */}
      <Dialog open={showDeleteAll} onOpenChange={setShowDeleteAll}>
        <DialogContent className="border-red-500/50">
          <DialogHeader>
            <DialogTitle className="font-headline text-3xl text-red-500">her şey silinsin mi?</DialogTitle>
            <DialogDescription className="text-red-200">bekleyen, onaylı, reddedilen tüm şarkılar kalıcı olarak gider.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4 gap-2">
            <Button variant="ghost" onClick={() => setShowDeleteAll(false)}>
              vazgeç, silme
            </Button>
            <Button variant="destructive" onClick={deleteAll} disabled={busy} className="font-bold">
              evet, sil
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
