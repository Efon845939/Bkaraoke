"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { signInAnonymously } from "firebase/auth";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { Search } from "lucide-react";

import { useCollection, useFirebase, useMemoFirebase, useUser } from "@/firebase";
import { useToast } from "@/hooks/use-toast";
import { useSlow } from "@/hooks/use-slow";
import { useMediaQuery } from "@/hooks/use-media-query";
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
  CATEGORY_ORDER,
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
      genz: approved.filter((s) => categoryOf(s) === "genz"),
    }),
    [approved]
  );
  const slow = useSlow(isLoading);
  // Every approved song, newest first, scrolling right-to-left forever.
  const ticker = useMemo(() => {
    // Round-robin across lists (💘 📼 🫶 💘 📼 …) so every list shows up right away,
    // instead of one list's newest batch filling the first few minutes.
    const queues = CATEGORY_ORDER.map((c) =>
      byCategory[c].slice().sort((a, b) => createdAtMs(b) - createdAtMs(a))
    );
    const out: Song[] = [];
    for (let i = 0; queues.some((q) => i < q.length); i++) {
      for (const q of queues) if (i < q.length) out.push(q[i]);
    }
    return out;
  }, [byCategory]);
  // Repeat short lists so one half of the track is always wider than the screen.
  const tickerLoop = useMemo(
    () => (ticker.length ? Array.from({ length: Math.ceil(12 / ticker.length) }, () => ticker).flat() : []),
    [ticker]
  );
  // ~6s per item keeps the speed the same however long the list is.
  const tickerSeconds = Math.max(30, tickerLoop.length * 6);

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

  // Short screens: labels collapse into placeholders so the form fits without scrolling.
  const short = useMediaQuery("(max-height: 760px)");
  const ready = !!user && !isUserLoading;
  const connecting = !ready && !error;

  return (
    // One screen, no page scroll: header / content / ticker stacked in 100dvh.
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="mx-auto flex w-full max-w-6xl shrink-0 items-center justify-between px-4 py-3 sm:px-6 lg:py-4 [@media(max-height:760px)]:py-2">
        <Link href="/" className="anim-pop flex items-center gap-2" aria-label="BKaraoke ana sayfa">
          <span className="grid size-9 place-items-center rounded-full border-[2.5px] border-ink bg-bubble font-display text-lg font-extrabold text-white shadow-[3px_3px_0_#1C0F3A] lg:size-10">
            B
          </span>
          <span className="font-display text-xl font-extrabold tracking-tight">karaoke</span>
        </Link>
        <Link href="/admin" className="btn btn-paper btn-sm anim-pop" style={{ ["--d" as any]: "80ms" }}>
          Yönetici
        </Link>
      </header>

      <main className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col gap-3 px-4 pb-3 sm:px-6 lg:grid lg:grid-cols-[1.05fr_1fr] lg:items-center lg:gap-12 lg:pb-6">
        <section aria-labelledby="hero-title" className="shrink-0 lg:flex lg:max-h-full lg:flex-col lg:justify-center">
          <h1
            id="hero-title"
            className="font-display text-[clamp(2.5rem,11vw,3.5rem)] font-extrabold leading-[0.85] tracking-[-0.045em] lg:text-[min(15vh,8.5rem)]"
          >
            <span className="anim-rise inline-block" style={{ ["--d" as any]: "120ms" }}>Sahne</span>{" "}
            <br className="hidden lg:block" />
            <span className="anim-rise inline-block" style={{ ["--d" as any]: "220ms" }}>senin.</span>
          </h1>
          <p
            className="anim-rise mt-4 hidden max-w-[34ch] text-lg leading-snug text-ink/80 lg:block"
            style={{ ["--d" as any]: "320ms" }}
          >
            Şarkını yaz, sıraya gir. Onaylanınca listede görünür, sıran gelince mikrofon sende.
          </p>

          <div className="mt-3 grid grid-cols-3 gap-2.5 sm:gap-3 lg:mt-[4vh] lg:gap-4">
            {CATEGORY_ORDER.map((c, i) => (
              <SongListSheet
                key={c}
                index={i}
                category={c}
                songs={byCategory[c]}
                loading={isLoading}
                failed={!!listError}
                slow={slow}
              />
            ))}
          </div>
        </section>

        <section
          aria-labelledby="form-title"
          className="sticker anim-slide-in flex min-h-0 flex-1 flex-col overflow-y-auto p-4 sm:p-6 lg:max-h-full lg:flex-none"
          style={{ ["--d" as any]: "300ms" }}
        >
          <h2 id="form-title" className="text-2xl font-extrabold tracking-tight lg:text-3xl [@media(max-height:760px)]:sr-only">
            İstek bırak
          </h2>
          <p className="mt-0.5 hidden text-ink/70 sm:block [@media(max-height:760px)]:hidden">Yöneticiler onaylayınca listeye düşer.</p>

          <form onSubmit={onSubmit} noValidate className="mt-3 [@media(max-height:760px)]:mt-0 flex flex-col gap-2.5 lg:mt-5 lg:gap-3.5">
            <div className="grid grid-cols-2 gap-2.5 lg:gap-3.5">
              <Field id="firstName" label="Adın" invalid={invalid.firstName}>
                <input
                  id="firstName"
                  className="field py-2.5"
                  maxLength={60}
                  autoComplete="given-name"
                  placeholder={short ? "Adın" : "Gökçe"}
                  value={firstName}
                  aria-invalid={invalid.firstName || undefined}
                  onChange={(e) => setFirstName(e.target.value)}
                />
              </Field>
              <Field id="lastName" label="Soyadın" hint="isteğe bağlı">
                <input
                  id="lastName"
                  className="field py-2.5"
                  maxLength={60}
                  autoComplete="family-name"
                  placeholder={short ? "Soyadın" : "Eyüboğlu"}
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                />
              </Field>
            </div>

            <Field id="songTitle" label="Şarkı" invalid={invalid.songTitle}>
              <input
                id="songTitle"
                className="field py-2.5"
                maxLength={LIMITS.title}
                placeholder={short ? "Şarkı: Sanatçı - Şarkı adı" : "Sanatçı - Şarkı adı"}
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
                className="field py-2.5"
                maxLength={LIMITS.url}
                placeholder={short ? "Karaoke linki (YouTube)" : "https://youtube.com/watch?v=…"}
                value={songUrl}
                aria-invalid={invalid.songUrl || undefined}
                onChange={(e) => setSongUrl(e.target.value)}
              />
            </Field>

            <fieldset>
              <legend className="mb-1.5 text-sm font-bold [@media(max-height:760px)]:sr-only">Hangi listeye?</legend>
              <div className="grid grid-cols-3 gap-2">
                {CATEGORY_ORDER.map((c) => (
                  <label
                    key={c}
                    className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl border-2 border-ink px-2 py-2.5 text-sm font-bold transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-sky ${
                      category === c ? `${CATEGORIES[c].tile} anim-choose shadow-[3px_3px_0_#1C0F3A]` : "bg-white hover:bg-lilac"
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
                    {CATEGORIES[c].short}
                  </label>
                ))}
              </div>
            </fieldset>

            {error && (
              <p role="alert" className="anim-rise rounded-2xl border-2 border-destructive bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive">
                {error}
              </p>
            )}

            <button type="submit" disabled={submitting || !ready} className="btn btn-bubble mt-1 w-full py-3 text-lg">
              {submitting ? "Gönderiliyor…" : connecting ? "Bağlanıyor…" : "İsteği gönder"}
            </button>
          </form>
        </section>
      </main>

      <aside
        aria-label="Listedeki şarkılar"
        className="marquee anim-slide-up shrink-0 border-t-[2.5px] border-ink bg-zap py-2.5 lg:py-3"
        style={{ ["--d" as any]: "500ms" }}
      >
        <div className="overflow-hidden">
          {ticker.length > 0 ? (
            <div
              className="marquee-track flex w-max gap-8 whitespace-nowrap font-display text-base font-bold lg:text-lg"
              style={{ ["--marquee-duration" as any]: `${tickerSeconds}s` }}
            >
              {[...tickerLoop, ...tickerLoop].map((s, i) => (
                <span key={`${s.id}-${i}`} aria-hidden={i >= ticker.length || undefined} className="flex items-center gap-8">
                  <span className="flex items-center gap-2">
                    <span
                      className={`grid size-7 place-items-center rounded-full border-2 border-ink text-sm ${CATEGORIES[categoryOf(s)].tile}`}
                      title={CATEGORIES[categoryOf(s)].label}
                    >
                      <span aria-hidden="true">{CATEGORIES[categoryOf(s)].emoji}</span>
                      <span className="sr-only">{CATEGORIES[categoryOf(s)].label}:</span>
                    </span>
                    {s.songTitle}
                  </span>
                  <span aria-hidden="true">✦</span>
                </span>
              ))}
            </div>
          ) : (
            <p className="px-4 text-center font-display text-base font-bold lg:text-lg">
              {isLoading ? "Şarkılar yükleniyor…" : "Liste boş. İlk şarkıyı sen iste ✦"}
            </p>
          )}
        </div>
      </aside>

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
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={`text-sm font-bold [@media(max-height:760px)]:sr-only ${invalid ? "text-destructive" : ""}`}>
        {label}
        {hint && <span className="ml-1.5 font-normal text-ink/55">({hint})</span>}
      </label>
      {children}
    </div>
  );
}

function SongListSheet({
  index,
  category,
  songs,
  loading,
  failed,
  slow,
}: {
  index: number;
  category: Category;
  songs: Song[];
  loading: boolean;
  failed: boolean;
  slow: boolean;
}) {
  const [q, setQ] = useState("");
  const meta = CATEGORIES[category];
  const genz = category === "genz";
  const filtered = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase("tr");
    return needle ? songs.filter((s) => s.songTitle.toLocaleLowerCase("tr").includes(needle)) : songs;
  }, [q, songs]);

  return (
    <Sheet onOpenChange={(o) => !o && setQ("")}>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-label={`${meta.label} (${loading ? "yükleniyor" : `${songs.length} şarkı`})`}
          className={`sticker anim-pop tile-hover flex flex-col items-start gap-1 p-3 text-left sm:gap-2 sm:p-4 lg:gap-2.5 lg:p-5 ${meta.tile}`}
          style={{ ["--d" as any]: `${380 + index * 90}ms` }}
        >
          <span className="anim-bob text-2xl sm:text-3xl lg:text-4xl" style={{ ["--d" as any]: `${index * 400}ms` }} aria-hidden="true">
            {meta.emoji}
          </span>
          <span className="font-display text-base font-extrabold leading-tight sm:text-lg lg:text-xl">
            <span className="sm:hidden">{meta.short}</span>
            <span className="hidden sm:inline">{meta.label}</span>
          </span>
          <span className="chip mt-auto bg-white px-2 text-[11px] text-ink sm:text-xs">
            {loading ? "…" : songs.length ? `${songs.length} şarkı` : genz ? (
              <>
                <span className="sm:hidden">yakında</span>
                <span className="hidden sm:inline">yakında geliyor</span>
              </>
            ) : (
              "0 şarkı"
            )}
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
                {q
                  ? `“${q}” bu listede yok. Formdan istek bırakabilirsin.`
                  : genz
                    ? "Gen Z listesi yakında geliyor. İstekler açık: formdan şarkını bırak, onaylanınca burada görünür."
                    : "Liste şimdilik boş. İlk isteği sen bırak."}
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
                          className={`btn btn-sm ${meta.btn}`}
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
