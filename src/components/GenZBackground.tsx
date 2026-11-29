// Arka plan: yavaşça yüzen neon "blob"lar + film greni.
// Saf CSS, JS yok; pointer-events-none olduğu için tıklamaları engellemez.
export default function GenZBackground() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="gz-blob absolute -left-[10%] -top-[10%] size-[55vmax] rounded-full bg-fuchsia-600/25 blur-[120px]" />
      <div
        className="gz-blob absolute -bottom-[15%] -right-[10%] size-[50vmax] rounded-full bg-lime-400/15 blur-[120px]"
        style={{ animationDelay: "-6s" }}
      />
      <div
        className="gz-blob absolute left-[30%] top-[35%] size-[35vmax] rounded-full bg-violet-600/20 blur-[120px]"
        style={{ animationDelay: "-12s" }}
      />
      {/* grain: SVG gürültü filtresi, data URI olarak */}
      <div
        className="absolute inset-0 opacity-[0.07] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />
      {/* ince ızgara */}
      <div className="absolute inset-0 [background-image:linear-gradient(rgba(255,255,255,.03)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.03)_1px,transparent_1px)] [background-size:48px_48px]" />
    </div>
  );
}
