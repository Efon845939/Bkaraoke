"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { signInAnonymously } from "firebase/auth";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { Search } from "lucide-react";

import { useCollection, useFirebase, useMemoFirebase, useUser } from "@/firebase";
import { useToast } from "@/hooks/use-toast";
import { useSlow } from "@/hooks/use-slow";
import ClickSparks from "@/components/ClickSparks";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  CATEGORIES,
  categoryOf,
  createdAtMs,
  isHttpUrl,
  LIMITS,
  normalizeText,
  normalizeUrl,
  safeHref,
  songProblem,
  type Category,
  type Song,
} from "@/lib/songs";

export default function Page() {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [songTitle, setSongTitle] = useState("");
  const [songUrl, setSongUrl] = useState("");
  const [category, setCategory] = useState<Category>("sevgililer");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<Record<string, boolean>>({});

  const { firestore, auth } = useFirebase();
  const { user, isUserLoading } = useUser();
  const { toast } = useToast();

  const songRequestsQuery = useMemoFirebase(
    () => (firestore ? collection(firestore, "song_requests") : null),
    [firestore]
  );
  const { data: songs, isLoading, error: listError } = useCollection<Song>(songRequestsQuery);

  const approved = useMemo(
    () =>
      (songs ?? [])
        .filter((s) => s.status === "approved")
        .sort((a, b) => a.songTitle.localeCompare(b.songTitle, "tr")),
    [songs]
  );
  const byCategory = useMemo(
    () => ({
      sevgililer: approved.filter((s) => categoryOf(s) === "sevgililer"),
      "90lar": approved.filter((s) => categoryOf(s) === "90lar"),
    }),
    [approved]
  );
  const pendingCount = useMemo(() => (songs ?? []).filter((s) => s.status === "pending").length, [songs]);
  const slow = useSlow(isLoading);
  const ticker = useMemo(
    () => [...approved].sort((a, b) => createdAtMs(b) - createdAtMs(a)).slice(0, 14),
    [approved]
  );

  useEffect(() => {
    if (isUserLoading || !auth || user) return;
    signInAnonymously(auth).catch((e) => {
      console.error("Anonymous sign-in failed:", e);
      setError("Bağlantı kurulamadı. Sayfayı yenileyip tekrar dene.");
    });
  }, [isUserLoading, user, auth]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (!firestore || !user) {
      setError("Bağlantı henüz hazır değil. Birkaç saniye sonra tekrar dene.");
      return;
    }

    const fn = normalizeText(firstName);
    const ln = normalizeText(lastName);
    const st = normalizeText(songTitle);
    const su = songUrl.trim();

    const bad = { firstName: !fn, songTitle: !st, songUrl: !su || !isHttpUrl(su) };
    setInvalid(bad);
    if (bad.firstName || bad.songTitle) {
      setError("Adını ve şarkıyı yazman lazım.");
      return;
    }
    if (bad.songUrl) {
      setError("Link https:// ile başlamalı (YouTube linkini kopyalayıp yapıştırman yeterli).");
      return;
    }
    const studentName = normalizeText(`${fn} ${ln}`);
    const karaokeLink = normalizeUrl(su);
    const problem = songProblem({ studentName, songTitle: st, karaokeLink });
    if (problem) {
      setError(problem);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await addDoc(collection(firestore, "song_requests"), {
        studentName,
        songTitle: st,
        songLink: null,
        karaokeLink,
        category,
        status: "pending" as const,
        createdAt: serverTimestamp(),
        studentId: user.uid,
      });
      setSongTitle("");
      setSongUrl("");
      toast({
        title: "İstek gönderildi 🎤",
        description: `“${st}” onay bekliyor. Onaylanınca ${CATEGORIES[category].label.toLowerCase()}nde görünecek.`,
      });
    } catch (err: any) {
      console.error("[SUBMIT-ERROR]", err);
      setError(
        err?.code === "permission-denied"
          ? "Veritabanı isteği kabul etmedi. Alanları kontrol edip tekrar dene."
          : `Gönderilemedi: ${err?.message || "bilinmeyen hata"}`
      );
    } finally {
      setSubmitting(false);
    }
  }

  const ready = !!user && !isUserLoading;
  const connecting = !ready && !error;

  return (
    <div className="min-h-dvh overflow-x-clip">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 pt-5 sm:px-6">
        <Link href="/" className="flex items-center gap-2" aria-label="BKaraoke ana sayfa">
          <span className="grid size-10 place-items-center rounded-full border-[2.5px] border-ink bg-bubble font-display text-lg font-extrabold text-white shadow-[3px_3px_0_#1C0F3A]">
            B
          </span>
          <span className="font-display text-xl font-extrabold tracking-tight">karaoke</span>
        </Link>
        <Link href="/admin" className="btn btn-paper btn-sm">
          Yönetici
        </Link>
      </header>

      <main className="mx-auto grid w-full max-w-6xl gap-10 px-4 pb-16 pt-8 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:items-start lg:gap-14 lg:pt-14">
        <section aria-labelledby="hero-title">
          <div className="relative">
            <h1
              id="hero-title"
              className="font-display text-[clamp(4.25rem,17vw,9rem)] font-extrabold leading-[0.82] tracking-[-0.045em]"
            >
              Sahne
              <br />
              senin.
            </h1>
            <span
              aria-hidden="true"
              className="absolute -top-3 right-0 rotate-[8deg] rounded-2xl border-[2.5px] border-ink bg-zap px-3 py-1.5 font-display text-base font-bold shadow-[4px_4px_0_#1C0F3A] sm:right-6 sm:text-lg lg:right-0"
            >
              🎤 bu gece
            </span>
          </div>
          <p className="mt-6 max-w-[34ch] text-lg leading-snug text-ink/80">
            Şarkını yaz, sıraya gir. Onaylanınca listede görünür, sıran gelince mikrofon sende.
          </p>
          {!isLoading && !listError && (
            <p className="mt-4">
              <span className="chip bg-white px-3 py-1 text-sm" aria-live="polite">
                {pendingCount > 0 ? `🔥 Sırada ${pendingCount} istek` : "✨ Sıra boş, ilk sen ol"}
              </span>
            </p>
          )}

          <div className="mt-8 grid grid-cols-2 gap-3 sm:gap-4">
            {(Object.keys(CATEGORIES) as Category[]).map((c) => (
              <SongListSheet
                key={c}
                category={c}
                songs={byCategory[c]}
                loading={isLoading}
                failed={!!listError}
                slow={slow}
              />
            ))}
          </div>
        </section>

        <section aria-labelledby="form-title" className="sticker p-5 sm:p-7 lg:mt-4">
          <h2 id="form-title" className="text-3xl font-extrabold tracking-tight">
            İstek bırak
          </h2>
          <p className="mt-1 text-ink/70">Bir dakikanı alır. Yöneticiler onaylayınca listeye düşer.</p>

          <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="firstName" label="Adın" invalid={invalid.firstName}>
                <input
                  id="firstName"
                  className="field"
                  maxLength={60}
                  autoComplete="given-name"
                  placeholder="Gökçe"
                  value={firstName}
                  aria-invalid={invalid.firstName || undefined}
                  onChange={(e) => setFirstName(e.target.value)}
                />
              </Field>
              <Field id="lastName" label="Soyadın" hint="isteğe bağlı">
                <input
                  id="lastName"
                  className="field"
                  maxLength={60}
                  autoComplete="family-name"
                  placeholder="Eyüboğlu"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                />
              </Field>
            </div>

            <Field id="songTitle" label="Şarkı" invalid={invalid.songTitle}>
              <input
                id="songTitle"
                className="field"
                maxLength={LIMITS.title}
                placeholder="Sanatçı - Şarkı adı"
                value={songTitle}
                aria-invalid={invalid.songTitle || undefined}
                onChange={(e) => setSongTitle(e.target.value)}
              />
            </Field>

            <Field id="songUrl" label="Karaoke linki" hint="YouTube olur" invalid={invalid.songUrl}>
              <input
                id="songUrl"
                type="url"
                inputMode="url"
                className="field"
                maxLength={LIMITS.url}
                placeholder="https://youtube.com/watch?v=…"
                value={songUrl}
                aria-invalid={invalid.songUrl || undefined}
                onChange={(e) => setSongUrl(e.target.value)}
              />
            </Field>

            <fieldset>
              <legend className="mb-2 font-bold">Hangi listeye?</legend>
              <div className="grid grid-cols-2 gap-3">
                {(Object.keys(CATEGORIES) as Category[]).map((c) => (
                  <label
                    key={c}
                    className={`flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-ink px-3 py-3 font-bold transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-sky ${
                      category === c
                        ? c === "sevgililer"
                          ? "bg-bubble text-white shadow-[3px_3px_0_#1C0F3A]"
                          : "bg-sky text-white shadow-[3px_3px_0_#1C0F3A]"
                        : "bg-white hover:bg-lilac"
                    }`}
                  >
                    <input
                      type="radio"
                      name="category"
                      value={c}
                      checked={category === c}
                      onChange={() => setCategory(c)}
                      className="sr-only"
                    />
                    <span aria-hidden="true">{CATEGORIES[c].emoji}</span>
                    {c === "sevgililer" ? "Aşk" : "90'lar"}
                  </label>
                ))}
              </div>
            </fieldset>

            {error && (
              <p role="alert" className="rounded-2xl border-2 border-destructive bg-destructive/10 px-4 py-3 text-sm font-semibold text-destructive">
                {error}
              </p>
            )}

            <button type="submit" disabled={submitting || !ready} className="btn btn-bubble mt-1 w-full py-4 text-lg">
              {submitting ? "Gönderiliyor…" : connecting ? "Bağlanıyor…" : "İsteği gönder"}
            </button>
          </form>
        </section>
      </main>

      {ticker.length > 0 && (
        <aside aria-label="Listeye son eklenenler" className="marquee border-y-[2.5px] border-ink bg-zap py-3">
          <div className="overflow-hidden">
            <div className="marquee-track flex w-max gap-8 whitespace-nowrap font-display text-lg font-bold">
              {[...ticker, ...ticker].map((s, i) => (
                <span key={`${s.id}-${i}`} aria-hidden={i >= ticker.length || undefined} className="flex items-center gap-8">
                  <span>{CATEGORIES[categoryOf(s)].emoji} {s.songTitle}</span>
                  <span aria-hidden="true">✦</span>
                </span>
              ))}
            </div>
          </div>
        </aside>
      )}

      <ClickSparks />
    </div>
  );
}

function Field({
  id,
  label,
  hint,
  invalid,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  invalid?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={`font-bold ${invalid ? "text-destructive" : ""}`}>
        {label}
        {hint && <span className="ml-1.5 font-normal text-ink/55">({hint})</span>}
      </label>
      {children}
    </div>
  );
}

function SongListSheet({
  category,
  songs,
  loading,
  failed,
  slow,
}: {
  category: Category;
  songs: Song[];
  loading: boolean;
  failed: boolean;
  slow: boolean;
}) {
  const [q, setQ] = useState("");
  const meta = CATEGORIES[category];
  const love = category === "sevgililer";
  const filtered = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase("tr");
    return needle ? songs.filter((s) => s.songTitle.toLocaleLowerCase("tr").includes(needle)) : songs;
  }, [q, songs]);

  return (
    <Sheet onOpenChange={(o) => !o && setQ("")}>
      <SheetTrigger asChild>
        <button
          type="button"
          className={`sticker group flex flex-col items-start gap-2 p-4 text-left transition-transform hover:-translate-y-0.5 sm:gap-3 sm:p-5 ${
            love ? "bg-bubble text-white" : "bg-sky text-white"
          }`}
        >
          <span className="text-3xl sm:text-4xl" aria-hidden="true">{meta.emoji}</span>
          <span className="font-display text-xl font-extrabold leading-tight sm:text-2xl">{meta.label}</span>
          <span className="hidden text-sm text-white/85 sm:block">{meta.blurb}</span>
          <span className="chip mt-auto bg-white text-ink">
            {loading ? "yükleniyor" : `${songs.length} şarkı`}
          </span>
        </button>
      </SheetTrigger>

      <SheetContent
        side="bottom"
        // Don't pop the phone keyboard just by opening the list.
        onOpenAutoFocus={(e) => {
          if (window.matchMedia("(pointer: coarse)").matches) e.preventDefault();
        }}
        className="max-h-[88dvh] rounded-t-[2rem] border-t-[2.5px] border-ink bg-white p-0">
        <div className="mx-auto flex h-full w-full max-w-3xl flex-col px-5 pb-6 pt-6">
          <SheetHeader className="text-left">
            <SheetTitle className="font-display text-3xl font-extrabold">
              {meta.emoji} {meta.label}
            </SheetTitle>
            <SheetDescription className="text-ink/70">{meta.blurb}</SheetDescription>
          </SheetHeader>

          <label className="relative mt-4 block">
            <span className="sr-only">Listede ara</span>
            <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-ink/50" aria-hidden="true" />
            <input
              type="search"
              className="field pl-10"
              placeholder="Şarkı ya da sanatçı ara"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>

          <ul className="mt-4 grid gap-2.5 overflow-y-auto pb-2 pr-1" style={{ maxHeight: "56dvh" }}>
            {failed ? (
              <li className="text-destructive">Liste yüklenemedi. Sayfayı yenileyip tekrar dene.</li>
            ) : loading ? (
              <li className="text-ink/60">
                {slow ? "Sunucuya ulaşmak uzun sürüyor. İnternet bağlantını kontrol edip sayfayı yenile." : "Yükleniyor…"}
              </li>
            ) : filtered.length === 0 ? (
              <li className="rounded-2xl border-2 border-dashed border-ink/40 p-6 text-center text-ink/70">
                {q ? `“${q}” bu listede yok. Formdan istek bırakabilirsin.` : "Liste şimdilik boş. İlk isteği sen bırak."}
              </li>
            ) : (
              filtered.map((s) => {
                const original = safeHref(s.songLink);
                const karaoke = safeHref(s.karaokeLink);
                return (
                  <li key={s.id} className="sticker-sm flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <span className="min-w-0 font-bold leading-snug">{s.songTitle}</span>
                    <span className="flex shrink-0 gap-2">
                      {original && (
                        <a href={original} target="_blank" rel="noopener noreferrer" className="btn btn-paper btn-sm">
                          Orijinal
                        </a>
                      )}
                      {karaoke && (
                        <a
                          href={karaoke}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`btn btn-sm ${love ? "btn-bubble" : "btn-sky"}`}
                        >
                          Karaoke
                        </a>
                      )}
                    </span>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      </SheetContent>
    </Sheet>
  );
}
