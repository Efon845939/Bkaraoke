"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { signInAnonymously } from "firebase/auth";
import {
  collection,
  doc,
  addDoc,
  getDoc,
  serverTimestamp,
  writeBatch,
  getDocs,
  updateDoc,
  deleteDoc,
} from "firebase/firestore";
import { formatDistance } from "date-fns";
import { tr } from "date-fns/locale";
import { Copy, Pencil, Search, ShieldAlert, Trash2, UploadCloud } from "lucide-react";

import {
  useCollection,
  useFirebase,
  useMemoFirebase,
  useUser,
} from "@/firebase";
import ClickSparks from "@/components/ClickSparks";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useSlow } from "@/hooks/use-slow";
import { useOwnerSongRequestToast } from "@/lib/owner-toast-notify";
import { DEFAULT_90S_TEXT, VALENTINES_BULK_TEXT } from "@/lib/default-songs";
import {
  CATEGORIES,
  CATEGORY_ORDER,
  categoryOf,
  chunk,
  createdAtMs,
  isHttpUrl,
  LIMITS,
  normalizeUrl,
  safeHref,
  songProblem,
  type Category,
  type Song,
} from "@/lib/songs";

type Role = "owner" | "admin";

type AuditLog = {
  id: string;
  action: string;
  songTitle: string;
  performedBy: Role;
  timestamp: any;
};

// Each imported song writes 2 docs (song + audit log); stay under the 500-op batch cap.
const SONGS_PER_BATCH = 200;
const DELETES_PER_BATCH = 450;

// Full class strings so Tailwind's JIT can see them.
const TAB_ACTIVE: Record<string, string> = {
  requests: "data-[state=active]:bg-zap",
  approved_love: "data-[state=active]:bg-bubble data-[state=active]:text-white",
  approved_90s: "data-[state=active]:bg-sky data-[state=active]:text-white",
  approved_genz: "data-[state=active]:bg-mint",
  rejected: "data-[state=active]:bg-ink data-[state=active]:text-white",
  "bulk-add": "data-[state=active]:bg-white",
  audit: "data-[state=active]:bg-lilac",
};

// Explicit utilities (not the .sticker component class) so tailwind-merge
// can override shadcn's DialogContent defaults.
const DIALOG = "rounded-[1.75rem] border-[2.5px] border-ink bg-white shadow-[6px_6px_0_#1C0F3A]";

const DEFAULT_LISTS: Partial<Record<Category, readonly string[]>> = {
  sevgililer: VALENTINES_BULK_TEXT,
  "90lar": DEFAULT_90S_TEXT,
};

const PLACEHOLDER: Record<Category, string> = {
  sevgililer: "Ajda Pekkan - O Benim Dünyam",
  "90lar": "Tarkan - Şımarık",
  genz: "Sanatçı - Şarkı adı",
};

function normalizeLine(s: string) {
  return (s || "").replace(/\r/g, "").trim();
}

function buildBulkText(list: readonly string[]) {
  return list
    .map((line) => {
      const [title = "", normal = "", karaoke = ""] = line.split("\t").map((p) => p.trim());
      return `${title};${normal};${karaoke}`;
    })
    .join("\n");
}

function AccessPanel({
  onLogin,
  error,
  checking,
}: {
  onLogin: (pw: string) => void;
  error: string | null;
  checking: boolean;
}) {
  const [pw, setPw] = useState("");
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="sticker w-full max-w-sm p-6 sm:p-8">
        <h1 className="text-4xl font-extrabold tracking-tight">Backstage</h1>
        <p className="mt-1 text-ink/70">Yönetici paneline girmek için parolayı yaz.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onLogin(pw);
          }}
          className="mt-6 flex flex-col gap-2"
        >
          <label htmlFor="pw" className="font-bold">
            Parola
          </label>
          <input
            id="pw"
            type="password"
            autoComplete="current-password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            aria-invalid={!!error || undefined}
            className="field"
          />
          {error && (
            <p role="alert" className="text-sm font-semibold text-destructive">
              {error}
            </p>
          )}
          <button type="submit" disabled={checking || !pw} className="btn btn-bubble mt-3 w-full">
            {checking ? "Kontrol ediliyor…" : "Giriş yap"}
          </button>
          <Link href="/" className="mt-2 text-center text-sm font-semibold underline underline-offset-4">
            Ana sayfaya dön
          </Link>
        </form>
      </div>
      <ClickSparks />
    </main>
  );
}

export default function AdminPage() {
  const { firestore, auth } = useFirebase();
  const { user } = useUser();
  const { toast } = useToast();

  const [role, setRole] = useState<Role | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [rulesAdmin, setRulesAdmin] = useState<boolean | null>(null);
  const [roleCheck, setRoleCheck] = useState(0);

  const [bulkText, setBulkText] = useState<Record<Category, string>>({ sevgililer: "", "90lar": "", genz: "" });
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");

  const [showDeleteAll, setShowDeleteAll] = useState(false);
  const [defaultImport, setDefaultImport] = useState<Category | null>(null);
  const [editTarget, setEditTarget] = useState<Song | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Song | null>(null);

  useEffect(() => {
    if (!auth || auth.currentUser) return;
    signInAnonymously(auth).catch((e) => console.error("Anonymous sign-in failed (admin):", e));
  }, [auth]);

  // Firestore rules only let a uid moderate other people's requests if
  // roles_admin/{uid} exists. Check it so we can say so instead of failing silently.
  useEffect(() => {
    if (!firestore || !user || !role) return;
    let alive = true;
    getDoc(doc(firestore, "roles_admin", user.uid))
      .then((snap) => alive && setRulesAdmin(snap.exists()))
      .catch(() => alive && setRulesAdmin(false));
    return () => {
      alive = false;
    };
  }, [firestore, user, role, roleCheck]);

  const songRequestsQuery = useMemoFirebase(
    () => (firestore ? collection(firestore, "song_requests") : null),
    [firestore]
  );
  const auditLogsQuery = useMemoFirebase(
    () => (firestore && role === "owner" && user && rulesAdmin ? collection(firestore, "audit_logs") : null),
    [firestore, role, user, rulesAdmin]
  );

  const { data: songs, isLoading, error: songsError } = useCollection<Song>(songRequestsQuery);
  const { data: logs, isLoading: logsLoading, error: logsError } = useCollection<AuditLog>(auditLogsQuery);

  useOwnerSongRequestToast({ role, songs, toast });
  const slow = useSlow(isLoading);

  const canModerate = role === "owner" || role === "admin";
  const isOwner = role === "owner";

  const sorted = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("tr");
    return [...(songs ?? [])]
      .filter(
        (s) =>
          !needle ||
          s.songTitle?.toLocaleLowerCase("tr").includes(needle) ||
          s.studentName?.toLocaleLowerCase("tr").includes(needle)
      )
      .sort((a, b) => createdAtMs(b) - createdAtMs(a));
  }, [songs, query]);

  const sortedLogs = useMemo(
    () =>
      [...(logs ?? [])].sort(
        (a, b) => (b.timestamp?.toDate?.().getTime() ?? 0) - (a.timestamp?.toDate?.().getTime() ?? 0)
      ),
    [logs]
  );

  const pending = sorted.filter((s) => s.status === "pending");
  const approvedLove = sorted.filter((s) => s.status === "approved" && categoryOf(s) === "sevgililer");
  const approved90s = sorted.filter((s) => s.status === "approved" && categoryOf(s) === "90lar");
  const approvedGenz = sorted.filter((s) => s.status === "approved" && categoryOf(s) === "genz");
  const rejected = sorted.filter((s) => s.status === "rejected");

  async function addAudit(action: string, songTitle: string) {
    if (!firestore || !role) return;
    try {
      await addDoc(collection(firestore, "audit_logs"), {
        action,
        songTitle,
        performedBy: role,
        timestamp: serverTimestamp(),
      });
    } catch (e) {
      console.error("Audit log failed:", e);
    }
  }

  function notReady() {
    toast({
      variant: "destructive",
      title: "Bağlantı hazır değil",
      description: "Oturum açılıyor. Birkaç saniye sonra tekrar dene.",
    });
  }

  async function bulkAdd(category: Category, useDefault = false) {
    if (busy) return;
    if (!firestore || !auth?.currentUser) return notReady();
    const uid = auth.currentUser.uid;

    const defaults = DEFAULT_LISTS[category];
    const text = useDefault && defaults ? buildBulkText(defaults) : bulkText[category];

    const lines = normalizeLine(text).split("\n").map(normalizeLine).filter(Boolean);
    if (!lines.length) {
      toast({ title: "Liste boş", description: "Eklenecek satır bulunamadı." });
      return;
    }

    const rows: { title: string; normal: string; karaoke: string }[] = [];
    let bad = 0;
    for (const line of lines) {
      const parts = line.split(";").map((p) => p.trim());
      const [title, normal = "", karaoke = ""] = parts;
      if (
        parts.length !== 3 ||
        songProblem({ studentName: "", songTitle: title ?? "", karaokeLink: karaoke, songLink: normal || null })
      ) {
        bad++;
        continue;
      }
      rows.push({ title, normal: normal ? normalizeUrl(normal) : "", karaoke: normalizeUrl(karaoke) });
    }

    setBusy(true);
    let ok = 0;
    try {
      for (const part of chunk(rows, SONGS_PER_BATCH)) {
        const batch = writeBatch(firestore);
        for (const r of part) {
          batch.set(doc(collection(firestore, "song_requests")), {
            studentName: `Sistem (${CATEGORIES[category].short})`,
            songTitle: r.title,
            songLink: r.normal || null,
            karaokeLink: r.karaoke,
            status: "approved",
            category,
            createdAt: serverTimestamp(),
            studentId: uid,
          });
          batch.set(doc(collection(firestore, "audit_logs")), {
            action: `Toplu eklendi [${category}]`,
            songTitle: r.title,
            performedBy: role ?? "admin",
            timestamp: serverTimestamp(),
          });
        }
        await batch.commit();
        ok += part.length;
      }
      toast({
        title: `${ok} şarkı eklendi`,
        description: `${CATEGORIES[category].label} güncellendi.${bad ? ` Atlanan hatalı satır: ${bad}.` : ""}`,
      });
      if (!useDefault) setBulkText((t) => ({ ...t, [category]: "" }));
    } catch (e: any) {
      console.error("Bulk add failed:", e);
      toast({
        variant: "destructive",
        title: "Toplu ekleme yarıda kaldı",
        description: `${ok} şarkı eklendi, sonra hata: ${e?.message ?? e}`,
      });
    } finally {
      setBusy(false);
      setDefaultImport(null);
    }
  }

  async function deleteAll() {
    if (busy) return;
    if (!firestore || !auth?.currentUser) return notReady();
    setBusy(true);
    let removed = 0;
    try {
      const snap = await getDocs(collection(firestore, "song_requests"));
      for (const part of chunk(snap.docs, DELETES_PER_BATCH)) {
        const batch = writeBatch(firestore);
        part.forEach((d) => batch.delete(d.ref));
        await batch.commit();
        removed += part.length;
      }
      await addAudit("Tüm liste silindi", "ALL");
      toast({ title: "Liste temizlendi", description: `${removed} şarkı silindi.` });
    } catch (e: any) {
      console.error("Delete all failed:", e);
      toast({
        variant: "destructive",
        title: "Silme yarıda kaldı",
        description: `${removed} şarkı silindi, sonra hata: ${e?.message ?? e}`,
      });
    } finally {
      setBusy(false);
      setShowDeleteAll(false);
    }
  }

  async function update(song: Song, data: Partial<Song>, auditAction: string) {
    if (!firestore) return false;
    try {
      await updateDoc(doc(firestore, "song_requests", song.id), data);
      addAudit(auditAction, data.songTitle ?? song.songTitle);
      return true;
    } catch (e: any) {
      console.error("Update failed:", e);
      toast({
        variant: "destructive",
        title: "Kaydedilemedi",
        description:
          e?.code === "permission-denied"
            ? "Firestore reddetti. Bu cihaz roles_admin'de kayıtlı değil olabilir."
            : e?.message ?? String(e),
      });
      return false;
    }
  }

  function setStatus(song: Song, status: Song["status"], category?: Category) {
    update(song, category ? { status, category } : { status }, `Durum "${status}" olarak değiştirildi`);
  }

  async function doDelete(song: Song) {
    if (!firestore) return;
    try {
      await deleteDoc(doc(firestore, "song_requests", song.id));
      addAudit("Silindi", song.songTitle);
      toast({ title: "Silindi", description: song.songTitle });
    } catch (e: any) {
      console.error("Delete failed:", e);
      toast({
        variant: "destructive",
        title: "Silinemedi",
        description:
          e?.code === "permission-denied"
            ? "Firestore reddetti. Bu cihaz roles_admin'de kayıtlı değil olabilir."
            : e?.message ?? String(e),
      });
    }
  }

  async function handleLogin(pw: string) {
    if (checking) return;
    setChecking(true);
    setLoginError(null);
    try {
      const res = await fetch("/api/admin-login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password: pw }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && (data?.role === "owner" || data?.role === "admin")) {
        setRole(data.role);
      } else {
        setLoginError(res.status === 401 ? "Parola yanlış." : "Giriş şu an yapılamıyor. Tekrar dene.");
      }
    } catch {
      setLoginError("Sunucuya ulaşılamadı. Bağlantını kontrol et.");
    } finally {
      setChecking(false);
    }
  }

  if (!role) return <AccessPanel onLogin={handleLogin} error={loginError} checking={checking} />;

  const rowProps = { canModerate, onEdit: setEditTarget, onDelete: setDeleteTarget, onStatus: setStatus };

  return (
    <div className="min-h-dvh overflow-x-clip pb-16">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <header className="flex flex-wrap items-end justify-between gap-4 pb-6 pt-6">
          <div>
            <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">
              {isOwner ? "Sahip paneli" : "Yönetici paneli"}
            </h1>
            <p className="mt-1 text-ink/70">İstekleri onayla, listeleri düzenle.</p>
          </div>
          <Link href="/" className="btn btn-paper btn-sm">
            Ana sayfa
          </Link>
        </header>

        {rulesAdmin === false && user && (
          <div role="status" className="sticker-sm mb-6 flex flex-col gap-3 bg-zap p-4 sm:flex-row sm:items-center">
            <ShieldAlert className="size-6 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-bold">Bu cihaz veritabanında yönetici olarak kayıtlı değil.</p>
              <p className="mt-0.5 text-ink/80">
                Başkalarının isteklerini onaylamak, silmek ve denetim kaydını görmek için Firebase Console&apos;da{" "}
                <code className="rounded bg-white/70 px-1">roles_admin</code> koleksiyonuna bu UID ile boş bir doküman ekle:
              </p>
              <code className="mt-1 block truncate rounded bg-white/70 px-2 py-1 font-mono text-xs">{user.uid}</code>
            </div>
            <button type="button" className="btn btn-paper btn-sm shrink-0" onClick={() => setRoleCheck((n) => n + 1)}>
              Tekrar kontrol et
            </button>
            <button
              type="button"
              className="btn btn-paper btn-sm shrink-0"
              onClick={() =>
                navigator.clipboard
                  ?.writeText(user.uid)
                  .then(() => toast({ title: "UID kopyalandı" }))
                  .catch(() => {})
              }
            >
              <Copy className="size-4" aria-hidden="true" /> UID&apos;yi kopyala
            </button>
          </div>
        )}

        {songsError && (
          <p role="alert" className="sticker-sm mb-6 bg-white p-4 font-semibold text-destructive">
            Şarkılar yüklenemedi: {songsError.message}
          </p>
        )}

        {isLoading ? (
          <p className="p-10 text-center text-xl font-bold">
            {slow ? "Veritabanına ulaşılamıyor. Bağlantıyı ve Firebase ayarlarını kontrol et." : "Yükleniyor…"}
          </p>
        ) : (
          <Tabs defaultValue="requests" className="space-y-6">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <TabsList className="flex h-auto flex-wrap justify-start gap-2 bg-transparent p-0">
                <Tab value="requests">Bekleyen ({pending.length})</Tab>
                <Tab value="approved_love">💘 Sevgi ({approvedLove.length})</Tab>
                <Tab value="approved_90s">📼 90&apos;lar ({approved90s.length})</Tab>
                <Tab value="approved_genz">🫶 Gen Z ({approvedGenz.length})</Tab>
                <Tab value="rejected">Reddedilen ({rejected.length})</Tab>
                {isOwner && <Tab value="bulk-add">Toplu ekle</Tab>}
                {isOwner && <Tab value="audit">Denetim</Tab>}
              </TabsList>
              <label className="relative block lg:w-72">
                <span className="sr-only">Şarkı veya kişi ara</span>
                <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-ink/50" aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Şarkı veya kişi ara"
                  className="field py-2.5 pl-10"
                />
              </label>
            </div>

            <TabsContent value="requests">
              <SongList songs={pending} empty="Bekleyen istek yok. Herkes sahnede olmalı." {...rowProps} />
            </TabsContent>
            <TabsContent value="approved_love">
              <SongList songs={approvedLove} empty="Sevgi listesi boş. Toplu ekle sekmesinden hazır listeyi yükleyebilirsin." {...rowProps} />
            </TabsContent>
            <TabsContent value="approved_90s">
              <SongList songs={approved90s} empty="90'lar listesi boş. Toplu ekle sekmesinden hazır listeyi yükleyebilirsin." {...rowProps} />
            </TabsContent>
            <TabsContent value="approved_genz">
              <SongList songs={approvedGenz} empty="Gen Z listesi boş. Gelen istekleri onayla ya da Toplu ekle sekmesinden şarkı ekle." {...rowProps} />
            </TabsContent>
            <TabsContent value="rejected">
              <SongList songs={rejected} empty="Reddedilen istek yok." {...rowProps} />
            </TabsContent>

            {isOwner && (
              <TabsContent value="bulk-add" className="grid gap-6 lg:grid-cols-2">
                {CATEGORY_ORDER.map((c) => {
                  const value = bulkText[c];
                  const id = `bulk-${c}`;
                  return (
                    <section key={c} className="sticker flex flex-col gap-4 p-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <h2 className="text-2xl font-extrabold">
                          {CATEGORIES[c].emoji} {CATEGORIES[c].label}
                        </h2>
                        {DEFAULT_LISTS[c] && (
                          <button type="button" className="btn btn-paper btn-sm" disabled={busy} onClick={() => setDefaultImport(c)}>
                            <UploadCloud className="size-4" aria-hidden="true" /> Hazır listeyi yükle
                          </button>
                        )}
                      </div>
                      <label htmlFor={id} className="text-sm text-ink/75">
                        Her satıra bir şarkı:{" "}
                        <code className="rounded bg-lilac px-1 font-mono">Şarkı adı;Orijinal link;Karaoke link</code>
                      </label>
                      <textarea
                        id={id}
                        value={value}
                        onChange={(e) => setBulkText((t) => ({ ...t, [c]: e.target.value }))}
                        placeholder={`${PLACEHOLDER[c]};https://…;https://…`}
                        className="field min-h-[160px] font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => bulkAdd(c)}
                        disabled={busy || !value.trim()}
                        className={`btn self-end ${CATEGORIES[c].btn}`}
                      >
                        {busy ? "Ekleniyor…" : `${CATEGORIES[c].label}ne ekle`}
                      </button>
                    </section>
                  );
                })}
              </TabsContent>
            )}

            {isOwner && (
              <TabsContent value="audit" className="space-y-8">
                {rulesAdmin === false ? (
                  <p className="sticker-sm bg-white p-4 text-sm">
                    Denetim kaydını görmek için bu cihazın UID&apos;sini roles_admin&apos;e ekle (yukarıdaki uyarı).
                  </p>
                ) : logsError ? (
                  <p className="sticker-sm bg-white p-4 text-sm">
                    Denetim kaydı okunamadı:{" "}
                    {logsError.code === "permission-denied" ? "bu cihaz roles_admin'de kayıtlı değil." : logsError.message}
                  </p>
                ) : logsLoading ? (
                  <p>Yükleniyor…</p>
                ) : sortedLogs.length === 0 ? (
                  <p className="text-ink/70">Henüz kayıt yok.</p>
                ) : (
                  <ul className="grid max-h-[500px] gap-2 overflow-y-auto pr-2">
                    {sortedLogs.map((l) => (
                      <li key={l.id} className="sticker-sm flex flex-col justify-between gap-1 p-3 text-sm sm:flex-row">
                        <span className="min-w-0">
                          <strong>{l.songTitle}</strong> <span className="text-ink/70">{l.action}</span>
                        </span>
                        <span className="shrink-0 text-xs text-ink/60">
                          {l.timestamp?.toDate
                            ? formatDistance(l.timestamp.toDate(), new Date(), { addSuffix: true, locale: tr })
                            : "şimdi"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                <section className="rounded-[1.75rem] border-[2.5px] border-destructive bg-white p-6 shadow-[6px_6px_0_#E11D48]">
                  <h2 className="flex items-center gap-2 text-2xl font-extrabold text-destructive">
                    <ShieldAlert aria-hidden="true" /> Tehlikeli bölge
                  </h2>
                  <div className="mt-3 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                    <p className="max-w-prose text-sm text-ink/75">
                      Bütün şarkıları (bekleyen, onaylı, reddedilen) kalıcı olarak siler. Geri alınamaz.
                    </p>
                    <button type="button" onClick={() => setShowDeleteAll(true)} disabled={busy} className="btn bg-destructive text-white">
                      Tüm listeyi sil
                    </button>
                  </div>
                </section>
              </TabsContent>
            )}
          </Tabs>
        )}
      </div>

      {/* Edit */}
      <Dialog open={!!editTarget} onOpenChange={(o) => !o && setEditTarget(null)}>
        <DialogContent className={`${DIALOG} sm:max-w-[520px]`}>
          <DialogHeader>
            <DialogTitle className="text-2xl font-extrabold">Şarkıyı düzenle</DialogTitle>
            <DialogDescription>Değişiklikler hemen listeye yansır.</DialogDescription>
          </DialogHeader>
          {editTarget && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                const rawSong = String(fd.get("songLink") ?? "").trim();
                const rawKaraoke = String(fd.get("karaokeLink") ?? "").trim();
                const data = {
                  studentName: String(fd.get("studentName") ?? "").trim(),
                  songTitle: String(fd.get("songTitle") ?? "").trim(),
                  songLink: rawSong && isHttpUrl(rawSong) ? normalizeUrl(rawSong) : rawSong || null,
                  karaokeLink: isHttpUrl(rawKaraoke) ? normalizeUrl(rawKaraoke) : rawKaraoke,
                  category: String(fd.get("category")) as Category,
                };
                const problem = songProblem(data);
                if (problem) {
                  toast({ variant: "destructive", title: "Kaydedilemedi", description: problem });
                  return;
                }
                if (await update(editTarget, data, "Düzenlendi")) setEditTarget(null);
              }}
            >
              <div className="flex flex-col gap-4 py-4">
                <EditField id="e-name" label="İsteyen kişi">
                  <input id="e-name" name="studentName" maxLength={LIMITS.name} defaultValue={editTarget.studentName} className="field" />
                </EditField>
                <EditField id="e-title" label="Şarkı">
                  <input id="e-title" name="songTitle" required maxLength={LIMITS.title} defaultValue={editTarget.songTitle} className="field font-bold" />
                </EditField>
                <div className="grid gap-4 sm:grid-cols-2">
                  <EditField id="e-link" label="Orijinal link">
                    <input id="e-link" name="songLink" type="url" maxLength={LIMITS.url} defaultValue={editTarget.songLink || ""} className="field text-sm" />
                  </EditField>
                  <EditField id="e-karaoke" label="Karaoke link">
                    <input id="e-karaoke" name="karaokeLink" type="url" required maxLength={LIMITS.url} defaultValue={editTarget.karaokeLink} className="field text-sm" />
                  </EditField>
                </div>
                <EditField id="e-cat" label="Liste">
                  <Select name="category" defaultValue={categoryOf(editTarget)}>
                    <SelectTrigger id="e-cat" className="h-auto rounded-2xl border-2 border-ink bg-white px-4 py-3 text-base">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="sevgililer">💘 Sevgi listesi</SelectItem>
                      <SelectItem value="90lar">📼 90&apos;lar listesi</SelectItem>
                      <SelectItem value="genz">🫶 Gen Z listesi</SelectItem>
                    </SelectContent>
                  </Select>
                </EditField>
              </div>
              <DialogFooter className="gap-2">
                <button type="button" className="btn btn-paper" onClick={() => setEditTarget(null)}>
                  Vazgeç
                </button>
                <button type="submit" className="btn btn-sky">
                  Kaydet
                </button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete one */}
      <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent className={DIALOG}>
          <DialogHeader>
            <DialogTitle className="text-2xl font-extrabold">Şarkıyı sil?</DialogTitle>
            <DialogDescription>“{deleteTarget?.songTitle}” listeden kalıcı olarak silinecek.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-2 gap-2">
            <button type="button" className="btn btn-paper" onClick={() => setDeleteTarget(null)}>
              Vazgeç
            </button>
            <button
              type="button"
              className="btn bg-destructive text-white"
              onClick={() => {
                if (deleteTarget) doDelete(deleteTarget);
                setDeleteTarget(null);
              }}
            >
              Sil
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Import default list */}
      <Dialog open={!!defaultImport} onOpenChange={(o) => !o && !busy && setDefaultImport(null)}>
        <DialogContent className={DIALOG}>
          <DialogHeader>
            <DialogTitle className="text-2xl font-extrabold">
              {defaultImport && `${CATEGORIES[defaultImport].emoji} Hazır listeyi yükle`}
            </DialogTitle>
            <DialogDescription>
              {defaultImport ? DEFAULT_LISTS[defaultImport]?.length ?? 0 : 0} şarkı{" "}
              {defaultImport && CATEGORIES[defaultImport].label.toLowerCase()}ne eklenecek. Mevcut şarkılar silinmez; daha
              önce yüklediysen aynı şarkılar ikinci kez eklenir.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-2 gap-2">
            <button type="button" className="btn btn-paper" disabled={busy} onClick={() => setDefaultImport(null)}>
              Vazgeç
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => defaultImport && bulkAdd(defaultImport, true)}
              className={`btn ${defaultImport ? CATEGORIES[defaultImport].btn : ""}`}
            >
              {busy ? "Yükleniyor…" : "Yükle"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete all */}
      <Dialog open={showDeleteAll} onOpenChange={(o) => !busy && setShowDeleteAll(o)}>
        <DialogContent className={DIALOG}>
          <DialogHeader>
            <DialogTitle className="text-3xl font-extrabold text-destructive">Her şeyi sil?</DialogTitle>
            <DialogDescription className="text-base">
              Veritabanındaki {songs?.length ?? 0} şarkının hepsi kalıcı olarak silinecek. Geri alınamaz.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-2 gap-2">
            <button type="button" className="btn btn-paper" disabled={busy} onClick={() => setShowDeleteAll(false)}>
              Vazgeç
            </button>
            <button type="button" className="btn bg-destructive text-white" disabled={busy} onClick={deleteAll}>
              {busy ? "Siliniyor…" : "Evet, hepsini sil"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ClickSparks />
    </div>
  );
}

function Tab({ value, children }: { value: string; children: React.ReactNode }) {
  return (
    <TabsTrigger
      value={value}
      className={`rounded-full border-2 border-ink bg-white px-4 py-2 font-bold text-ink data-[state=active]:shadow-[3px_3px_0_#1C0F3A] ${TAB_ACTIVE[value] ?? ""}`}
    >
      {children}
    </TabsTrigger>
  );
}

function EditField({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      {children}
    </div>
  );
}

type RowActions = {
  canModerate: boolean;
  onEdit: (s: Song) => void;
  onDelete: (s: Song) => void;
  onStatus: (s: Song, status: Song["status"], category?: Category) => void;
};

function SongList({ songs, empty, ...actions }: { songs: Song[]; empty: string } & RowActions) {
  if (songs.length === 0) {
    return <p className="rounded-[1.75rem] border-2 border-dashed border-ink/40 p-10 text-center text-ink/70">{empty}</p>;
  }
  return (
    <ul className="grid gap-3">
      {songs.map((s) => (
        <SongRow key={s.id} song={s} {...actions} />
      ))}
    </ul>
  );
}

function SongRow({ song: s, canModerate, onEdit, onDelete, onStatus }: { song: Song } & RowActions) {
  const cat = categoryOf(s);
  const original = safeHref(s.songLink);
  const karaoke = safeHref(s.karaokeLink);
  const when = createdAtMs(s);

  return (
    <li className={`sticker-sm flex flex-col gap-4 p-4 md:flex-row md:items-center ${s.status === "rejected" ? "opacity-75" : ""}`}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className={`chip ${CATEGORIES[cat].tile}`}>
            {CATEGORIES[cat].emoji} {CATEGORIES[cat].short}
          </span>
          {s.status === "pending" && <span className="chip bg-zap">bekliyor</span>}
          {s.status === "rejected" && <span className="chip bg-ink text-white">reddedildi</span>}
          <span className="text-ink/70">{s.studentName}</span>
          {when > 0 && (
            <span className="text-ink/50">{formatDistance(new Date(when), new Date(), { addSuffix: true, locale: tr })}</span>
          )}
        </div>
        <p className="mt-1.5 break-words text-lg font-bold leading-snug">{s.songTitle}</p>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {original && (
            <a href={original} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-4">
              Orijinal
            </a>
          )}
          {karaoke ? (
            <a href={karaoke} target="_blank" rel="noopener noreferrer" className="font-semibold text-bubble underline underline-offset-4">
              Karaoke
            </a>
          ) : (
            <span className="text-destructive">Karaoke linki geçersiz</span>
          )}
        </div>
      </div>

      {canModerate && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t-2 border-dashed border-ink/20 pt-3 md:border-0 md:pt-0">
          {s.status === "pending" ? (
            <>
              <button type="button" className="btn btn-sm bg-mint" onClick={() => onStatus(s, "approved", cat)}>
                Onayla
              </button>
              <button type="button" className="btn btn-sm btn-paper" onClick={() => onStatus(s, "rejected")}>
                Reddet
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-sm btn-zap" onClick={() => onStatus(s, "pending")}>
              Beklemeye al
            </button>
          )}
          <Button size="icon" variant="ghost" aria-label={`${s.songTitle} düzenle`} onClick={() => onEdit(s)} className="rounded-full hover:bg-lilac">
            <Pencil className="size-4" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label={`${s.songTitle} sil`}
            onClick={() => onDelete(s)}
            className="rounded-full text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      )}
    </li>
  );
}
