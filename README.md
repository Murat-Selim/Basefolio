# Basefolio

AI destekli strateji marketplace MVP'si. Next.js + shadcn/ui, SQLite, Hardhat 3, Solidity ve wagmi/viem. Hisseler paper varlıklardır; otomatik trade yapılmaz.

## Yerel çalıştırma

Node.js **24+** ve npm gerekir. PostgreSQL, Docker veya Foundry gerekmez.

```powershell
npm ci
npm run dev
```

Uygulama: http://127.0.0.1:3000. Development varsayılanı `demo` modudur. Production varsayılanı `testnet` modudur. Yerel production önizlemesi için `.env.example` dosyasını `.env.local` olarak kopyalayıp `APP_MODE=demo` ayarla:

```powershell
Copy-Item .env.example .env.local
npm run build
npm start
```

`.env.local` ve `.data/` Git dışında tutulur. SQLite dosyaları Node tarafından oluşturulur: `.data/demo.sqlite` ve `.data/testnet.sqlite`. Eski yerel `demo.json`, varsa ilk SQLite açılışında korunarak içe alınır. `DATA_DIR` özel ve kalıcı bir disk dizini olmalı; demo/testnet veritabanlarını public klasörüne koyma. MVP tek Node instance içindir; ephemeral/serverless disk üzerinde kullanma.

Reverse proxy arkasında `APP_ORIGIN` değerini ziyaretçinin gördüğü tam origin'e ayarla (ör. `https://app.example.com`). API, POST isteklerinde bu origin'i kontrol eder; HTTPS oturum cookie'si Secure olur.

## Demo akışı

1. **Connect wallet → Demo Creator** ile gir.
2. **Build & Publish** ekranında taslak üret veya ağırlıkları manuel düzenle. Risk kuralları toplamı ve limitleri doğrular.
3. 0.50 USDC demo fiyatıyla v1 yayımla.
4. Hesap menüsünden **Demo Copier** hesabına geç.
5. Discover'da stratejiyi bul; ayrıntılarda **Demo copy** onayını ver. Gerçek ödeme yapılmaz.
6. Risk profili ve limitlerini seç, **Riskime göre uyarla** ile dağılımı incele.
7. Açık onay butonuyla paper portföy oluştur. **My Portfolio** ekranında simüle değer, getiri, max drawdown ve hedef/güncel ağırlıkları görüntüle.
8. Demo modunda **Demo: 30 gün ilerlet** ile simülasyon saatini ileri al. Sapma 5 puanı geçince rebalance önerisini incele ve açık onayla uygula.
8. Creator hesabına geç; dashboard'da 0.425 USDC demo creator gelirini gör. Kuralları değiştirerek yeni sürüm yayımla; önceki satın alma v1'e bağlı kalır.

Altı seed stratejinin getirileri ve eğrileri **örnektir**. Bunlar doğrulanmış getiri veya reputation score olarak kullanılmaz. Gerçek kopyalama sayacı demo modunda yalnızca demo işlemlerini sayar. Risk-adjusted sıralama doğrulanmış geçmiş sağlanana kadar kapalıdır.

## Kontroller

```powershell
npm run test:app
npm run contracts:compile
npm run test:contracts
npm run typecheck
npm run build
```

`npm test` uygulama testlerini ve Hardhat kontrat testlerini sırayla çalıştırır. `npm run contracts:node` yerel Hardhat RPC açar. Kontrat testleri test-only MockUSDC kullanır; Hardhat compiler'ı ilk çalışmada indirebilir. Node 24'ün bazı sürümleri SQLite için experimental uyarısı gösterebilir.

Kontrat testleri atomic transfer/erişim, %85/%10/%5 split, yuvarlama, ikinci ödeme, yanlış sürüm, fiyat değişimi, yetki, pause, decimals ve reentrancy davranışını kontrol eder. API testleri public/paid alan ayrımını, hesap izolasyonunu ve açık kullanıcı onayını doğrular.

## Base Sepolia yapılandırması

Yerel demo tamamdır; **gerçek iki cüzdanlı testnet kabulü henüz yapılmadı**. Önce yalnızca test için ayrılmış cüzdan ve test fonları hazırla. Mainnet için aşağıdaki **Base mainnet hazırlığı** bölümüne bak; mainnet'e henüz deploy edilmedi.

- Ağ: Base Sepolia, chain ID `84532`.
- Resmi Circle USDC: `0x036CbD53842c5426634e7929541eC2318f3dCF7e`.
- [Circle adres listesi](https://developers.circle.com/stablecoins/usdc-contract-addresses), [Circle testnet faucet](https://faucet.circle.com/), [Base ağ bilgileri](https://docs.base.org/base-chain/quickstart/connecting-to-base).

Deploy üç adımdır. Ön kontrol ve doğrulama yalnızca okur, işlem göndermez.

1. `.env.local` içinde `DEPLOYER_PRIVATE_KEY`, `PLATFORM_ADDRESS`, `REWARD_POOL_ADDRESS` ve gerekirse `BASE_SEPOLIA_RPC_URL` ayarla. Yalnızca bu iş için ayrılmış bir test cüzdanı kullan; private key'i hiçbir zaman `NEXT_PUBLIC_` ön ekiyle yazma. Platform ve reward pool adresleri farklı olmalı.
2. Ön kontrol: ağın 84532 olduğunu, resmi USDC adresinde 6 decimals'lı `USDC` kontratı bulunduğunu, alıcı adreslerini ve deployer'ın iki deploy için yeterli test ETH'si olduğunu (tahmini maliyetin 2 katı) kontrol eder.

```powershell
npm run contracts:preflight
```

3. Deploy test ETH harcar ve açık onay değişkeni olmadan çalışmaz. Script önce ön kontrolü tekrarlar, hata varsa işlem göndermez. StrategyRegistry ve StrategyMarketplace deploy edilir, iki blok onayı beklenir, bağlantılar (USDC, registry, platform, reward pool, admin rolü, deploy bloğu) doğrulanır ve kayıt `deployments/base-sepolia.json` dosyasına yazılır. Bu dosya varsa script yeniden deploy etmez; önce dosyayı taşı.

```powershell
$env:CONFIRM_TESTNET_DEPLOY="yes"; npm run contracts:deploy
```

Script'in yazdırdığı `NEXT_PUBLIC_REGISTRY_ADDRESS`, `NEXT_PUBLIC_MARKETPLACE_ADDRESS` ve `REGISTRY_DEPLOY_BLOCK` satırlarını `.env.local` dosyasına ekle, `APP_MODE=testnet` yap, ardından uygulamanın kullanacağı yapılandırmayı doğrula ve production için yeniden build al:

```powershell
npm run contracts:check
```

`contracts:check`, registry deploy bloğunun gerçek bloktan sonra olmadığını da kontrol eder; geç bir değer yarım kalan yayınların kurtarma taramasında görünmemesine yol açar.

**Yerel prova:** `npm run contracts:node` açıkken `DEPLOY_NETWORK=local` ile aynı üç komut Hardhat düğümünde çalışır. Yerelde test amaçlı bir MockUSDC deploy edilir ve kayıt `deployments/local.json` dosyasına yazılır (git dışında). `contracts:check` için yerelde `CHECK_USDC_ADDRESS` ile MockUSDC adresini ver.

Creator EOA cüzdanıyla giriş yapıp registry/sürüm işlemlerini onaylar. Copier ayrı EOA ile USDC allowance ve purchase işlemini onaylar. Ödeme sırasında beklenen fiyat korunur. Backend, marketplace adresinden gelen başarılı `CopyPurchased` event'ini, cüzdan/strateji/sürüm eşleşmesini ve iki blok onayını doğrular. Ücretli ayrıntı erişiminde `hasAccess` yeniden okunur.

Ödeme zincirde tamamlanıp API isteği başarısız olursa işlem hash'i tarayıcıda korunur. Ayrıntı penceresindeki hash alanıyla yeniden ödeme yapmadan erişimi senkronize edebilirsin. Creator yayını birden fazla zincir işlemi içerir; yarıda kalan yayınlar Creator Dashboard'daki kurtarma panelinden tamamlanır.

## Base mainnet hazırlığı

Kontratlar 2026-12-12'de Base mainnet'e deploy edildi (`deployments/base-mainnet.json`, adresler `const.md`); **uygulama henüz mainnet adresleriyle yayına alınmadı ve gerçek parayla hiçbir akış denenmedi.** Mainnet yalnızca `APP_MODE=mainnet` ile açılır; production varsayılanı `testnet` kalır.

- Ağ: Base, chain ID `8453`. Resmi Circle USDC: `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` (Circle listesinden ve zincirde `USDC`/6 decimals olarak doğrulandı). Ağ bilgileri tek yerde: `src/lib/network.ts`.
- Uygulama: `APP_MODE=mainnet` ayrı veri kullanır (`.data/mainnet.sqlite` veya Turso'da `mainnet` satırı); demo ve testnet verisi taşınmaz. Cüzdan girişi mesajı chain ID `8453` içerir, işlemler Base'de gönderilir, satın alma ekranı ödemenin gerçek ve geri alınamaz olduğunu söyler. RPC: `BASE_RPC_URL` (boşsa `https://mainnet.base.org`).
- Deploy `DEPLOY_NETWORK=base-mainnet` ile seçilir. Testnet kurallarına ek olarak: `ADMIN_ADDRESS` zorunludur (tercihen Safe multisig; EOA veya deployer ise uyarı), platform ve reward pool deployer ile aynı olamaz, deploy `CONFIRM_MAINNET_DEPLOY=yes` ister, gönderimden önce özeti gösterip 20 saniye bekler (Ctrl+C ile durdurulur), 5 blok onayı bekler ve `deployments/base-mainnet.json` varsa çalışmaz.

```powershell
$env:DEPLOY_NETWORK="base-mainnet"; npm run contracts:preflight
```

```powershell
$env:DEPLOY_NETWORK="base-mainnet"; $env:CONFIRM_MAINNET_DEPLOY="yes"; npm run contracts:deploy
```

Mainnet deploy'u öncesi: testnet E2E-01 kabulü, yeni (testnet'te kullanılmamış) deployer cüzdanı, ayrı platform/reward pool/admin adresleri, kontrat incelemesi ve uyum değerlendirmesi. Uygulama ortamında `NEXT_PUBLIC_REGISTRY_ADDRESS` / `NEXT_PUBLIC_MARKETPLACE_ADDRESS` mainnet adresleriyle değiştirilmeli ve yeniden build alınmalıdır; testnet adresleriyle `APP_MODE=mainnet` çalışmaz.

## Cüzdan görünümü ve dengeleme planı (Base mainnet)

My Portfolio, cüzdanla giriş yapmış kullanıcı için Base mainnet'teki hisse token'larını ve USDC'yi salt-okur gösterir: cüzdan bakiyeleri, Aerodrome havuzları (v2 LP token'ları, Slipstream pozisyon NFT'leri, gauge'da stake edilenler), Morpho Blue (teminat, USDC borç, USDC arz) ve Aave V4 Equities hub (teminat, borç, USDC kasası). Değerler Chainlink NAV fiyatıyla hesaplanır; havuz ve DEX fiyatları farklı olabilir.

Satın alınan bir sürümün ayrıntı penceresinde **Plan for my wallet**, sürümü risk ayarlarına göre uyarlar (validator'dan geçer) ve hedefe ulaşmak için gereken al/sat listesini çıkarır. Yalnızca cüzdandaki serbest bakiye alınıp satılır; havuz ve lending pozisyonları hesaba katılır ama taşınmaz. Basefolio işlem yapmaz.

```powershell
$env:WALLET="0x..."; npm run wallet:snapshot
```

Havuz ve piyasa listesi `src/lib/defi-registry.ts` içindedir ve elle düzenlenmez. Protokoller yeni havuz veya piyasa açtığında yeniden üret (yalnızca okur):

```powershell
npm run defi:registry
```

## Portföy ajanları (x402 ile ücretli)

My Portfolio'da cüzdanla giriş yapan kullanıcı için iki ajan vardır:

- **Strategy agent:** takip edilen stratejilerden (paper değerine göre ağırlıklı), yoksa cüzdandaki hisselerden, o da yoksa geniş bir çekirdek sepetten hedef ağırlık çıkarır; risk profiline göre uyarlar, validator'dan geçirir ve cüzdan için al/sat planı çıkarır. Sapmış paper portföylere yeniden dengeleme önerir.
- **Risk agent:** sağlık oranı ve tasfiyeye kalan fiyat düşüşü, kaldıraç, yoğunlaşma, nakit tabanı, aralık dışı havuz pozisyonları, eski fiyatlar ve paper düşüşlerini puanlar (100 en güvenli); daha düşük riskli bir ağırlık ve paper portföyler için risk azaltma önerisi verir.

Ajanlar yalnızca önerir. Cüzdanda işlem yapılmaz; paper portföy yalnızca kullanıcı "I approve, apply" ile bir öneriyi onaylarsa değişir. LLM (`AI_ENDPOINT`) yalnızca anlatımı yazar; önerdiği ağırlık validator'dan geçmezse kural tabanlı ağırlık kalır.

**Ödeme (x402 v2, yalnız `APP_MODE=mainnet`):** `POST /api/agents/{strategy|risk}/run` ödemesiz çağrıya `402` ve `PAYMENT-REQUIRED` header'ı döner (exact şeması, Base mainnet `eip155:8453`, USDC, EIP-3009). Tarayıcı cüzdanda bir USDC transfer yetkisi imzalar (gas gerekmez) ve isteği `PAYMENT-SIGNATURE` ile tekrarlar. Sunucu: tutar/alıcı/ödeyen kontrolü → CDP facilitator `verify` → nonce'u ayırır → ajanı çalıştırır → `settle` → raporu `PAYMENT-RESPONSE` ile döner. Ajan hata verirse settle yapılmaz; aynı yetki ikinci kez kullanılamaz.

Kurulum: Coinbase Developer Platform'da (portal.cdp.coinbase.com) bir API anahtarı oluştur ve sunucuya ekle (Netlify ortam değişkenleri ve `.env.local`):

```powershell
CDP_API_KEY_ID=...
CDP_API_KEY_SECRET=...
```

Ücret `AGENT_PRICE_USDC` (varsayılan 0.10), alıcı `AGENT_PAY_TO` (yoksa `PLATFORM_ADDRESS`, o da yoksa deploy edilen platform adresi). CDP facilitator ayda ilk 1.000 settlement'ı ücretsiz yapar, sonrası işlem başı $0.001 (2026-12 itibarıyla CDP belgeleri). Anahtar yoksa panel "not available" gösterir ve ödeme istenmez.

AI adapter'ı ajanlar için `task: "strategy-agent" | "risk-agent"` ve `context` (ağırlıklar, pozisyonlar, paper portföyler, kural tabanlı bulgular) alır; beklenen yanıt `{"explanation": "...", "summary": "...", "allocation": [...]}` (summary ve allocation isteğe bağlı).

## AI adapter

`AI_ENDPOINT` boşsa arayüz açıkça demo taslak üreticisini gösterir. Demo üreticisi risk/limit alanlarını kullanır; doğal dildeki tüm kısıtları anladığı iddia edilmez. Satın alma sonrası kişiselleştirme deterministik policy kurallarıyla yapılır.

Gerçek sağlayıcı bağlamak için sunucunda aşağıdaki HTTP sözleşmesini uygulayan bir LLM adapter'ı kullan. `AI_API_KEY` varsa Bearer header ile gönderilir. Sağlayıcı anahtarı tarayıcıya iletilmez; hiçbir harici AI çağrısı bu geliştirme sırasında yapılmadı.

```json
// POST AI_ENDPOINT request
{"prompt":"...","policy":{"risk":"Balanced","minUsdc":3000,"maxAsset":4000},"allowedTokens":["USDC","NVDAc","AAPLc","MSFTc","METAc","GOOGLc","AMZNc","TSLAc","MSTRc","SNDKc","SPCXc"],"units":"basis points, sum 10000"}
// expected JSON response
{"allocation":[{"token":"USDC","bps":5500},{"token":"NVDAc","bps":2500},{"token":"MSFTc","bps":2000}],"explanation":"..."}
```

Yanıt Zod ve deterministik validator ile doğrulanır; hatalı öneri yayımlanamaz. Adapter timeout'u 20 saniyedir. Prompt/strateji verilerinin hangi sağlayıcıya gittiğini kullanım öncesi değerlendir.

## Barındırma (hosting)

Basefolio durumu iki yerden birinde tutar:

- **Yerel SQLite dosyası** (`DATA_DIR`, varsayılan `.data`): kendi bilgisayarın veya kalıcı diski olan bir sunucu.
- **Turso (barındırılan libSQL, SQLite uyumlu)**: `TURSO_DATABASE_URL` ayarlıysa kullanılır. Netlify ve Vercel gibi serverless ortamlarda bu gerekir; oralarda dosya sistemi kalıcı değildir ve Turso yoksa API `503` ve "Server storage is not writable…" mesajı döner.

Turso tarafında tablo ilk istekte otomatik oluşur (mod başına bir satır). Aynı anda çalışan sunucu örnekleri çakışırsa güncelleme sürüm sütunuyla kontrol edilir ve işlem yeniden denenir; güncelleme kaybolmaz.

### Netlify + Turso kurulumu

1. turso.tech'te hesap aç ve bir veritabanı oluştur (panelden ya da CLI ile `turso db create basefolio`).
2. Veritabanı URL'sini (`libsql://…`) ve bir erişim token'ı al (`turso db show basefolio --url`, `turso db tokens create basefolio`). Token gizlidir; sohbete veya repoya yazma.
3. Netlify → Site configuration → Environment variables:
   - `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`
   - `APP_MODE=testnet`
   - `NEXT_PUBLIC_REGISTRY_ADDRESS`, `NEXT_PUBLIC_MARKETPLACE_ADDRESS`, `REGISTRY_DEPLOY_BLOCK` (değerler `deployments/base-sepolia.json` içinde)
   - `APP_ORIGIN=https://<site-adın>.netlify.app`
   - `NODE_VERSION=24`
4. Yeniden deploy et (`NEXT_PUBLIC_` değerleri build sırasında gömülür).

`DEPLOYER_PRIVATE_KEY` uygulama sunucusuna konmamalı. `.env.local` git'e girmez; bu değerler hosting panelinde ayrıca tanımlanmalı.

## Varlık listesi

Stratejiler USDC ile Coinbase'in Base üzerinde ihraç ettiği 10 tokenized stock arasından seçilir: NVDAc, AAPLc, MSFTc, METAc, GOOGLc, AMZNc, TSLAc, MSTRc, SNDKc, SPCXc. Liste [base.org/stocks](https://www.base.org/stocks) sayfasından alındı ve Base mainnet'te sembol/isim/decimals okunarak doğrulandı (`src/lib/assets.ts`). Bu tokenların Base Sepolia sürümü yoktur; Basefolio onlarla işlem yapmaz ve paper portföyler simüle fiyat kullanır. Coinbase bu tokenları yalnızca uygun ABD dışı ülkelerde sunar.

## Bilinen sınırlar

- Kontratlar Base Sepolia'ya deploy edildi (`deployments/base-sepolia.json`); cüzdan eklentisiyle imza ve iki cüzdanlı USDC E2E henüz yapılmadı.
- Canlı LLM sağlayıcısı bağlı değil; adapter sözleşmesi hazır.
- Yarım kalan yayınlar Creator Dashboard'daki **Yarım kalan yayınlar** panelinden tamamlanır. Zincirde yalnızca hash olduğu için içerik, tarayıcıda saklanan taslaktan veya aynı doldurulmuş Build formundan gelir. İçeriği kaybolan zincir sürümleri Basefolio'da listelenmez; creator bunları panelden `retireVersion` ile kalıcı olarak satıştan kaldırabilir. Kaldırılmadıkça kontrattan doğrudan satın alınabilirler.
- Paper değerleme deterministik **simüle fiyat beslemesi** kullanır (`src/lib/paper.ts`); gerçek piyasa fiyatı, canlı getiri veya likidite değildir. Rebalance paper işlemidir; gas/DEX ücreti modellenmez. Demo simülasyon saati demo veritabanında ortaktır.
- Strategy Detail şu an Discover içindeki erişilebilir dialog'dur; bağımsız paylaşılabilir ayrıntı rotası yoktur.
- SQLite snapshot repository MVP içindir; tablo bazlı sorgular ve çok instance ölçekleme henüz yoktur.
- Kontratlar Base mainnet'te; uygulama mainnet yapılandırmasıyla yayına alınmadı ve gerçek USDC akışı denenmedi. Admin rolü şu an tek bir EOA'da. Gerçek tokenized stock entegrasyonu, doğrulanmış performans ve uyum incelemesi ayrı kapsamdır.
