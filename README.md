# BKaraoke

Okulun karaoke gecesi için şarkı istek sitesi. Next.js 15 + Firebase (Firestore + anonim giriş).

- `/` — öğrenciler şarkı ister, onaylı repertuvarı listeye göre arar
- `/admin` — parola ile giriş; istekleri onayla/reddet, düzenle, toplu şarkı ekle

## Repertuvar nerede?

İki yerde:

1. **Firestore** `song_requests` koleksiyonu — sitede görünen asıl liste. `status: "approved"` olanlar repertuvardır.
2. **`src/lib/repertoire.ts`** — hazır listelerin yedeği (`DEFAULT_90S_TEXT`, `VALENTINES_BULK_TEXT`, `GENZ_BULK_TEXT`). Veritabanı silinse bile buradan geri yüklenir.

## Yeni şarkı nasıl eklenir?

**Hızlı yol (kod yok):** `/admin` → owner parolası → **🚀 şarkı ekle** sekmesi → ilgili listenin kutusuna her satıra bir şarkı:

```
Sanatçı - Şarkı;https://orijinal-link;https://karaoke-link
```

Google Sheets / Excel'den 3 sütun kopyalayıp yapıştırmak da olur (TAB ile ayrılır). Listede zaten olan şarkılar atlanır.

**Kalıcı yol:** `src/lib/repertoire.ts` içindeki ilgili array'e satır ekle (TAB `\t` ile ayrılmış), deploy et, admin panelinde **hazır repertuvarı yükle**'ye bas. Sadece yeni şarkılar eklenir, çift kayıt olmaz.

**Yeni liste (kategori) eklemek:** `src/lib/categories.ts` içindeki `CATEGORIES` dizisine bir obje ve `Category` tipine id ekle. Mevcut `"90lar"` ve `"sevgililer"` id'lerini **değiştirme** — eski kayıtlar bu değerlerle saklı.

## Ortam değişkenleri

```
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=

# opsiyonel — /api/mail için
RESEND_API_KEY=
OWNER_EMAIL=
RESEND_FROM=
```

## Bilinen güvenlik sınırları (okumadan geçme)

- **Admin parolası tarayıcıda kontrol ediliyor** (MD5 hash, `src/app/admin/page.tsx`). Bu sadece arayüzü gizler; gerçek koruma `firestore.rules`'tadır. MD5 hash'i kısa bir parolaysa internetteki tablolarla kırılabilir — uzun, rastgele bir parola kullanın.
- **Yönetici izinleri:** `firestore.rules`'a göre başkasının isteğini onaylamak/silmek için kullanıcının UID'si `roles_admin/{uid}` dokümanında olmalı. Admin paneli anonim giriş kullandığı için, onayla/sil "izin verilmedi" hatası verirse Firebase Console'da o tarayıcının anonim UID'si için `roles_admin` dokümanı oluşturun (ya da ileride e-posta/Google girişine geçin).
- Kurallar şu an öğrencinin kendi isteğini `approved` olarak yazmasını engellemiyor (teknik bilgisi olan biri moderasyonu atlayabilir). Düzeltmek için admin girişini gerçek Firebase Auth'a taşımak gerekiyor.

## Geliştirme

```bash
npm ci
npm run dev        # http://localhost:9002
npm run typecheck
```
