"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { signInAnonymously } from "firebase/auth";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { Mic2, Search, Send, Sparkles } from "lucide-react";

import { useCollection, useFirebase, useMemoFirebase, useUser } from "@/firebase";
import GenZBackground from "@/components/GenZBackground";
import { useToast } from "@/hooks/use-toast";
import {
  CATEGORIES,
  DEFAULT_CATEGORY,
  getCategory,
  isSafeUrl,
  titleKey,
  type Category,
} from "@/lib/categories";
import type { Song } from "@/lib/types";

function normalizeText(s: string) {
  return (s || "").replace(/\s+/g, " ").trim();
}

const MAX_LEN = 120;

export default function Page() {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [songTitle, setSongTitle] = useState("");
  const [karaokeUrl, setKaraokeUrl] = useState("");
  const [originalUrl, setOriginalUrl] = useState("");
  const [category, setCategory] = useState<Category>(DEFAULT_CATEGORY);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeList, setActiveList] = useState<Category>(DEFAULT_CATEGORY);
  const [query, setQuery] = useState("");

  const { firestore, auth } = useFirebase();
  const { user, isUserLoading } = useUser();
  const { toast } = useToast();

  const songRequestsQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    return collection(firestore, "song_requests");
  }, [firestore]);

  const { data: songs, isLoading, error: loadError } = useCollection<Song>(songRequestsQuery);

  // Onaylı şarkıları kategoriye göre grupla, alfabetik sırala
  const approvedByCategory = useMemo(() => {
    const map = new Map<Category, Song[]>();
    for (const c of CATEGORIES) map.set(c.id, []);
    for (const s of songs ?? []) {
      if (s.status !== "approved") continue;
      map.get(getCategory(s.category).id)!.push(s);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.songTitle.localeCompare(b.songTitle, "tr"));
    }
    return map;
  }, [songs]);

  const visibleSongs = useMemo(() => {
    const list = approvedByCategory.get(activeList) ?? [];
    const q = titleKey(query);
    if (!q) return list;
    return list.filter((s) => titleKey(s.songTitle).includes(q));
  }, [approvedByCategory, activeList, query]);

  // Açılışta seçili liste boşsa (örn. Gen Z henüz doldurulmadıysa) ilk dolu listeye geç
  const [autoPicked, setAutoPicked] = useState(false);
  useEffect(() => {
    if (autoPicked || isLoading || !songs?.length) return;
    setAutoPicked(true);
    if ((approvedByCategory.get(activeList)?.length ?? 0) > 0) return;
    const firstFull = CATEGORIES.find((c) => (approvedByCategory.get(c.id)?.length ?? 0) > 0);
    if (firstFull) setActiveList(firstFull.id);
  }, [autoPicked, isLoading, songs, approvedByCategory, activeList]);

  // Kayan yazı için birkaç şarkı adı
  const marqueeTitles = useMemo(() => {
    const all = (songs ?? []).filter((s) => s.status === "approved").map((s) => s.songTitle);
    return all.length ? all.slice(0, 20) : ["şarkını seç", "mikrofonu kap", "sahne senin", "no skip"];
  }, [songs]);

  useEffect(() => {
    if (isUserLoading || !auth || user) return;
    signInAnonymously(auth).catch((e) => {
      console.error("Anonymous sign-in failed:", e);
      setError("Bağlantı kurulamadı. Sayfayı yenile.");
    });
  }, [isUserLoading, user, auth]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (!firestore || !user) {
      setError("Bağlantı yok. Sayfayı yenile.");
      return;
    }
    setError(null);

    const fn = normalizeText(firstName);
    const ln = normalizeText(lastName);
    const st = normalizeText(songTitle);
    const ku = karaokeUrl.trim();
    const ou = originalUrl.trim();

    if (!fn || !st || !ku) {
      setError("Ad, şarkı ve karaoke linki zorunlu.");
      return;
    }
    if (fn.length + ln.length > MAX_LEN || st.length > MAX_LEN) {
      setError("Biraz kısa tut, çok uzun oldu.");
      return;
    }
    if (!isSafeUrl(ku) || (ou && !isSafeUrl(ou))) {
      setError("Link https:// ile başlayan geçerli bir adres olmalı.");
      return;
    }

    // Aynı şarkı zaten listede mi?
    const key = titleKey(st);
    const dup = (songs ?? []).find((s) => s.status !== "rejected" && titleKey(s.songTitle) === key);
    if (dup) {
      setError(
        dup.status === "approved"
          ? `"${dup.songTitle}" zaten repertuvarda, aşağıdan bulabilirsin.`
          : `"${dup.songTitle}" için zaten bir istek var, onay bekliyor.`
      );
      return;
    }

    setSubmitting(true);
    try {
      await addDoc(collection(firestore, "song_requests"), {
        studentName: normalizeText(`${fn} ${ln}`),
        songTitle: st,
        songLink: ou || null,
        karaokeLink: ku,
        category,
        status: "pending",
        createdAt: serverTimestamp(),
        studentId: user.uid,
      });

      setSongTitle("");
      setKaraokeUrl("");
      setOriginalUrl("");
      toast({
        title: "istek gönderildi 🎤",
        description: "onaylanınca listede görünecek. sahneye hazırlan.",
      });
    } catch (err: any) {
      console.error("[SUBMIT-ERROR]", err);
      setError(`Gönderilemedi: ${err?.message || "bilinmeyen hata"}`);
    } finally {
      setSubmitting(false);
    }
  }

  const active = getCategory(activeList);

  return (
    <div className="relative min-h-screen overflow-x-hidden">
      <GenZBackground />

      {/* ÜST BAR */}
      <header className="mx-auto flex w-[min(1100px,92%)] items-center justify-between pt-6">
        <Link href="/" className="flex items-center gap-2">
          <span className="grid size-10 place-items-center rounded-xl border-2 border-black bg-primary text-primary-foreground shadow-[3px_3px_0_0_#000]">
            <Mic2 className="size-5" />
          </span>
          <span className="font-headline text-xl font-black tracking-tight">
            B<span className="gz-gradient-text">karaoke</span>
          </span>
        </Link>
        <Link
          href="/admin"
          className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-white/70 transition hover:border-primary hover:text-primary"
        >
          yönetici
        </Link>
      </header>

      {/* HERO */}
      <section className="mx-auto w-[min(1100px,92%)] pb-6 pt-12 text-center sm:pt-16">
        <span className="inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary/10 px-4 py-1.5 text-xs font-semibold text-primary">
          <Sparkles className="size-3.5" /> okulun karaoke gecesi
        </span>
        <h1 className="mt-5 font-headline text-5xl font-black leading-[0.95] tracking-tight sm:text-7xl">
          sahne <span className="gz-gradient-text">senin.</span>
          <span className="gz-wiggle ml-2 inline-block">🎤</span>
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-base text-white/60 sm:text-lg">
          şarkını seç, isteğini bırak, sıranı bekle. utanmak yok, detone olmak serbest.
        </p>
      </section>

      {/* KAYAN YAZI */}
      <div className="relative -rotate-1 border-y-2 border-black bg-primary py-2 text-primary-foreground">
        <div className="flex w-max gz-marquee whitespace-nowrap font-headline text-sm font-extrabold uppercase">
          {[...marqueeTitles, ...marqueeTitles].map((t, i) => (
            <span key={i} className="mx-4">
              {t} <span className="mx-3">✦</span>
            </span>
          ))}
        </div>
      </div>

      <main className="mx-auto grid w-[min(1100px,92%)] gap-6 py-10 lg:grid-cols-[1fr_1.1fr]">
        {/* İSTEK FORMU */}
        <section className="glass p-6 sm:p-8">
          <h2 className="font-headline text-2xl font-extrabold">şarkı iste</h2>
          <p className="mt-1 text-sm text-white/50">listede yoksa buradan ekle, yönetici onaylasın.</p>

          <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <input
                className="gz-input"
                placeholder="adın"
                autoComplete="given-name"
                maxLength={60}
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
              />
              <input
                className="gz-input"
                placeholder="soyadın"
                autoComplete="family-name"
                maxLength={60}
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
              />
            </div>

            <input
              className="gz-input"
              placeholder="sanatçı - şarkı adı"
              maxLength={MAX_LEN}
              value={songTitle}
              onChange={(e) => setSongTitle(e.target.value)}
            />
            <input
              className="gz-input"
              type="url"
              inputMode="url"
              placeholder="karaoke linki (https://youtube.com/...)"
              value={karaokeUrl}
              onChange={(e) => setKaraokeUrl(e.target.value)}
            />
            <input
              className="gz-input"
              type="url"
              inputMode="url"
              placeholder="orijinal şarkı linki (opsiyonel)"
              value={originalUrl}
              onChange={(e) => setOriginalUrl(e.target.value)}
            />

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-white/40">hangi listeye?</p>
              <div className="flex flex-wrap gap-2">
                {CATEGORIES.map((c) => (
                  <button
                    type="button"
                    key={c.id}
                    onClick={() => setCategory(c.id)}
                    aria-pressed={category === c.id}
                    className={`gz-chip ${
                      category === c.id
                        ? `${c.ui.chip} border-black shadow-[3px_3px_0_0_#000]`
                        : "border-white/15 text-white/70 hover:border-white/40"
                    }`}
                  >
                    {c.emoji} {c.label}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div role="alert" className="rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                {error}
              </div>
            )}

            <button type="submit" disabled={submitting || isUserLoading || !user} className="gz-btn mt-2 w-full sm:w-auto sm:self-end">
              <Send className="size-4" />
              {submitting ? "gönderiliyor..." : "isteği gönder"}
            </button>
          </form>
        </section>

        {/* REPERTUVAR */}
        <section className="glass flex flex-col p-6 sm:p-8">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="font-headline text-2xl font-extrabold">repertuvar</h2>
              <p className="mt-1 text-sm text-white/50">{active.tagline}</p>
            </div>
            <span className="shrink-0 whitespace-nowrap rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-white/70">
              {approvedByCategory.get(activeList)?.length ?? 0} şarkı
            </span>
          </div>

          <div className="mt-5 flex flex-wrap gap-2" role="tablist">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                role="tab"
                aria-selected={activeList === c.id}
                onClick={() => setActiveList(c.id)}
                className={`gz-chip ${
                  activeList === c.id
                    ? `${c.ui.chip} border-black shadow-[3px_3px_0_0_#000]`
                    : "border-white/15 text-white/70 hover:border-white/40"
                }`}
              >
                {c.emoji} {c.label}
                <span className="opacity-60">{approvedByCategory.get(c.id)?.length ?? 0}</span>
              </button>
            ))}
          </div>

          <label className="relative mt-4 block">
            <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-white/40" />
            <input
              className="gz-input pl-11"
              placeholder="şarkı veya sanatçı ara..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>

          <div className="gz-scroll mt-4 grid max-h-[520px] gap-2 overflow-y-auto pr-1">
            {isLoading ? (
              <p className="animate-pulse py-10 text-center text-white/50">yükleniyor...</p>
            ) : loadError ? (
              <p className="py-10 text-center text-red-300">liste yüklenemedi, sayfayı yenile.</p>
            ) : visibleSongs.length === 0 ? (
              <p className="py-10 text-center text-white/40">
                {query ? "bulunamadı. formdan iste 👈" : "bu liste şimdilik boş, ilk isteği sen at."}
              </p>
            ) : (
              visibleSongs.map((s) => (
                <div key={s.id} className={`rounded-2xl border p-4 transition-colors ${active.ui.card}`}>
                  <p className={`font-semibold ${active.ui.title}`}>{s.songTitle}</p>
                  <div className="mt-2 flex flex-wrap gap-4 text-sm">
                    {isSafeUrl(s.karaokeLink) && (
                      <a
                        href={s.karaokeLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`font-semibold hover:underline ${active.ui.link}`}
                      >
                        🎤 karaoke
                      </a>
                    )}
                    {isSafeUrl(s.songLink) && (
                      <a href={s.songLink!} target="_blank" rel="noopener noreferrer" className="text-white/60 hover:underline">
                        🎵 orijinal
                      </a>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </main>

      <footer className="pb-10 text-center text-xs text-white/30">made with 🎤 & zero shame</footer>
    </div>
  );
}
