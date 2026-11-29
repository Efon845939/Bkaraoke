# BKaraoke

Karaoke gecesi için şarkı istek sırası. Katılımcılar şarkısını ve karaoke linkini bırakır, yöneticiler onaylar, onaylananlar **💘 Sevgi** ve **📼 90'lar** listelerinde görünür.

- `/`: istek formu, iki liste (arama destekli) ve son eklenenler bandı
- `/admin`: parolayla girilen panel. Bekleyen istekleri onaylama/reddetme, düzenleme, silme, toplu ekleme (sadece sahip), denetim kaydı (sadece sahip)

Next.js 15 (App Router) + Tailwind + Firebase (Anonymous Auth + Firestore).

## Kurulum

```bash
npm ci
cp .env.example .env.local   # değerleri doldur
npm run dev                  # http://localhost:9002
```

### Ortam değişkenleri

| Değişken | Gerekli | Açıklama |
| --- | --- | --- |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | evet | Firebase web config |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | evet | |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | evet | |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | evet | |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | hayır | |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | hayır | |
| `OWNER_PASSWORD` | hayır | Sahip paneli şifresi. Boşsa eski şifre geçerli |
| `ADMIN_PASSWORD` | hayır | Yönetici paneli şifresi. Boşsa eski şifre geçerli |
| `RESEND_API_KEY`, `OWNER_EMAIL`, `MAIL_API_SECRET` | hayır | `/api/mail` için. Üçü de yoksa endpoint 503 döner |

Zorunlu değerler eksikse uygulama boş ekran yerine hangi değişkenin eksik olduğunu gösterir.

## Yönetici yetkisi (önemli)

Panel şifresi sunucuda (`/api/admin-login`) kontrol edilir. Yeni şifre için Vercel → Settings → Environment Variables'a `OWNER_PASSWORD` / `ADMIN_PASSWORD` ekleyip yeniden deploy et.

Paneldeki parola sadece arayüzü açar. Firestore kuralları, başkalarının isteklerini onaylamak/silmek, onaylı şarkı eklemek ve denetim kaydını okumak için **`roles_admin/{uid}`** dokümanının var olmasını ister.

1. Yönetici cihazında `/admin`'e gir. Cihaz kayıtlı değilse panel UID'yi gösterir; "UID'yi kopyala"ya bas.
2. Firebase Console → Firestore → `roles_admin` koleksiyonuna, ID'si bu UID olan boş bir doküman ekle.

Anonim oturum tarayıcıya bağlıdır; tarayıcı verisi silinirse UID değişir ve adım tekrarlanmalıdır. Kalıcı çözüm, yöneticiler için e-posta/Google girişine geçmek.

## Firestore kuralları

`firestore.rules` şunları zorunlu kılar:

- Katılımcılar sadece `status: "pending"` istek oluşturabilir, linkler `http(s)://` olmalı, alanlar şemaya uymalı.
- İsteyen kişi, isteği sadece beklemedeyken ve sadece metin/link alanlarını düzenleyebilir.
- Durum değiştirme ve toplu onaylı ekleme sadece `roles_admin`'deki UID'lere açık.

Kuralları yayınlamak için:

```bash
firebase deploy --only firestore:rules
```

## Komutlar

- `npm run dev`: geliştirme sunucusu (port 9002)
- `npm run build`: production build (tip hataları build'i durdurur)
- `npm run typecheck`: `tsc --noEmit`

## Tasarım

"Sticker sheet" teması: lila zemin, mürekkep moru kenarlıklar ve sert gölgeler, sakız pembesi (aşk), elektrik mavisi (90'lar), fosforlu sarı vurgu. Yazı tipi Bricolage Grotesque. Renk token'ları `src/app/globals.css` ve `tailwind.config.ts` içinde.
