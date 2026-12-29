# Backlog değişim günlüğü

Geçmiş kayıtları silmeden yeni tarihli kayıt ekle. Tamamlanma iddialarını gerçek kontrol sonuçlarıyla destekle.

## 2026-10-31 — Proje hazırlığı
- PREP-01 tamamlandı: `basefolio_mvp_build_spec.md` incelendi; AGENTS.md, CLAUDE.md, const.md, notes.md, backlog.md, backlog-log.md ve reports/ oluşturuldu.
- PREP-02 tamamlandı: Kullanıcı ekran görüntüsü arayüz referansı olarak notes.md içine kaydedildi.
- PREP-03 açık: shadcn/ui skill'i mevcut katalogda ve yerel kullanıcı skill klasörlerinde bulunamadı.
- İşler MVP kapsamına göre sıralandı; kaynak MVP belgesi değiştirilmedi.
- Build ve runtime testleri başlatılmadı; bu aşamanın kapsamı proje hazırlığıdır.

## 2026-10-31 — shadcn/ui skill kurulumu
- Kullanıcının istediği `npx skills add shadcn/ui` komutu tamamlandı.
- `.agents/skills/shadcn` ve `.agents/skills/migrate-radix-to-base` kuruldu; `skills-lock.json` oluşturuldu.
- PREP-03 tamamlandı: shadcn SKILL.md okundu, kurulum dosyaları ve lock kaydı kontrol edildi.
- Uygulama veya UI bileşeni kurulmadı; build başlamadı.

## 2026-10-31 — İlk yerel build
- Next.js 16.4.3, TypeScript, Tailwind 4 ve resmi shadcn/ui bileşenleriyle Discover, Build & Publish, My Portfolio, Creator Dashboard ve My Purchases ekranları kuruldu.
- Kullanıcı talimatıyla PostgreSQL kaldırıldı, Node 24 SQLite kullanıldı; Foundry yerine Hardhat 3.21.2'ye geçildi. MVP teknik mimari satırları bu kararla güncellendi.
- StrategyRegistry/StrategyMarketplace, %85/%10/%5 atomic split, fiyat koruması, sürüm erişimi ve testnet deployment script'i hazırlandı.
- Public/paid veri ayrımı, cüzdan challenge/oturumu, opsiyonel AI adapter, deterministik validator, demo kopyalama ve onaylı paper kayıtlar eklendi.
- `npm test`: 5 uygulama testi ve 1 kapsamlı Hardhat kontrat testi geçti. `npm run build` ve TypeScript kontrolü geçti.
- Uygulama içi tarayıcıda demo satın alma → Conservative uyarlama → 1000 USDC paper portföy ve creator 0.425 USDC gelir doğrulandı. 390px mobil ve 1440px masaüstü kontrol edildi.
- Tarayıcı testinde görülen localhost/127.0.0.1 Origin uyuşmazlığı düzeltildi ve regresyon testi eklendi.
- Gerçek testnet deployment/ödeme ve canlı LLM entegrasyonu yapılmadı. Paper performans takibi ve reputation tamamlanmadı; backlog'da açık bırakıldı.
- Rapor: `reports/2026-10-31-initial-build.md`.

## 2026-10-31 — Navbar ikonları ve sadeleştirme
- Navbar'a sayfalara özel Lucide ikonları, mavi aktif sekme yüzeyi, hover ve klavye focus stili eklendi.
- Kartlar, yayın butonu ve bildirimlerdeki dekoratif v1/vN etiketleri kaldırıldı. Sürüm seçimi ayrıntı penceresinde açık adla korunuyor; veri ve satın alma sürümleri değişmedi.
- Doğrulama: `npm run typecheck` başarılı. Uygulama içi tarayıcıda beş menüde birer ikon, aktif sekme geçişi ve Discover'da vN etiketi bulunmadığı doğrulandı. Görsel: `reports/2026-10-31-navbar.png`.

## 2026-10-31 — Marka ikonu düzeltmesi
- Kullanıcı, Basefolio yanındaki b. logosunu kastettiğini belirtti. Yanlış yorumla eklenen menü ikonları ve sekme yüzeyi geri alındı.
- Metin tabanlı b. yerine mavi zeminli katmanlı portföy SVG sembolü eklendi. Navbar ve favicon aynı `/icon.svg` dosyasını kullanır.
- v1/vN etiketlerinin kaldırılması korundu.
- Doğrulama: TypeScript kontrolü geçti; uygulama içi tarayıcıda `/icon.svg` yüklendi ve yeni marka sembolü görüldü. Görsel: `reports/2026-10-31-brand-icon.png`.

## 2026-10-31 — Menü ikonlarını koruma
- Kullanıcı menü ikonlarını da beğendiğini belirtti. Beş sayfaya özel ikonlar ve mavi aktif sekme stili geri eklendi; yeni marka logosu ve v1 etiketlerinin kaldırılması korundu.

## 2026-12-05 — PAPER-01 paper değerleme ve rebalance
- `src/lib/paper.ts`: deterministik, açıkça "simüle" etiketli fiyat beslemesi (2026-01-01 başlangıçlı, tohumlu rastgele yürüyüş), integer holdings alımı (yuvarlama artığı USDC'de kalır), değer serisi, getiri, max/güncel drawdown, hedef/güncel ağırlık sapması ve 5 puan eşikli rebalance önerisi.
- API: `bootstrap` portföylere `valuation` ve `paper` saatini ekler; ham holdings olayları yanıtta gönderilmez. `POST portfolios/:id/rebalance` açık onay (`approved:true`), güncel `expectedDay`, sahiplik ve eşik kontrolü ister. `POST paper/advance` yalnızca demo modunda simülasyon saatini 1–90 gün ileri alır. Eski portföyler açılış holdings'ini `createdAt` gününden türetir.
- UI: My Portfolio kartı simüle değer, getiri, drawdown, değer eğrisi, güncel/hedef ağırlık, işlem listeli rebalance önizlemesi ve "Onaylıyorum, uygula" adımı gösterir. Demo saat ilerletme butonu eklendi.
- Doğrulama: `npm test` 8 uygulama testi (3 yeni paper testi + genişletilmiş API testi) ve 1 Hardhat testi geçti; `npm run typecheck` ve `next build` başarılı. Uygulama içi tarayıcıda izole QA veritabanıyla satın alma → paper portföy → 270 gün simülasyon → %7.43 sapma önerisi → onaylı rebalance (değer korunarak ağırlıklar hedefe döndü) doğrulandı; konsol hatası yok, 375px mobilde yatay taşma yok.
- Yeni açık iş: PRICE-01 (gerçek fiyat kaynağı). Rapor: `reports/2026-12-05-paper-portfolio.md`.

## 2026-12-05 — RECOVERY-01 yarım kalan yayınların kurtarılması
- Sorun: Creator yayını iki zincir işlemi (`createStrategy`, `publishVersion`) ve bir backend kaydından oluşuyor. Arada kesilirse strateji zincirde kalıp Basefolio'da görünmüyordu. Ayrıca backend yeni sürüme `versions.length+1` numarası verdiği için zincirde kaydı eksik bir sürüm sonraki tüm sürüm yayınlarını kalıcı olarak kilitliyordu.
- Backend: `GET creator/recovery` (yalnızca testnet) creator'ın `StrategyCreated` olaylarını tarar; kaydı olmayan zincir stratejilerini ve kayıtlı stratejilerdeki fiyat farkını/eksik sürümleri raporlar. Tarama `REGISTRY_DEPLOY_BLOCK`'tan başlar, yoksa son 50.000 bloğu 10.000'lik parçalarla tarar. `POST strategies/:id/sync` fiyatı zincirden alır (yalnızca creator). Sürüm kaydı artık içerik hash'ini zincirde kaydı olmayan ilk sürümle eşleştirip zincir numarasını kullanır. Testnet yayınında ad/açıklama/kategori/risk, zincirdeki `metadataHash` ile doğrulanır (`src/lib/hash.ts` ortak `metadataHash`).
- UI: Yayın ve sürüm içeriği zincir işleminden önce tarayıcıda (`localStorage`) saklanır, backend onayından sonra silinir. Creator Dashboard'da testnet modunda "Yarım kalan yayınlar" paneli var: eşleşen taslak veya Build formuyla kaydı tamamlama (gerekirse eksik `publishVersion` gönderilir), fiyatı zincirden alma, saklanan taslakla eksik sürümü kaydetme. Eşleşmeyen içerikle buton kapalıdır.
- `chainClient()` testlerde yerel Hardhat istemcisiyle değiştirilebilir. `scripts/deploy.ts` deploy blok numarasını yazar; `.env.example`'a `REGISTRY_DEPLOY_BLOCK` eklendi.
- Doğrulama: `npm test` 9 uygulama testi (yeni `tests/recovery.test.ts`: testnet modu API + süreç içi Hardhat zinciri; yetim strateji, yanlış metadata/kurallar/başka cüzdan reddi, fiyat eşitleme, v2 boşluğu sonrası v3 kaydı, iki cüzdanlı 0.75 USDC ödeme ve 637500/75000/37500 split, iki blok onayı, yanlış sürüm reddi) ve 1 Hardhat kontrat testi geçti. `npm run typecheck` ve `next build` başarılı. Uygulama içi tarayıcıda yerel `hardhat node` + testnet modu ile panel, #1 kaydının tamamlanması ve 0.5→0.9 USDC fiyat eşitlemesi doğrulandı; konsol hatası yok. Cüzdan işlemi gerektiren "sürümü zincirde yayımla" adımı tarayıcıda denenmedi (cüzdan eklentisi yok).
- Yeni açık işler: SEC-01 (terk edilmiş sürüm satın alma riski), UPG-01 (Next.js güvenlik yükseltmesi). Rapor: `reports/2026-12-05-recovery.md`.

## 2026-12-05 — SEC-01 emekliye ayrılmış sürümler
- Kullanıcı SEC-01'e geçilmesini istedi; kontrat değişikliği bu kapsamda yapıldı. Kontratlar henüz Base Sepolia'ya deploy edilmemişti.
- `StrategyRegistry`: `versionRetired` mapping, `retireVersion(id, version)` (yalnızca creator, var olan ve emekli olmayan sürüm, tek yönlü), `isPurchasable(id, version)`, `VersionRetired` event'i, `InvalidVersion` hatası.
- `StrategyMarketplace.purchaseCopy`: sürüm kontrolü `registry.isPurchasable` ile yapılır; emekli veya hiç yayımlanmamış sürüm `InvalidVersion` ile reddedilir. Mevcut `hasAccess` kayıtları etkilenmez.
- Backend: sürüm kaydı emekli zincir sürümlerini atlar; kurtarma raporu kaydı eksik sürümleri `missingVersions` (hâlâ satın alınabilir) ve `retiredVersions` olarak ayırır.
- UI: Kurtarma panelinde her eksik sürüm için onay kutulu "vN sürümünü satıştan kaldır" butonu (cüzdanla `retireVersion`). Metin, Basefolio'nun listelemediği bu sürümlerin kontrattan satın alınabildiğini ve işlemin geri alınamadığını belirtir.
- Doğrulama: Hardhat kontrat testi yeni durumları kapsıyor (başka hesap reddi, olmayan/0/ikinci kez emekliye ayırma reddi, satın alma reddi, mevcut erişimin korunması, sonraki sürümün satılabilir kalması) ve geçti. `tests/recovery.test.ts` testnet modu API'sinde v2'nin emekliye ayrılmadan önce satın alınabilir olduğunu, sonra rapordan düştüğünü, kaydedilemediğini ve satın alınamadığını doğruluyor. `npm test` 9 uygulama + 1 kontrat testi geçti; typecheck ve `next build` başarılı. Uygulama içi tarayıcıda yerel zincir + testnet modunda buton ve uyarı metni görüldü; butona basılması (cüzdan eklentisi gerekir) tarayıcıda denenmedi.
- Rapor: `reports/2026-12-05-sec-01-retired-versions.md`.

## 2026-12-05 — DEPLOY-01 testnet deploy hazırlığı
- Kullanıcı "Testnet deploy hazırlığı"nı seçti. Kapsam yalnızca hazırlık: Base Sepolia'ya bağlanılmadı, işlem gönderilmedi, test ETH harcanmadı.
- `scripts/deploy-lib.ts`: `preflight` (ağ, resmi USDC kodu/decimals/sembol, platform/reward adresleri geçerli-sıfır olmayan-farklı, iki deploy için gas tahmini ×2 ve bakiye), `deployPair`, `checkDeployment` (kontrat kodu, Marketplace'in USDC/registry/platform/reward bağlantıları, paused, admin rolü, `REGISTRY_DEPLOY_BLOCK` doğruluğu). Base Sepolia USDC adresi ortam değişkeninden alınmaz.
- Komutlar: `contracts:preflight` (salt-okur), `contracts:deploy` (CONFIRM_TESTNET_DEPLOY=yes, önce preflight, `deployments/base-sepolia.json` varsa durur, sonra doğrulama ve .env satırları), `contracts:check` (uygulamanın yapılandırılmış adreslerini doğrular). `DEPLOY_NETWORK=local` yerel Hardhat provası; yerelde MockUSDC deploy edilir. npm script'leri `--env-file-if-exists=.env.local` kullanır.
- Doğrulama: yeni `tests/deploy.test.ts` (süreç içi Hardhat: alıcı adresi kuralları, yanlış ağ/decimals/EOA USDC/yetersiz bakiye/aynı alıcı reddi, ön kontrolün işlem göndermemesi, deploy sonrası temiz doğrulama, geç deploy bloğu hatası, erken blok uyarısı, ters alıcı, yer değiştirmiş adresler, yanlış USDC, yanlış admin). `npm test` 11 uygulama + 1 kontrat testi geçti; `npm run typecheck` ve script'lerin ayrı tsc kontrolü başarılı. CLI'ler `npm run contracts:node` üzerinde uçtan uca çalıştırıldı: preflight, deploy (MockUSDC, registry blok 2, marketplace blok 3), check; geç blok ve yanlış platform hataları, onaysız Base Sepolia deploy reddi ve hatalı key reddi görüldü.
- Rapor: `reports/2026-12-05-deploy-prep.md`.

## 2026-12-05 — DEPLOY-01 Base Sepolia deploy
- Kullanıcı test cüzdanını hazırlayıp "deploy başla" dedi. Kullanıcı key ve adresleri iki kez `.env.example` şablonuna yazmıştı; değerler okunmadan git dışındaki `.env.local`'e taşındı, şablondaki satırlar boşaltıldı. Key hiçbir çıktıda gösterilmedi.
- İlk iki ön kontrol deployer bakiyesi 0 olduğu için durdu (ETH önce platform adresine gitmişti); işlem gönderilmedi. Kullanıcı deployer'a 0.0003 ETH aktardıktan sonra ön kontrol geçti (uyarı: reward pool deployer ile aynı adres).
- `CONFIRM_TESTNET_DEPLOY=yes npm run contracts:deploy`: StrategyRegistry `0x9d646d474ba0d1bf03e61453898c160b7f9e3e90` (tx `0x9a1fc614…0706`, blok 67880263), StrategyMarketplace `0xeb6976fb3a3bbb4f3acae20617f6e5610ac0cd39` (tx `0x5e7b77c4…15d7`, blok 67880271). Deploy sonrası doğrulama geçti; kayıt `deployments/base-sepolia.json`.
- `.env.local`: `APP_MODE=testnet`, iki kontrat adresi ve `REGISTRY_DEPLOY_BLOCK=67880263`. `npm run contracts:check` geçti (geçmiş blok sorgusu dahil).
- Denenmedi: uygulamanın testnet modunda bu adreslerle çalıştırılması (aynı klasörde başka bir oturumun dev sunucusu açık olduğu için ikinci sunucu başlatılamadı), cüzdanla yayın/satın alma (E2E-01).

## 2026-12-06 — ASSET-01 Base tokenized stock listesi
- Kullanıcı, stratejilerin yalnızca 4 varlıkla sınırlı kalmamasını, Base üzerindeki farklı hisselerden seçilebilmesini istedi. E2E-01 hazırlığı sırasında araya girdi; E2E-01 kullanıcının cüzdan adımlarını bekliyor.
- Kaynak: base.org/stocks "Listings" tablosu (Coinbase ihraççı, B20 precompile) ve docs.base.org tokenized stocks belgesi. 10 hissenin Base mainnet adresinde `symbol`, `name`, `decimals` salt-okur RPC ile okundu; hepsi eşleşti, 8 decimals.
- `src/lib/assets.ts` (ticker, isim, mainnet adresi), `TOKENS` 11 varlık, `allocationSchema` en fazla 11 kayıt. Paper simülasyonuna 7 yeni token için başlangıç/oynaklık/drift; NVDAc/AAPLc/MSFTc değerleri değişmedi (mevcut paper geçmişi aynı kalır). AI adapter'ına giden `allowedTokens` artık `TOKENS`.
- Build: her hissede "Çıkar", "Hisse ekle" seçimi, kaynak açıklaması; allocation görünümünde şirket adları; 7 yeni renk.
- Doğrulama: `tests/paper.test.ts`'e varlık testi (liste = TOKENS, benzersiz B2… adresleri, her token simüle fiyatlı, 11 varlıklı allocation doğrulanıyor ve değer korunuyor, bilinmeyen token reddi). `npm run typecheck` ve 12 uygulama testi geçti. Uygulama içi tarayıcıda (testnet modu) TSLAc eklendi, AAPLc çıkarıldı, toplam %100; konsol hatası yok. Görsel: `reports/2026-12-06-base-stocks-build.jpg`.
- Sınırlar: Bu hisselerin Base Sepolia karşılığı yok; Basefolio işlem yapmaz. %0 ağırlıklı satırlar yayımlanan sürüme dahil edilir. Demo seed stratejileri hâlâ ilk 3 hisseyi kullanıyor.

## 2026-12-06 — I18N-01 İngilizce arayüz, CFG-01 yapılandırma hataları
- Kullanıcı cüzdan bağlantısında "İşlem tamamlanamadı. Yapılandırmayı kontrol edip tekrar dene." hatası aldı ve arayüzün İngilizce olmasını istedi. Hata Vercel'e deploy edilen kopyadaydı; yerel testnet sunucusuna hiç giriş isteği ulaşmamıştı.
- Sebep (kod incelemesiyle; Vercel logları görülmedi): production'da varsayılan mod testnet, `DATA_DIR` (.data) serverless ortamda yazılamaz ve kalıcı değil; her API isteği genel 500 döndü. `.env.local` git'e girmediği için kontrat adresleri de Vercel'de tanımlı değil.
- CFG-01: `ConfigError`; depolama açılamazsa ve kontrat adresleri eksikse API 503 ve ayarın adını söyleyen mesaj döner (değer göstermez). `tests/config.test.ts`.
- I18N-01: `workspace.tsx`, API, domain/paper/chain/store hata mesajları ve seed metinleri İngilizce; `<html lang="en">`. Cüzdan hataları için `walletErrorMessage` (eklenti yok, kullanıcı reddi, bekleyen istek, ağ, yetersiz ETH). Geliştirici CLI script'leri (deploy/preflight/check) Türkçe kaldı.
- Doğrulama: `npm run typecheck`, `npm test` 13 uygulama + 1 kontrat testi geçti. Uygulama içi tarayıcıda Discover/Build/cüzdan penceresi İngilizce; eklentisiz tarayıcıda "No Ethereum wallet was found…" mesajı görüldü. Görsel: `reports/2026-12-06-english-wallet-dialog.jpg`. Gerçek cüzdan eklentisiyle giriş ve Vercel üzerinde deneme yapılmadı.
- Not: Mevcut yerel `.data/demo.sqlite` eski Türkçe seed metinlerini saklıyor; yeni kurulumlar İngilizce seed alır.

## 2026-12-06 — HOST-01 Turso (libSQL) depolaması
- Kullanıcı Netlify'daki sitede "Server storage is not writable…" uyarısını aldı (CFG-01'in beklenen mesajı). Seçenekler sunuldu; kullanıcı Turso'yu (SQLite uyumlu barındırılan veritabanı) seçti.
- `@libsql/client` 0.18.0 eklendi (MIT). `src/lib/server/store.ts`: `TURSO_DATABASE_URL` varsa uzak depolama (`@libsql/client/web`, yerel `file:` URL'leri için Node istemcisi), yoksa mevcut yerel SQLite. `node:sqlite` artık yalnızca yerel yolda dinamik yüklenir.
- Uzak depolama: `app_state(mode, data, version)`; okuma → işlem → `UPDATE … WHERE version = ?`; çakışmada en fazla 8 deneme. İlk istekte `INSERT OR IGNORE` ile seed. Bağlantı hatası `ConfigError` (503, ayar adlarıyla).
- Doğrulama: `tests/store-remote.test.ts` (yerel libSQL dosyasıyla, ağ yok): iki ayrı istemciyle 6 eşzamanlı güncellemenin hiçbiri kaybolmuyor; modlar ayrı; hata veren işlem yazmıyor; API `TURSO_DATABASE_URL` ile çalışıyor; erişilemeyen URL'de 503. `npm test` 15 uygulama + 1 kontrat testi geçti; typecheck ve `next build` başarılı (build ilk denemede Next.js güvenlik uyarısıyla durdu, ikinci denemede geçti). Production build `next start` ile hem `file:` hem erişilemeyen `libsql://` URL'siyle denendi.
- Denenmedi: gerçek Turso veritabanı ve Netlify deploy'u (kullanıcının hesap/token oluşturması gerekiyor).

## 2026-12-06 — HOST-01 Turso bağlantı teşhisi
- Kullanıcının Netlify sitesinde build geçti ama "The Turso database is not reachable…" mesajı çıktı. Mesaj sebebi ayırt etmiyordu.
- `store.ts`: ortam değerlerinden tırnak/boşluk temizlenir; URL `libsql://`/`https://` ile başlamıyorsa ve token sunucuya ulaşmıyorsa (Netlify'da Functions kapsamı eksikse) bunu söyleyen 503. Bağlantı hatası `tursoProblem` ile sınıflanır: 401 token reddi, 403/salt-okur token, 404 veritabanı yok, host'a ulaşılamıyor. Mesajlar URL veya token içermez.
- Doğrulama: `tests/store-remote.test.ts` eksik token, yanlış şema, tırnaklı/boşluklu değer, 401 dönen yerel sunucu ve sınıflandırma; mesajda token/URL olmadığı kontrol edildi. `npm test` 16 uygulama + 1 kontrat testi geçti, typecheck ve `next build` başarılı. Gerçek Turso/Netlify ile denenmedi.
- Ek (aynı gün): Netlify'da "not reachable (HTTP 400)" görüldü. Turso'nun kendi hata açıklaması artık mesaja ekleniyor; JWT benzeri token'lar, URL'ler ve `*.turso.io` host adları maskelenir. Test: sızıntı içeren örnek mesajda URL/token görünmüyor. 16 uygulama + 1 kontrat testi, build geçti.

## 2026-12-06 — UI-04 cüzdan yeniden bağlanma
- Netlify'da Turso bağlantısı çalıştı (cüzdanla giriş başarılı). Sonraki işlemde "Connect the wallet you signed in with…" hatası alındı; cüzdan bağlı görünse bile.
- Sebep: `reconnectOnMount={false}` ve `write()` içinde render anındaki hook durumu kullanılıyordu. Sayfa yenilenince oturum çerezi kalıyor ama wagmi cüzdanı yeniden bağlamıyordu.
- Düzeltme: `reconnectOnMount` açık; `write()` canlı bağlantıyı `wagmi/actions` (`getAccount`, `connect`, `switchChain`, `getWalletClient`) ile okuyor, gerekirse sessizce bağlanıyor. Cüzdandaki hesap oturumdaki hesaptan farklıysa iki adresi kısaltarak gösteren açık mesaj.
- Doğrulama: typecheck, 16 uygulama + 1 kontrat testi, `next build` geçti; uygulama içi tarayıcıda sayfa konsol hatasız yüklendi. Cüzdan eklentisiyle işlem gönderme denenmedi (uygulama içi tarayıcıda eklenti yok).

## 2026-12-06 — WALLET-01 askıya alındı
- Kullanıcı isteği: portföy cüzdandaki hisse bakiyelerini göstersin, kopyalanan strateji copier'ın kendi hisselerine göre uyarlansın.
- Hisse tokenları yalnızca Base mainnet'te var; kullanıcı mainnet'e geçince devam etmek üzere askıya aldı. Kod değişikliği yapılmadı.

## 2026-12-12 — MAINNET-01 kod hazırlığı
- Kullanıcı mainnet'e geçişi ve "Kod hazırlığına başla"yı seçti. Kapsam yalnızca kod: mainnet'e işlem gönderilmedi, ETH harcanmadı.
- Base mainnet USDC adresi Circle'ın resmi listesinden alındı ve `mainnet.base.org` üzerinden salt-okur okundu: chain 8453, `USDC`, "USD Coin", 6 decimals.
- `src/lib/network.ts`: `AppMode` (`demo`/`testnet`/`mainnet`), ağ tablosu (zincir, resmi USDC, explorer, RPC değişkeni), `appMode()` buraya taşındı (store yeniden dışa aktarır). `chain.ts`: `USDC` sabiti yerine `usdcAddress(mode)`; zincir istemcisi moda göre (demo'da `ConfigError`).
- API: tüm `mode==="testnet"` kontrolleri `isOnchain(mode)`; giriş mesajındaki chain ID moda göre; hata metinleri ağdan bağımsız. Mainnet verisi ayrı (`mainnet.sqlite` / Turso `mainnet` satırı).
- UI: wagmi iki ağı tanır; işlemler, okuma istemcisi, USDC, explorer linki ve metinler bootstrap'taki moda göre. Mainnet'te başlık "Base", rozet "Base mainnet · real USDC", satın alma metni ödemenin gerçek ve geri alınamaz olduğunu söyler.
- Script'ler: `base-mainnet` hedefi (8453, resmi USDC, 5 onay, `realFunds`). Mainnet'te `ADMIN_ADDRESS` zorunlu (EOA/deployer ise uyarı), platform/reward pool deployer olamaz, `CONFIRM_MAINNET_DEPLOY=yes`, 20 sn iptal penceresi, kayıt üzerine yazılmaz. `deployPair` ayrı admin adresini destekler; `check-deployment` `ADMIN_ADDRESS`'i ve ağa göre beklenen `APP_MODE`'u kullanır.
- `.env.example`: Alchemy anahtarlı RPC URL'si public RPC ile değiştirildi, `DEPLOY_NETWORK=Base Sepolia` geçersiz değeri `base-sepolia` yapıldı, `BASE_RPC_URL` ve `ADMIN_ADDRESS` eklendi. Anahtar git geçmişinde kalıyor; iptal kullanıcıya bağlı.
- Doğrulama: yeni `tests/network.test.ts` (ağ tablosu, production varsayılanı testnet, mainnet'te 8453 giriş mesajı, demo giriş reddi, ayrı depolama) ve `tests/deploy.test.ts` mainnet kuralları (yerel zincir kimliğinde `realFunds` hedefiyle: zorunlu admin, EOA uyarısı, deployer alıcı reddi, ayrı admin ile deploy ve rol kontrolü). `npm test` 18 uygulama + 1 kontrat testi geçti; `npm run typecheck`, script'lerin ayrı `tsc --strict` kontrolü ve `next build` başarılı (build ilk denemede Next.js güvenlik uyarısıyla durdu, ikinci denemede geçti; UPG-01).
- Uygulama içi tarayıcıda `APP_MODE=mainnet` (yerel libSQL dosyası, kontrat yok): başlıkta "Base", rozet "Base mainnet · real USDC · paper assets", strateji listesi boş, konsol hatası yok.
- CLI (kullanıcı izniyle, işlem gönderilmedi): `DEPLOY_NETWORK=base-mainnet` deploy, `CONFIRM_MAINNET_DEPLOY` olmadan durdu. Salt-okur mainnet ön kontrolü `.env.local` ile çalıştı: tahmini maliyet ~0.000044 ETH (2x pay), deployer bakiyesi yeterli; beklenen iki hata: reward pool = deployer ve `ADMIN_ADDRESS` eksik.
- Denenmedi: gerçek cüzdanla herhangi bir mainnet işlemi.
- Rapor: `reports/2026-12-12-mainnet-prep.md`.

## 2026-12-12 — MAINNET-01 Base mainnet deploy
- Kullanıcı reward pool adresini değiştirdi ve `.env.local`'e `ADMIN_ADDRESS` ekledi (satır Claude tarafından boş eklendi, değeri kullanıcı yazdı). Salt-okur ön kontrol geçti; uyarılar: admin reward pool ile aynı, admin EOA. Uyarılar ve E2E-01'in yapılmamış olduğu kullanıcıya gösterildi; kullanıcı "Evet, deploy et" dedi.
- `DEPLOY_NETWORK=base-mainnet CONFIRM_MAINNET_DEPLOY=yes npm run contracts:deploy`: StrategyRegistry `0x7799a57f0483183312c61e7d9e8734d9d5de7bd3` (tx `0x5a59f5f6…043d`, blok 69551314), StrategyMarketplace `0xd4fddb260a000c317fea2f8f3d758ba07b8a8aba` (tx `0xa7d6574a…02ee`, blok 69551326). Deploy sonrası doğrulama geçti; kayıt `deployments/base-mainnet.json`.
- Ayrı doğrulama: `contracts:check` mainnet adresleriyle geçti (USDC, registry, platform, reward pool, admin rolü, deploy bloğu). Zincirde admin rolü `0x0422…10e7`'de, deployer'da yok (iki kontrat). Harcanan gas ~0.000009 ETH (bakiye 0.000141 → 0.000132 ETH).
- `.env.local` değiştirilmedi (yerel uygulama testnet'te kalır). Hosting için mainnet değerleri kullanıcıya verildi.
- Denenmedi: uygulamanın mainnet adresleriyle çalıştırılması, gerçek USDC satın alması.

## 2026-12-12 — WALLET-01 cüzdan görünümü ve dengeleme planı
- Kullanıcı isteği: portföy cüzdandaki tokenized stock'ları, likidite havuzlarındaki ve lending'deki pozisyonları göstersin; kopyalanan strateji cüzdana göre dengeleme önersin. Kararlar (soru ile): önce yalnızca plan; Aerodrome + Morpho + Aave V4; havuz/lending dahil ama dokunulmaz.
- Araştırma ve doğrulama (salt-okur): Coinbase `nav-feeds` API'si (10 hissenin hepsinde NAV feed'i), Aerodrome README'leri + factory taraması (3 v2 havuzu, 15 gauge'lu Slipstream havuzu, 3 Slipstream position manager), Morpho API + `idToMarketParams` (32 USDC piyasası), aave-address-book `AaveV4Base.sol` + spoke `getReserve` (9 reserve), Chainlink ETH/USD `description()`.
- Kod: `src/lib/defi-contracts.ts`, üretilen `src/lib/defi-registry.ts` (`scripts/defi-registry.ts`, `npm run defi:registry`), `src/lib/clmath.ts` (TickMath/LiquidityAmounts, bigint), `src/lib/holdings.ts` (değerleme, net maruziyet, `planRebalance`), `src/lib/server/wallet.ts` (4-5 multicall turu), API `GET wallet/holdings` ve `POST strategies/:id/wallet-plan` (cüzdan oturumu + sürüm erişimi + policy doğrulaması), `src/components/wallet-holdings.tsx` (My Portfolio kartı ve ayrıntı penceresinde plan), `scripts/wallet-snapshot.ts`.
- Doğrulama: `tests/wallet.test.ts` (TickMath sınır sabitleri, aralık içi/dışı, NAV değerleme, borç netleme, plan: yalnız cüzdandan satış, kilitli pozisyon, nakit yetersizse orantılı küçültme, bayat fiyat, $1 eşiği, değer korunumu; sahte mainnet okuyucusuyla altı pozisyon türü; API: oturumsuz 401, demo 400, erişimsiz 403, satın alma sonrası 200, hatalı policy 400). `npm test` 22 uygulama + 1 kontrat testi geçti; typecheck, script `tsc --strict` ve `next build` başarılı (build ilk denemede Next.js uyarısıyla durdu, ikinci denemede geçti).
- Gerçek mainnet (salt-okur, herkese açık adresler): Morpho borçlusu (AAPLc/GOOGLc teminat, HF 2.52/1.78), Aave V4 + Slipstream + cüzdan bakiyeli bir adres doğru okundu. Slipstream miktarı Aerodrome SugarHelper `principal()` ile birebir aynı (0 / 303221). İlk sürüm 50'den fazla NFT'li adreste en eski NFT'leri okuyordu; en yeniden başlayıp 200'e çıkarıldı.
- Uygulama içi tarayıcı (mainnet modu, geçici test cüzdanı): imza mesajında Chain ID 8453, My Portfolio'da cüzdan kartı ve boş durum, konsol hatası yok. Dolu görünüm tarayıcıda görülmedi (pozisyonlu cüzdan anahtarı yok); aynı veri komut satırında doğrulandı.
- Sınırlar: işlem yapılmaz (WALLET-02); Morpho faizi son tahakkuktan beri eklenmez (borç hafif düşük görünebilir); Morpho sağlık oranı NAV ile tahmindir (Morpho kendi oracle'ını kullanır); v2 gauge'u olan havuz şu an yok ama destekleniyor; WETH plan dışı.
- Rapor: `reports/2026-12-12-wallet-holdings.md`.

## 2026-12-12 — Portföy sayfası animasyonları
- Kullanıcı isteği: portföy sayfası güzel, dinamik, animasyonlu olsun.
- `src/components/motion.tsx` (yeni): sayan rakam (`AnimatedNumber`), çizilen halka grafik (`Donut`, hover/odakta varlığı öne çıkarır), dolan çubuk (`Bar`: cüzdandaki kısım düz, havuz/lending'deki kısım çizgili, hedef çizgisi). `globals.css`: hisse renkleri CSS değişkeni oldu; giriş (rise/fade), çubuk dolma, çizgi çizme, canlı nokta, hafif aurora arka planı ve parıltı animasyonları. Hepsi `prefers-reduced-motion` ile kapanır.
- Cüzdan kartı: halka grafik + üç özet kutusu + varlık çubukları, protokole göre gruplanmış pozisyon kartları, boş durum `Empty` bileşeni, Refresh `CardAction`'da. Borç yüzünden negatif USDC "net of debt" ile açıklanır; çok küçük bakiyeler `<0.000001` gösterilir. Plan paneli: işlemler sırayla girer, ağırlıklar hedef çizgili çubukla.
- Paper portföyler: üstte özet şeridi (toplam değer, yatırılan, getiri, adet), kartlar sırayla girer, değer ve getiri sayarak gelir, eğri çizilerek açılır, ağırlıklar hedef çizgili çubuk.
- Doğrulama: typecheck, `npm test` (22 uygulama + 1 kontrat), `next build` (ilk denemede UPG-01 uyarısıyla durdu, ikincide geçti). Tarayıcı: demo modda 3 paper portföy; mainnet modda cüzdan kartı herkese açık bir adresin gerçek mainnet anlık görüntüsüyle (yanıt tarayıcıda taklit edildi), masaüstü ve 375 px mobil, yatay taşma yok, konsol hatası yok. Plan paneli tarayıcıda görülmedi (mainnet'te gerçek USDC ile satın alma gerekir).

## 2026-12-12 — AGENT-01 strateji ve risk ajanları, x402 USDC ödemesi
- Kullanıcı isteği: portföyü ajan temelli yönetecek, öneri sunan strateji ve risk ajanları; ödeme x402 ile USDC. Kararlar (soru ile): yalnız Base mainnet (CDP facilitator), 0.10 USDC platform adresine, mevcut AI_ENDPOINT adapter'ı, öneri + paper portföye tek tıkla onay.
- Araştırma: x402 v2 spesifikasyonu (coinbase/x402 → x402-foundation/x402; HTTP transport ve exact EVM şeması), CDP facilitator belgeleri (ücret, ağlar, kimlik doğrulama), npm paketleri (`@x402/core` 2.34.0, `@coinbase/x402` 2.1.0). Base USDC `name()`/`version()` zincirden okundu: "USD Coin" / "2".
- Kod: `src/lib/x402.ts` (şemalar, base64 header, EIP-3009 typed data), `src/lib/agents.ts` (kural motoru: strateji hedefi, risk bulguları/puanı, risk azaltma), `src/lib/server/agents.ts` (ödeme gereksinimi, ödeme kontrolleri, CDP facilitator, AI adapter anlatımı), API `POST agents/:kind/run`, `GET agents/runs`, `POST portfolios/:id/apply-suggestion`, `src/components/agents.tsx` (panel, ödeme onayı, rapor, geçmiş), `workspace.tsx` (cüzdan bağlama ortak fonksiyonu, x402 imzası).
- Düzeltme: gerçek veriyle denerken dengeleme planının borçlu cüzdanda son nakdi hisseye harcadığı görüldü; alımlar artık yalnız USDC hedefinin üstündeki nakitle. Ayrıca hareket ettirilemeyen açık "hedefe yakın" diye özetlenmiyor.
- Doğrulama: `tests/agents.test.ts` (x402 header gidiş-dönüş, imzanın ödeyene geri çözülmesi, ödeme kontrolleri, iki ajanın kuralları, sahte facilitator ile 402 → ödeme → 200, yanlış ödeyen, tekrar kullanım 409, settle hatasında rapor yok, ajan hatasında settle yok, geçmiş, onaylı uygulama ve ikinci uygulamada 409) ve `tests/wallet.test.ts` regresyonu. `npm test` 29 uygulama + 1 kontrat testi geçti; typecheck, testlerin proje ayarlarıyla typecheck'i, script `tsc --strict`, `next build` geçti.
- Tarayıcı (mainnet modu, CDP anahtarı yok): panel, "not available" uyarısı, kapalı düğmeler; herkese açık bir mainnet adresinin gerçek verisiyle üretilen raporlar (risk puanı, bulgular, ağırlıklar, plan, öneri onay adımı) görüldü, konsol hatası yok. Cüzdan imzası ve gerçek ödeme denenmedi (tarayıcıda cüzdan yok, CDP anahtarı yok).

## 2026-12-12 — Base Builder Code tx attribution
- Kullanıcı isteği: builder code `bc_av22jpw6` işlemlere eklensin.
- Kod: `src/lib/chain.ts` içinde `BUILDER_CODE` ve `BUILDER_DATA_SUFFIX`; `workspace.tsx` `write()` artık `writeContract` çağrısına `dataSuffix` veriyor (strateji oluşturma, fiyat güncelleme, sürüm yayınlama/geri çekme, USDC approve, kopya satın alma — tüm uygulama işlemleri bu tek yoldan geçer).
- Doğrulama: verilen suffix `ox/erc8021` `Attribution.toDataSuffix` çıktısıyla birebir aynı. `tests/builder-code.test.ts` (encoding eşleşmesi, `purchaseCopy` calldata'sından kodun geri çözülmesi) geçti; typecheck geçti. Cüzdanla gerçek işlem gönderilmedi.

## 2026-12-18/19 — Arayüz sadeleştirmeleri
- Kullanıcı istekleriyle: sayfa başlığı ve altbilgiden ağ/mod etiketleri kaldırıldı (`cf44eff`); navbar'da yeni Basefolio logosu (`b379ef1`); My Portfolio cüzdan kartındaki açıklama notları kaldırıldı (`45a267d`); yeni logo favicon/apple-icon oldu, portföy ve ajan paneli metinleri kısaltıldı (`8de8020`); My Purchases sayfası kaldırıldı (`64f98be`).
- Bu kayıt sonradan, git geçmişinden yazıldı. `next-env.d.ts` değişikliği dev sunucusundan geliyor; commit edilmez.
- Açık kalan: AGENT-02 için `.env.local`'de `CDP_*` anahtarı yok; canlı 0.10 USDC x402 ödemesi kullanıcının CDP API anahtarını bekliyor.

## 2026-12-20 — Aerodrome router ve likidite kontrolü
- Kullanıcıyla ürün yönü konuşuldu: kopyalanan strateji cüzdanda bir "dilim" olarak takip edilsin, dengeleme tek onaylı swap ile yapılsın. Kullanıcı EIP-5792 desteklemeyen cüzdanları sordu; her cüzdanda çalışan tek işlemli yol araştırıldı.
- `scripts/liquidity-check.ts` (yeni, salt-okur): router kodları, `multicall` varlığı ve Aerodrome quoter'larıyla $100/$1k/$10k alım-satımın NAV'a göre maliyeti.
- Sonuç: tüm kullanılabilir hisse havuzları CL3'te, CL3 SwapRouter `multicall` destekliyor. Likidite sığ: ~$100 sorunsuz, $1k yalnız AAPLc/METAc/SPCXc'de kabul edilebilir, NVDAc/SNDKc havuz fiyatı NAV'dan kopuk. Ölçüm Cumartesi (piyasa kapalı). Kod değişikliği yok; rapor `reports/2026-12-20-aerodrome-liquidity.md`.

## 2026-12-23 — SLEEVE-01 strateji–cüzdan bağlantısı (1. aşama)
- Kullanıcı kararı: kopya ayrı bir paper portföy olarak durmasın, cüzdanın bir dilimi olsun; önce swap olmadan.
- Kod: `src/lib/sleeves.ts`, `State.sleeves`, API `POST sleeves/preview`, `POST sleeves` (açık onay; tekrar kaydetmek değiştirir), `POST sleeves/:id/unlink`; `GET wallet/holdings` artık dilimleri ve serbest bakiyeyi de döner. `agents/:kind/run` `sleeveId` kabul eder; boş dilimde ücret alınmaz; AI metni strateji hedefini değiştiremez. Arayüz: `src/components/sleeves.tsx`, strateji penceresinde "Link to my wallet", My Portfolio'da "Strategies in my wallet", ajan panelinde kapsam seçimi. Eski "Plan for my wallet" bunun yerine kaldırıldı.
- Doğrulama: `tests/sleeves.test.ts` (5 test), tüm testler (36 uygulama + 1 kontrat), typecheck, `next build` (ilk deneme UPG-01 uyarısıyla durdu). Tarayıcı: demo mod, sahte zincir verisi, masaüstü ve 375 px; bağlama, yeniden eşleştirme, kaldırma. Gerçek cüzdanla ve canlı ajan ödemesiyle denenmedi.
- Sınırlar: başka yerde yapılan işlem otomatik algılanmaz, "Match again" gerekir. Kâr/zarar gösterilmez.

## 2026-12-26 — PIVOT-01 cüzdan asistanı
- Kullanıcı kararı: marketplace, paper portföy ve Pro yok; Keşfet yenilensin; hepsi uygulansın.
- Yeni: `alerts.ts`, `templates.ts`, `market.ts`, `server/market.ts`, `server/inspect.ts`; `discover.tsx`, `wallet-page.tsx`, `target-page.tsx`, `address-form.tsx`. API: `market`, `wallet/inspect`, `target`, `target/remove`, `target/apply`, `target/draft`, `purchases/:id/:version`.
- Kaldırılan: `paper.ts`, `seed.ts`, `sleeves.ts`, `hash.ts`, `sleeves.tsx`, marketplace/creator/paper/sleeve API'leri ve testleri. Depodaki eski kayıtlar silinmedi.
- Ajanlar: hedefe göre çalışır, Strategy ajanı işlem maliyetini de kontrol eder, öneri onayla hedef olur.
- Düzeltme: `.claude/launch.json` QA ayarları `TURSO_DATABASE_URL`'i boşaltmaya çalışıyordu, `.env.local` geri dolduruyordu. İlk tarayıcı denemesinde gerçek Turso'nun `demo` satırı açıldı (yalnız bootstrap okuması; süresi geçmiş oturum temizliği). Ayarlar artık yerel dosya kullanır.
- Doğrulama: `reports/2026-12-26-wallet-assistant.md`.

## 2026-12-27 — Discover hisse kartları sadeleşti
- Kullanıcı isteği: kartta yalnızca isim ve fiyat. Maliyet etiketi, "You hold" etiketi, bölüm açıklaması ve alt not kaldırıldı; ayrıntılar karta tıklayınca açılan pencerede.
- Doğrulama: tsc temiz, 29 test geçti, tarayıcıda 1280 ve 375 px kontrol edildi.

## 2026-12-27 — TRACK-01 değer geçmişi
- My wallet'ta "Value over time": 7 gün, 30 gün, tümü; son kayda göre değişim; tablo görünümü. Acil uyarı varsa grafik onun altına iner.
- `POST /api/cron/values` (`CRON_SECRET`) ve Netlify zamanlanmış fonksiyonu eklendi. Eksik okuma geçmişe yazılmaz.
- Doğrulama: 31 test, tsc, next build; tarayıcıda örnek geçmişle 1280 ve 375 px. Netlify'daki zamanlanmış çalışma denenmedi.

## 2026-12-27 — UPG-01 Next.js 16.4.6
- Yalnızca `next` yükseltildi. `next build` ilk denemede uyarısız geçti; 31 uygulama testi ve 1 kontrat testi geçti; tarayıcıda üç sayfa açıldı.

## 2026-12-27 — TRACK-03 hisse bazında günlük değişim
- Discover kartlarında yüzde; hisse penceresinde önceki kapanış; My wallet'ta hisse başına ve toplam dolar etkisi.
- Doğrulama: 34 uygulama testi, tsc, next build; gerçek Base verisiyle 1280 ve 375 px tarayıcı kontrolü.

## 2026-12-27 — AGENT-04 ajan kontrolü
- Ajanlar cüzdanı her çalıştırmada zincirden okuyor (üç gerçek Base cüzdanıyla denendi, ikisi borçlu). Eksik okumada ücret alınabilmesi düzeltildi; boş cüzdan reddedilir.
- $1.000 yerine gerçek tutarla fiyat: META $5.780 alımda %39,5 maliyet çıktı.
- Denenmedi: gerçek x402 ödemesi ve mainnet modunda uçtan uca çalıştırma (CDP anahtarı yok).

## 2026-12-27 — DISC-02 sade hisse kartları
- Kullanıcı kararı: All / Easy to trade / Collateral filtreleri ve havuz listesi yok; karttan swap sitesine gidilir.
- Uniswap seçildi: bağlantıdaki hisseyi seçili açıyor. Aerodrome Aero'ya taşındı, yeni uygulaması token'ı bağlantıdan almadı. Gerçek swap denenmedi.

## 2026-12-29 — DATA-01 veritabanı kontrolü
- Canlı kayıt salt-okur incelendi: özel anahtar, imza, e-posta, IP yok. 28 Aralık günlük değeri eksik; CRON_SECRET kontrol edilmeli.
- Düzeltme: AGENT-04 notundaki "gerçek ödeme denenmedi" yanlıştı; 2026-12-19'da canlıda 0,10 USDC'lik risk raporu ödenmiş ve Base'de onaylanmış.
- Oturumlar özetlenir (yayından sonra herkes bir kez yeniden giriş yapar), değişmeyen durum yazılmaz. Eski kayıtlar silinmedi.
