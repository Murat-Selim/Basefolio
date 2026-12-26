# Basefolio çalışma yönergeleri

## Öncelik ve başlangıç
- Yanıtları Türkçe ver. Kullanıcının açık talimatı ve üst kapsam yönergeleri geçerlidir.
- İşe başlamadan `basefolio_mvp_build_spec.md`, `const.md`, `notes.md`, `backlog.md` ve `backlog-log.md` dosyalarını oku. İlgili mevcut kodu değişiklikten önce incele.
- MVP belgesi ürün kapsamının kaynağıdır. Belgedeki build talimatı tek başına deploy, para harcama veya dış servise veri yükleme yetkisi değildir.
- Mevcut kullanıcı değişikliklerini koru; küçük ve görevle sınırlı değişiklikler yap. Dosya düzenlemek için `apply_patch` kullan.

## Uygulama ilkeleri
- Backend SQLite kullanır; PostgreSQL ekleme. Kontrat araç zinciri Hardhat'tir; Foundry kullanma (kullanıcı kararı: 2026-10-31).
- Güncel kapsam `basefolio_mvp_build_spec.md` bölüm 0'dadır (2026-12-26): cüzdan asistanı; marketplace ve paper portföy yok. Uygulama gerçek varlıklarla işlem yapmaz.
- AI yalnızca öneri üretir. Deterministik Policy Validator ve kullanıcının açık işlem onayı zorunludur.
- USDC değerlerini integer base units ile işle; finansal hesaplarda kayan nokta kullanma. %85/%10/%5 dağılımında toplam korunmalı ve yuvarlama politikası test edilmelidir.
- Ödeme ve sürüme bağlı erişim atomic olmalı. Backend ücretli strateji ayrıntıları için erişimi doğrulamalıdır; frontend gizlemesi yeterli değildir.
- Gizli strateji ayrıntılarını plaintext onchain veya public API yanıtında yayımlama.
- Örnek/paper performansı açıkça etiketle. Kanıt olmadan doğrulanmış geçmiş, canlı getiri veya gerçek likidite iddiası gösterme.
- Resmi USDC adresi ve ağ bilgilerini entegrasyon sırasında resmi kaynaklardan doğrula; adres uydurma.

## Arayüz
- Referans: `C:/Users/murat/Downloads/Screenshot_1.png`; tasarım notları `notes.md` içindedir.
- Next.js, TypeScript, Tailwind CSS ve shadcn/ui yönelimi korunur. Kullanıcının istediği shadcn/ui skill'i tasarım aşamasından önce bulunup okunmalıdır; yoksa bu durum belirtilmelidir.
- Klavye erişimi, görünür focus, okunabilir kontrast, responsive düzen ve loading/empty/error durumları sağlanmalıdır.

## Takip ve doğrulama
- Aktif işleri ve kabul koşullarını `backlog.md`, değişim geçmişini `backlog-log.md`, kararları `const.md`, açık soruları `notes.md` içinde tut.
- Gerekli raporları `reports/` altında tarih ve konu içeren adlarla sakla. Gerçekten çalıştırılmayan kontrolleri başarılı yazma.
- Her değişiklikten sonra en kısa ilgili kontrolü çalıştır; çalıştırılamazsa nedenini belirt.
- Kullanıcı istemedikçe dış servislere veri yükleme, mesaj gönderme, ücretli kaynak kullanma veya yıkıcı komut çalıştırma.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
