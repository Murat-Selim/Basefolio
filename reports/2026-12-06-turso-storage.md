# 2026-12-06 — HOST-01: Turso (libSQL) depolaması

## Neden
Netlify ve Vercel serverless ortamlarında dosya sistemi kalıcı değil; yerel SQLite dosyası orada tutulamıyor. Kullanıcı seçenekler arasından SQLite uyumlu, barındırılan Turso veritabanını seçti.

## Değişiklik
- `@libsql/client` 0.18.0 (MIT).
- `src/lib/server/store.ts`:
  - `TURSO_DATABASE_URL` ayarlıysa Turso, değilse mevcut yerel SQLite dosyası (`DATA_DIR`).
  - Uzak tablo: `app_state(mode TEXT PRIMARY KEY, data TEXT, version INTEGER)`. İlk istekte oluşur ve seed edilir.
  - Eşzamanlılık: oku → işlemi çalıştır → `UPDATE … WHERE version = ?`. Başka bir sunucu örneği araya girdiyse işlem yeniden çalışır (en fazla 8 kez). İşlem hata verirse hiçbir şey yazılmaz.
  - Bağlantı/token hatasında 503: "The Turso database is not reachable. Check TURSO_DATABASE_URL and TURSO_AUTH_TOKEN."
  - `node:sqlite` yalnızca yerel yolda yüklenir.
- `.env.example`: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`. README: Netlify + Turso kurulum adımları.

## Doğrulama
- `tests/store-remote.test.ts` yerel bir libSQL dosyasıyla (aynı SQL, ağ yok):
  - iki ayrı istemci (iki sunucu örneği gibi) ile 6 eşzamanlı güncelleme: sonuç 6, kayıp yok;
  - demo ve testnet ayrı satırlar; hata veren işlem yazmıyor;
  - API `TURSO_DATABASE_URL` ile 200 dönüyor; erişilemeyen URL'de 503 ve açık mesaj.
- `npm test`: 15 uygulama + 1 kontrat testi geçti. `npm run typecheck` ve `next build` başarılı.
- Production build (`next start`) `file:` URL ile seed verisini döndürdü; erişilemeyen `libsql://` URL ile 503 döndü (web istemcisi paketlenmiş ve çalışıyor).

## Denenmedi
- Gerçek Turso veritabanı ve Netlify deploy'u. Kullanıcının Turso hesabı, veritabanı ve token'ı oluşturup Netlify ortam değişkenlerine girmesi gerekiyor.
- Turso ücretsiz katmanının limitleri bu iş için incelenmedi.
