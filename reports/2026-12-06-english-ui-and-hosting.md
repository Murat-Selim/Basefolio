# 2026-12-06 — İngilizce arayüz (I18N-01) ve yapılandırma hataları (CFG-01)

## Bildirilen sorun
Cüzdan bağlanırken "İşlem tamamlanamadı. Yapılandırmayı kontrol edip tekrar dene." hatası. Kullanıcı uygulamayı Vercel'e deploy edip oradan açmıştı; yerel testnet sunucusunun loglarında hiç giriş isteği yoktu.

## Kök neden (kod incelemesiyle)
- Production ortamında `APP_MODE` boşsa mod `testnet` olur. Depolama `DATA_DIR` (varsayılan `.data`) altında bir SQLite dosyasıdır.
- Vercel serverless fonksiyonlarında dosya sistemi salt okunurdur ve istekler arasında kalıcı değildir. `mkdir`/SQLite açılışı başarısız olur ve her API isteği genel bir 500 hatası döner. Cüzdan girişindeki `auth/challenge` isteği de bu yüzden düşer.
- `.env.local` git'e girmediği için kontrat adresleri ve `APP_MODE` Vercel'de tanımlı değil.
- Vercel logları görülmedi; bu tespit koddan ve yerel loglardan yapıldı.

## Değişiklikler
- `src/lib/errors.ts` `ConfigError`. Depolama açılamazsa ve kontrat adresleri eksikse API `503` ve ayar adını söyleyen bir İngilizce mesaj döner.
- Arayüz, API hata mesajları, validator/paper mesajları ve seed metinleri İngilizce. `<html lang="en">`.
- `walletErrorMessage`: eklenti yok, kullanıcı reddi, bekleyen istek, yanlış ağ ve yetersiz ETH durumları için anlaşılır mesajlar.
- README'ye barındırma bölümü eklendi.

## Doğrulama
- `npm run typecheck` geçti; `npm test`: 13 uygulama testi (yeni `tests/config.test.ts` dahil) ve 1 kontrat testi geçti.
- Uygulama içi tarayıcıda (yerel testnet sunucusu) Discover, Build ve cüzdan penceresi İngilizce; eklentisiz tarayıcıda "No Ethereum wallet was found in this browser…" mesajı çıktı. Görsel: `reports/2026-12-06-english-wallet-dialog.jpg`.
- Denenmedi: gerçek cüzdan eklentisiyle giriş, Vercel üzerinde yeni sürüm.

## Açık karar (HOST-01)
SQLite dosya depolaması kalıcı disk ister. Seçenekler:
1. E2E-01'i yerel sunucuda (127.0.0.1:3000) cüzdan eklentili tarayıcıyla yapmak. Ek maliyet yok.
2. Kalıcı volume'lu bir sunucu/platformda `next start` ile çalıştırmak.
3. Vercel'de kalmak için depolamayı barındırılan, SQLite uyumlu bir veritabanına taşımak (kod değişikliği ve dış servis gerekir).
