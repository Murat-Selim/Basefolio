# Proje notları

## 2026-12-26 — Yön değişikliği
- Kullanıcı kararı: marketplace, paper portföy ve Pro abonelik yok; Keşfet yeniden tasarlandı. Aşağıdaki arayüz notlarında marketplace'e ait olanlar (strateji kartı, Copy CTA, eski menü) geçersizdir; renkler, logo ve genel stil geçerlidir.
- Açık soru: gelir yalnızca rapor başına 0,10 USDC; talep ölçülmedi.

## Güncel durum — 2026-10-31
- Yerel uygulama build'i başladı: Next.js, shadcn/ui, API, validator ve kontrat kaynakları oluşturuldu.
- Kullanıcı kararı: PostgreSQL gerekmiyor; SQLite kullanılacak. Foundry yerine Hardhat 3'e geçildi.
- Harici deployment, gerçek testnet ödeme ve canlı AI çağrısı yapılmadı.
- Kullanıcının `const` isteği `const.md` olarak yorumlandı.

## Arayüz referansı
- Kullanıcı görseli: `C:/Users/murat/Downloads/Screenshot_1.png`.
- Görsel mevcut mesajda incelendi; proje içine kopyalanmadı. Farklı makinede dosyanın yeniden sağlanması gerekebilir.
- Koyu sayfa zemini, biraz daha açık kartlar, ince sınırlar, yuvarlatılmış köşeler ve güçlü mavi CTA'lar.
- Üst menü: Discover, Build & Publish, My Portfolio, Creator Dashboard, My Purchases; sağda cüzdan/ağ durumu.
- Kullanıcı tercihi: yeni katmanlı marka logosu ile sayfalara özel menü ikonları birlikte korunur; aktif sekme mavi yüzeyle belirtilir. Marka sembolü navbar ve favicon'da ortak kullanılır. Dekoratif v1/vN etiketleri gösterilmez; sürüm seçimi ayrıntı penceresinde korunur.
- Discover: başlık, kısa açıklama, risk/sıralama filtreleri, sonuç sayısı ve masaüstünde üç sütunlu strateji kartları.
- Kart: strateji adı, creator, risk rozeti, public preview, net getiri, max drawdown, kopyalama sayısı ve USDC fiyatlı Copy CTA.
- Mobilde kartlar tek sütuna ve menü erişilebilir kompakt navigasyona uyarlanmalı.
- Görsel yerleşim ve stil referansıdır: ekran görüntüsündeki kesin ağırlıklar ücretli erişimden önce gösterilmemeli; örnek getiri ve kopyalama sayıları demo olarak etiketlenmeli.
- “Doğrulanmış geçmiş” rozeti yalnızca doğrulama kanıtı varsa gösterilmeli. Windows filigranı tasarıma dahil edilmemeli.
- shadcn/ui bileşenleri tasarım aşamasında kullanılacak. Skill, `npx skills add shadcn/ui` ile 2026-10-31 tarihinde proje kapsamına kuruldu ve `.agents/skills/shadcn/SKILL.md` okundu. Komut ayrıca `migrate-radix-to-base` skill'ini kurdu; kaynak bilgileri `skills-lock.json` içinde.

## Build öncesi çözülecekler
- Arayüz aşamasında `.agents/skills/shadcn/SKILL.md` ve ilgili bileşen kurallarını uygula; bileşen eklemeden önce proje bağlamını ve CLI üzerinden belgelerini kontrol et.
- Node 24 ve npm kullanılıyor; SQLite Node içinde, Hardhat proje bağımlılığıdır. Ayrı DB servisi gerekmez.
- Circle'ın resmi adres listesinde Base Sepolia USDC doğrulandı; deployment sırasında decimals ve ağ kontrolü var.
- Kesin allocation ve kurallar backend'de korunuyor. Seed performansı örnek olarak etiketli; doğrulanmış performans/reputation yokken risk-adjusted sıralama kapalı.
- Kontrat adresleri, iki test cüzdanı, test ETH/USDC ve gerçek AI adapter'ı henüz yapılandırılmadı.
- Paper portföy değerlemesi simüle fiyatla çalışıyor (2026-12-05). Açık soru: gerçek tokenized stock fiyatları için hangi ihraççı/oracle kaynağı kullanılacak (PRICE-01)?
- Demo simülasyon saati demo veritabanında tüm demo hesaplar için ortaktır; testnet modunda kapalıdır.
- SEC-01 çözüldü (2026-12-05): creator içeriği kaybolan sürümü `retireVersion` ile kalıcı olarak satıştan kaldırabilir. Kalan risk: creator bunu yapmazsa veya kasıtlı olarak içeriksiz sürüm yayımlarsa sürüm kontrattan satın alınabilir; offchain içerik garantisi kontratla tam sağlanamaz.
- Deploy hazırlığı (DEPLOY-01, 2026-12-05) yerel Hardhat'te prova edildi. Gerçek deploy için kullanıcıdan gerekenler: yalnızca test için ayrılmış deployer cüzdanı (Base Sepolia test ETH'li), birbirinden farklı platform ve reward pool adresleri, E2E için iki ayrı test cüzdanı ve Circle faucet'ten test USDC. Deploy komutunu kullanıcı açık onayla çalıştırmalı.
- 2026-12-05: Base Sepolia deploy yapıldı (adresler const.md). Reward pool şu an deployer cüzdanı; %5 paylar deploy ETH'si ile aynı cüzdanda görünür. Gizli değerler yalnızca `.env.local`'de tutulmalı; `.env.example` şablondur ve paylaşılır.
- Varlık listesi (2026-12-06): Coinbase'in Base üzerindeki 10 tokenized stock'u. Coinbase bunları yalnızca uygun ABD dışı ülkelerde sunar; gerçek işlem/fiyat entegrasyonu (PRICE-01) uyum değerlendirmesi ister. Liste base.org/stocks'tan; yeni hisse eklenirse aynı onchain doğrulama yapılmalı.
- Turso (2026-12-06): Kullanıcı serverless depolama için Turso'yu seçti. Token gizlidir; yalnızca Netlify ortam değişkenlerine girilmeli. Netlify kurulum adımları README'de.
- Barındırma (2026-12-06): Kullanıcı projeyi Vercel'e deploy etti; SQLite dosya tabanlı depolama orada çalışmaz (HOST-01). Arayüz dili İngilizce (kullanıcı kararı); dokümanlar ve geliştirici script çıktıları Türkçe.
- Mainnet hazırlığı (MAINNET-01, 2026-12-12): Kullanıcı mainnet'e geçiş için kod hazırlığını istedi. Kontratlar 2026-12-12'de kullanıcının açık onayıyla Base mainnet'e deploy edildi (const.md). Kullanıcı uyarılara rağmen E2E-01'den önce deploy etmeyi seçti; admin, reward pool ile aynı EOA ve deployer testnet anahtarı. Öneriler: admin rolünü Safe'e devretmek (`grantRole` + deployer değil admin cüzdanından `renounceRole`), ilk gerçek satın almayı küçük tutarla iki ayrı cüzdanla yapıp `e2e:verify` ile doğrulamak. Deploy öncesi önerilenler: testnet E2E-01 kabulü, yeni mainnet deployer cüzdanı (gerçek ETH), ayrı platform/reward pool adresleri, admin için Safe multisig, kontrat incelemesi ve hukuki/uyum kararı. Deploy komutunu kullanıcı açık onayla çalıştırır.
- Güvenlik (2026-12-12): `.env.example` daha önce bir Alchemy Base Sepolia RPC anahtarı içeriyordu ve git geçmişinde duruyor. Şablondan kaldırıldı; anahtarın Alchemy panelinden iptal edilip yenilenmesi kullanıcıya bağlı.
- AGENT-01 (2026-12-12): Kullanıcı kararları: yalnız Base mainnet + CDP facilitator; çağrı başı 0.10 USDC platform adresine; model olarak mevcut AI_ENDPOINT adapter'ı; ajan önerir, paper portföye tek tıkla onayla uygulanır. CDP API anahtarı kullanıcı tarafından oluşturulacak; eklenene kadar ajanlar kapalı görünür. Gerçek bir x402 ödemesi bu oturumda yapılmadı.
- WALLET-01 (2026-12-12): Kullanıcı kararları: dengeleme önce yalnızca plan; Aerodrome + Morpho + Aave V4 okunur; havuz/lending maruziyete dahil ama dokunulmaz. Araştırma: stock işlemlerinin çoğu Aerodrome'da (stock/USDC ve bazı stock/WETH havuzları); Morpho'da 32 hisse teminatlı USDC piyasası; Aave V4 Equities hub Mag-7 spoke'unda 8 hisse + USDC (hisseler yalnız teminat). Coinbase listesi 100+ hisseye çıktı; Basefolio hâlâ 10 hisseyi kullanıyor. Morpho piyasaları ABD dışı kişilere yöneliktir; uyum değerlendirmesi açık.
- Açık karar (UPG-01): `next build` Next.js 16.4.3 için güvenlik açığı uyarısı veriyor; yükseltme zamanlaması kullanıcıya bağlı.
