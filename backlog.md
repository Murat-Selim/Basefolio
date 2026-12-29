# Basefolio backlog

Durumlar: `[ ]` açık, `[x]` tamamlandı. İlk yerel build ve demo doğrulandı. Tamamlanan uygulama işleri, gerçek testnet E2E kabulü anlamına gelmez.

## Güncel yön — cüzdan asistanı (2026-12-26)
- [x] PIVOT-01: Marketplace, paper portföy, dilim ve Creator Dashboard'u kaldır; Discover, My wallet, My target ekranlarını kur; ajanları hedefe bağla.
- [x] TRACK-01 (2026-12-27): Günlük cüzdan değeri, grafik ve günlük değişim.
- [ ] TRACK-02: Netlify'da `CRON_SECRET` tanımla ve ilk otomatik kaydı kontrol et (kullanıcı).
- [x] TRACK-03 (2026-12-27): Hisse bazında günlük yüzde ve cüzdana dolar etkisi.
- [x] AGENT-04 (2026-12-27): Ajanlar gerçek işlem tutarıyla fiyatlar, düşüş senaryosu gösterir; eksik veya boş okumada ücret alınmaz.
- [x] DISC-02 (2026-12-27): Discover filtreleri ve hisse penceresindeki havuz listesi kalktı; Uniswap swap bağlantısı geldi.
- [x] DATA-01 (2026-12-29): Oturum özeti saklanır; durum değişmediyse veritabanına yazılmaz.
- [ ] DATA-02: Kullanıcı kendi geçmişini, hedefini ve raporlarını silebilsin; yerel geliştirme canlıdan ayrı veritabanı kullansın.
- [ ] TRACK-04: Maliyet bazlı kâr/zarar, bildirim, çoklu cüzdan.
- [ ] PIVOT-02: Mainnet'teki 1 numaralı strateji kontrattan hâlâ satın alınabilir. Sahibi cüzdanıyla `retireVersion(1, 1)` çağırmalı veya admin marketplace'i `pause` etmeli.
- [ ] PIVOT-03: Kullanıcı talebini ölç: tokenized hisse tutan cüzdan sayısı ve 5-10 kullanıcı görüşmesi.
- Geçersiz kalanlar: ACCESS-01, UI-04, AI-01, PRICE-01 (paper kısmı), E2E-01, REP-01, AGENT-03, V2-01. AGENT-02, WALLET-02, UPG-02, DEFI-REG-01 ve MAINNET-01'in hosting adımları açık.

## P0 — Hazırlık
- [x] PREP-01: MVP belgesini incele; ortak yönergeleri ve takip dosyalarını oluştur.
- [x] PREP-02: Kullanıcının görselini tasarım referansı olarak belgele.
- [x] PREP-03: shadcn/ui skill'ini kur ve oku; `.agents/skills/shadcn/SKILL.md` mevcut.
- [x] PREP-04: Araçları, paket yöneticisini ve yerel geliştirme gereksinimlerini kontrol et.
- [x] PREP-05: Ağ/USDC, kimlik doğrulama, AI sağlayıcısı, yuvarlama ve tekrar satın alma kararlarını kaydet.

## P1 — Temel ve domain
- [x] CORE-01: Next.js/TypeScript/Tailwind temelini; `.env.example` ve kurulum README'sini oluştur. Sırlar repoya girmemeli.
- [x] CORE-02: Strategy, immutable version, purchase, user policy ve paper portfolio veri modelini kur. Paid details public yanıtlardan ayrılmalı.
- [x] CORE-03: Deterministik validator uygula. Hatalı toplam, yasak token ve kullanıcı limiti ihlalleri reddedilmeli.

## P2 — Contracts ve erişim
- [x] PAY-01: StrategyRegistry; creator yetkileri, fiyat güncelleme ve sürüm yayımlama.
- [x] PAY-02: StrategyMarketplace; SafeERC20/ReentrancyGuard, %85/%10/%5 atomic split ve sürüm bazlı erişim kaydı.
- [x] PAY-03: Kontrat testleri: çift ödeme, yanlış sürüm, decimals, yuvarlama, split toplamı, reentrancy ve yetki kontrolü.
- [x] PAY-04: Deployment scriptleri ve resmi testnet USDC yapılandırması.
- [ ] ACCESS-01: Cüzdan kimlik doğrulaması ve zincirden doğrulanan satın alma erişimi. Yetkisiz istek ücretli ayrıntılara erişememeli.

## P3 — Arayüz ve creator/copier akışları
- [x] UI-01: Referansa dayalı responsive shadcn/ui tasarım sistemi ve uygulama navigasyonu.
- [x] UI-02: Discover filtreleri ve Strategy Detail; demo/verified ayrımı, fiyat ve sürüm bilgisi.
- [x] UI-03: Build & Publish; AI veya manuel draft, policy doğrulaması, fiyatlandırma ve sürüm yayımlama.
- [ ] UI-04: Cüzdan bağlantısı ve satın alma; approval/payment durumları, hata/ret/tekrar deneme ve erişim güncellemesi.
- [ ] AI-01: Satın alınan sürümü kullanıcı riskine göre uyarla; gerekçe ve validator sonucunu sun.
- [x] PAPER-01: Kullanıcı onayıyla paper execution ve My Portfolio; holdings, performans, drawdown ve rebalance önerisi. (Simüle fiyat beslemesiyle; gerçek fiyat kaynağı PRICE-01.)
- [x] UI-05: My Purchases ve Creator Dashboard; satın alınan sürüm, kopyalamalar, gelir ve yeni satışlar için fiyat güncelleme. (2026-12-19: My Purchases sayfası kullanıcı isteğiyle kaldırıldı; Creator Dashboard duruyor.)

## P4 — Demo ve kabul
- [x] DEMO-01: Açıkça örnek etiketli seed stratejiler ve demo performans verileri.
- [ ] E2E-01: İki ayrı cüzdanla 0.50 testnet USDC ödeme; 0.425/0.05/0.025 dağılımını ve sürüm erişimini doğrula.
- [x] E2E-02: Demo modunda satın alma → kişiselleştirme → validator → kullanıcı onayı → paper portfolio akışını API ve uygulama içi tarayıcıda doğrula.
- [x] QA-01: İlgili testler, typecheck/build, yetkisiz erişim ve temel responsive/klavye kontrolleri; sonuçları reports'a yaz.
- [x] DOC-01: Kurulum, testnet deployment, demo adımları ve bilinen sınırları README'de tamamla; MVP kabul listesini kanıtlarla değerlendir.

## Açık işlerin güncel durumu
- ACCESS-01 / UI-04: Cüzdan imzası, allowance, purchase receipt ve hasAccess kodu hazır. Testnet modu API; yerel Hardhat zincirinde iki cüzdanla imza girişi, ödeme, 85/10/5 split, iki blok onayı, yanlış sürüm reddi ve erişim için entegrasyon testiyle doğrulandı (`tests/recovery.test.ts`). Gerçek Base Sepolia ve tarayıcı cüzdan eklentisiyle akış henüz denenmedi.
- AI-01: Deterministik risk uyarlaması ve gerekçe çalışıyor; canlı LLM adapter'ı bağlı değil.
- PAPER-01: Tamamlandı. Holdings integer birimlerle tutuluyor; simüle fiyatla değer, getiri, max/güncel drawdown, 5 puan sapma sinyali ve açık onaylı paper rebalance çalışıyor.
- [ ] PRICE-01 (kısmen, 2026-12-12: cüzdan görünümü Chainlink NAV feed'lerini kullanıyor; paper portföyler hâlâ simüle): Doğrulanmış tokenized stock fiyat kaynağı (ihraççı/oracle) seçilince simüle beslemeyi değiştir; fiyat tazeliği kontrolü ekle. Aday: Base belgelerinde her hisse için Chainlink NAV feed'i (Base mainnet, 8 decimals, total-return değeri; piyasa kapalıyken son değer) ve `api.coinbase.com/v1/tokenized-stocks`. Seçim kullanıcı kararı gerektirir.
- E2E-01: Kontratlar Base Sepolia'da (DEPLOY-01). 2026-12-06: Kullanıcı Vercel'deki kopyada cüzdan girişinde genel hata aldı (sebep: serverless dosya sistemi, HOST-01). Yerel testnet sunucusu (127.0.0.1:3000) ile denenebilir. Kalan: iki ayrı test cüzdanı (creator ve copier), copier için Circle faucet'ten test USDC ve her ikisi için az miktarda test ETH; tarayıcı cüzdan eklentisiyle yayın ve satın alma akışı.
- [ ] REP-01: Doğrulanabilir performans kaynağı ve gerçek risk-adjusted reputation hesaplamasını ekle; mevcut örnek getirileri gerçek puanlamada kullanma.
- [x] RECOVERY-01: Yarıda kalan creator registry/version yayınlarını zincirden geri yükleme akışı ekle. (Yerel Hardhat zincirinde testnet modu API ve UI ile doğrulandı; Base Sepolia'da denenmedi.)
- [x] SEC-01: Zincirde yayımlanmış ama içeriği olmayan (terk edilmiş) sürümlerin satın alınmasını engelle. `StrategyRegistry.retireVersion` + `isPurchasable`; Marketplace emekliye ayrılmış sürümü reddeder. Kontratlar testnet'e deploy edilmeden önce değişti; yeniden deploy maliyeti yok.
- [x] DEPLOY-01: Testnet deploy hazırlığı: salt-okur ön kontrol (`contracts:preflight`), korumalı deploy + deploy sonrası bağlantı doğrulaması ve `deployments/base-sepolia.json` kaydı, uygulama yapılandırma kontrolü (`contracts:check`). Yerel Hardhat düğümünde prova edildi; 2026-12-05'te Base Sepolia'ya deploy edildi ve `contracts:check` geçti (adresler const.md).
- [x] ASSET-01: Varlık listesini 3 hisseden Coinbase'in Base üzerindeki 10 tokenized stock'una genişlet; Build ekranında hisse ekle/çıkar. (Kullanıcı isteği, 2026-12-06.)
- [x] I18N-01: Arayüz, API hata mesajları ve seed metinleri İngilizce; cüzdan hataları (eklenti yok, reddedildi, yanlış ağ, bekleyen istek, yetersiz ETH) anlaşılır mesajlara çevrildi. (Kullanıcı isteği, 2026-12-06.)
- [x] CFG-01: Yazılamayan depolama ve eksik kontrat adresleri genel 500 yerine açık 503 yapılandırma hatası döner.
- [x] HOST-01: Serverless barındırma için Turso (libSQL) depolaması; `TURSO_DATABASE_URL` yoksa yerel SQLite dosyası. Kullanıcı Turso'yu seçti (2026-12-06). Gerçek Turso + Netlify kurulumu kullanıcının hesap/token adımını bekliyor.
- [ ] MAINNET-01: Base mainnet geçişi. Kod hazırlığı tamam; kontratlar 2026-12-12'de Base mainnet'e deploy edildi ve `contracts:check` geçti (adresler const.md). Kalan: hosting'de `APP_MODE=mainnet` + mainnet adresleri + `REGISTRY_DEPLOY_BLOCK` + yeniden build, iki cüzdanla küçük tutarlı gerçek satın alma ve `e2e:verify`, admin rolünün Safe'e devri, kontrat incelemesi, uyum kararı.
- [x] UPG-01 (2026-12-27): Next.js 16.4.3 → 16.4.6; güvenlik uyarısı kapandı.
- [ ] UPG-02: `npm audit` 45 kayıt daha gösteriyor (zod, viem/wagmi 2 cüzdan bağlayıcıları, hardhat araçları). wagmi 3 geçişi büyük sürüm değişikliği; ayrı ele al.
- Kanıt ve sınırlar: `reports/2026-10-31-initial-build.md`.

## MVP sonrası
- [x] WALLET-01 (1. aşama, 2026-12-12): My Portfolio, Base mainnet'teki cüzdan bakiyelerini, Aerodrome (v2 LP, Slipstream NFT, gauge'da stake), Morpho Blue ve Aave V4 pozisyonlarını salt-okur gösterir; Chainlink NAV fiyatıyla değerler. Satın alınan sürüm için "Plan for my wallet": policy ile uyarlanmış hedefe göre yalnızca cüzdandaki serbest bakiyeyle al/sat planı; havuz/lending maruziyete dahil ama taşınmaz. İşlem yapılmaz.
- [x] AGENT-01 (2026-12-12): Strategy ve Risk ajanları, x402 v2 ile çağrı başına USDC ödemesi (Base mainnet, CDP facilitator, 0.10 USDC platform adresine). Ajanlar önerir; paper portföye uygulama açık onayla. LLM: mevcut `AI_ENDPOINT` adapter'ı (yalnız anlatım; ağırlık validator'dan geçerse).
- [ ] AGENT-02: Canlı ödeme denemesi. CDP API anahtarı kullanıcı tarafından oluşturulup sunucuya eklenmeli; ardından gerçek bir 0.10 USDC ödemesiyle uçtan uca kontrol (Basescan'de settlement işlemi).
- [ ] AGENT-03: Ödemenin 85/10/5 bölünmesi istenirse x402 alıcısı bir dağıtım kontratı olmalı (şimdilik tek alıcı: platform).
- [x] SLEEVE-01 (2026-12-23): Kopyalanan strateji cüzdanın gerçek bir bölümüne (dilim) bağlanır: elde bulunan hisseler önce sayılır, yalnızca fark için plan çıkar; hedef, uyum, sapma ve yeni sürüm uyarısı My Portfolio'da; ajanlar seçilen dilim üzerinde çalışır. İşlem yapılmaz (yürütme WALLET-02).
- [ ] WALLET-02: Planı uygulama içinde cüzdan onaylı takasla yürütme (Aerodrome router veya 0x; slippage, minimum çıktı, fiyat sapması kontrolü). Kullanıcı kararı: önce yalnızca plan (2026-12-12). 2026-12-20: yön dilim modeli + tek onaylı swap; CL3 SwapRouter `multicall` her cüzdanda tek işlemle mümkün, ama likidite hisse başına ~$100–1k ile sınırlı (`reports/2026-12-20-aerodrome-liquidity.md`).
- [ ] DEFI-REG-01: `src/lib/defi-registry.ts` elle güncellenmez; yeni havuz/piyasa için `npm run defi:registry`. Morpho GraphQL `marketPositions` 2027-01-31'de kaldırılıyor (registry `markets` sorgusunu kullanır; yine de API değişikliğini izle).
- [ ] V2-01: Portfolio Arena, RewardVault ve kazanılmış ödül claim deneyimi; ayrı kapsam değerlendirmesi gerekir.
