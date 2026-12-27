# Basefolio

Base'deki tokenized hisseler için cüzdan asistanı: hisseleri, havuzları ve borçları birlikte gösterir, hedef dağılımla karşılaştırır, riskleri öne çıkarır. Next.js + shadcn/ui, SQLite/Turso ve wagmi/viem. Uygulama işlem yapmaz.

> 2026-12-26: Strateji marketplace'i, paper portföyler ve Creator Dashboard kaldırıldı. Kontratlar (`contracts/`, `deployments/`) ve deploy script'leri kayıt için repoda durur; uygulama yalnızca eski satın alımların erişimini okumak için kullanır.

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

## Ekranlar

1. **Discover (`/`)**: adres yapıştırma kutusu, on hissenin NAV fiyatı ve günlük değişimi (karta basınca o hisse seçili gelen Uniswap bağlantısı), hazır hedefler, havuz/borç protokolleri ve ana riskleri.
2. **My wallet (`/wallet`)**: uyarılar, hedefe uyum, varlıklar ve ücretli ajanlar. Giriş yapmadan bir adrese bakmak için `/wallet#0x…` (adres sunucu loglarına düşmesin diye URL fragment'ında taşınır).
3. **My target (`/target`)**: kullanıcı başına tek hedef; şablon, elle giriş, AI taslağı (yalnız `AI_ENDPOINT` varsa) veya paylaşım linki. Paylaşım linki yalnızca ağırlık ve risk düzeyi içerir.

Eski `/portfolio`, `/build` ve `/creator` adresleri yeni sayfalara yönlenir. Demo modunda cüzdansız denemek için **Continue as a demo guest** kullan.

**Uyarılar** (`src/lib/alerts.ts`) sayfa açıldığında hesaplanır, arka planda izleme yoktur: sağlık oranı 1,50 altı, hisse başına limitin aşılması, hedeften en az 5 puan sapma.

**İşlem maliyeti** (`src/lib/server/market.ts`): Aerodrome quoter'larından $1.000 alım ve satım teklifi, NAV'a göre kayıp. Kötü yöne göre etiketlenir: %2'ye kadar kolay, %10'a kadar sınırlı, üstü pahalı. Sonuç 5 dakika önbellekte tutulur.

## Kontroller

```powershell
npm run test:app
npm run contracts:compile
npm run test:contracts
npm run typecheck
npm run build
```

`npm test` uygulama testlerini ve Hardhat kontrat testlerini sırayla çalıştırır. `npm run contracts:node` yerel Hardhat RPC açar. Kontrat testleri test-only MockUSDC kullanır; Hardhat compiler'ı ilk çalışmada indirebilir. Node 24'ün bazı sürümleri SQLite için experimental uyarısı gösterebilir.

Kontrat testleri atomic transfer/erişim, %85/%10/%5 split, yuvarlama, ikinci ödeme, yanlış sürüm, fiyat değişimi, yetki, pause, decimals ve reentrancy davranışını kontrol eder. API testleri hedef doğrulamasını, hesap izolasyonunu, eski satın alma erişimini ve açık kullanıcı onayını doğrular.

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

My wallet, giriş yapan kullanıcının cüzdanı veya yapıştırılan bir adres için Base mainnet'teki hisse token'larını ve USDC'yi salt-okur gösterir: cüzdan bakiyeleri, Aerodrome havuzları (v2 LP token'ları, Slipstream pozisyon NFT'leri, gauge'da stake edilenler), Morpho Blue (teminat, USDC borç, USDC arz) ve Aave V4 Equities hub (teminat, borç, USDC kasası). Değerler Chainlink NAV fiyatıyla hesaplanır; havuz ve DEX fiyatları farklı olabilir.

My target, kayıtlı hedefe ulaşmak için gereken al/sat listesini çıkarır. Yalnızca cüzdandaki serbest bakiye alınıp satılır; havuz ve lending pozisyonları hesaba katılır ama taşınmaz. Basefolio işlem yapmaz.

```powershell
$env:WALLET="0x..."; npm run wallet:snapshot
```

Havuz ve piyasa listesi `src/lib/defi-registry.ts` içindedir ve elle düzenlenmez. Protokoller yeni havuz veya piyasa açtığında yeniden üret (yalnızca okur):

```powershell
npm run defi:registry
```

## Portföy ajanları (x402 ile ücretli)

My wallet'ta cüzdanla giriş yapan kullanıcı için iki ajan vardır:

- **Strategy agent:** kayıtlı hedefe göre al/sat planı çıkarır ve her işlemi kendi tutarıyla Aerodrome havuzlarına fiyatlatır (portföyün %0,5'inden küçük işlemler plana girmez). Hedef yoksa cüzdandaki hisselerden veya çekirdek sepetten bir hedef önerir.
- **Risk agent:** sağlık oranı, tasfiyeye kalan fiyat düşüşü, kaldıraç, yoğunlaşma, nakit tabanı, aralık dışı havuzlar ve eski fiyatları puanlar (100 en güvenli); hisseler %10, %20 ve %30 düşerse kaybı ve tasfiye olabilecek borçları gösterir; daha düşük riskli bir hedef önerir.

Ajanlar yalnızca önerir. Cüzdanda işlem yapılmaz; hedef yalnızca kullanıcı öneriyi onaylarsa değişir. LLM (`AI_ENDPOINT`) yalnızca anlatımı yazar; önerdiği ağırlık validator'dan geçmezse kural tabanlı ağırlık kalır.

**Ödeme (x402 v2, yalnız `APP_MODE=mainnet`):** `POST /api/agents/{strategy|risk}/run` ödemesiz çağrıya `402` ve `PAYMENT-REQUIRED` header'ı döner (exact şeması, Base mainnet `eip155:8453`, USDC, EIP-3009). Tarayıcı cüzdanda bir USDC transfer yetkisi imzalar (gas gerekmez) ve isteği `PAYMENT-SIGNATURE` ile tekrarlar. Sunucu: tutar/alıcı/ödeyen kontrolü → CDP facilitator `verify` → nonce'u ayırır → ajanı çalıştırır → `settle` → raporu `PAYMENT-RESPONSE` ile döner. Ajan hata verirse, cüzdan eksik okunursa veya boşsa settle yapılmaz; aynı yetki ikinci kez kullanılamaz.

Kurulum: Coinbase Developer Platform'da (portal.cdp.coinbase.com) bir API anahtarı oluştur ve sunucuya ekle (Netlify ortam değişkenleri ve `.env.local`):

```powershell
CDP_API_KEY_ID=...
CDP_API_KEY_SECRET=...
```

Ücret `AGENT_PRICE_USDC` (varsayılan 0.10), alıcı `AGENT_PAY_TO` (yoksa `PLATFORM_ADDRESS`, o da yoksa deploy edilen platform adresi). CDP facilitator ayda ilk 1.000 settlement'ı ücretsiz yapar, sonrası işlem başı $0.001 (2026-12 itibarıyla CDP belgeleri). Anahtar yoksa panel "not available" gösterir ve ödeme istenmez.

AI adapter'ı ajanlar için `task: "strategy-agent" | "risk-agent"` ve `context` (ağırlıklar, pozisyonlar, hedef, işlem maliyetleri, düşüş senaryosu, kural tabanlı bulgular) alır; beklenen yanıt `{"explanation": "...", "summary": "...", "allocation": [...]}` (summary ve allocation isteğe bağlı).

## AI adapter

`AI_ENDPOINT` boşsa hedef sayfasında AI taslağı gösterilmez ve API `503` döner; sahte taslak üretilmez.

Gerçek sağlayıcı bağlamak için sunucunda aşağıdaki HTTP sözleşmesini uygulayan bir LLM adapter'ı kullan. `AI_API_KEY` varsa Bearer header ile gönderilir. Sağlayıcı anahtarı tarayıcıya iletilmez; hiçbir harici AI çağrısı bu geliştirme sırasında yapılmadı.

```json
// POST AI_ENDPOINT request
{"prompt":"...","policy":{"risk":"Balanced","minUsdc":3000,"maxAsset":4000},"allowedTokens":["USDC","NVDAc","AAPLc","MSFTc","METAc","GOOGLc","AMZNc","TSLAc","MSTRc","SNDKc","SPCXc"],"units":"basis points, sum 10000"}
// expected JSON response
{"allocation":[{"token":"USDC","bps":5500},{"token":"NVDAc","bps":2500},{"token":"MSFTc","bps":2000}],"explanation":"..."}
```

Yanıt Zod ve deterministik validator ile doğrulanır; hatalı öneri kullanılmaz. Adapter timeout'u 20 saniyedir. Prompt/strateji verilerinin hangi sağlayıcıya gittiğini kullanım öncesi değerlendir.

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

### Hisse bazında günlük değişim

Yüzde, Chainlink NAV fiyatını bir önceki borsa kapanışıyla (New York 16:00) karşılaştırır; eski fiyat aynı feed'in zincirdeki geçmiş round'larından okunur (`src/lib/server/closes.ts`, `src/lib/moves.ts`). Cüzdandaki dolar etkisi bugünkü miktara göredir; gün içi alım satım hesaba katılmaz. Feed yaklaşık %0,5'lik hareketlerde güncellendiği için küçük değişimler eksik kalabilir. Geçmiş okunamazsa yüzde gösterilmez.

### Günlük cüzdan değeri

My wallet açıldığında o günün net değeri kaydedilir (UTC günü başına bir kayıt, son okuma geçerli, en çok 730 gün). Siteyi açmadan da kayıt için `netlify/functions/daily-values.mjs` her gün 23:30 UTC'de `POST /api/cron/values` çağırır. Açmak için Netlify'da `CRON_SECRET` adıyla uzun, rastgele bir değer tanımla (scope'larına Functions dahil) ve yeniden deploy et. Tanımlı değilse iş hiçbir şey yapmaz; yalnızca ziyaretler kaydedilir. Son 60 günde giriş yapmamış cüzdanlar günlük işte atlanır. Bazı zincir çağrıları başarısız olursa o okuma kaydedilmez.

## Varlık listesi

Hedefler USDC ile Coinbase'in Base üzerinde ihraç ettiği 10 tokenized stock arasından seçilir: NVDAc, AAPLc, MSFTc, METAc, GOOGLc, AMZNc, TSLAc, MSTRc, SNDKc, SPCXc. Liste [base.org/stocks](https://www.base.org/stocks) sayfasından alındı ve Base mainnet'te sembol/isim/decimals okunarak doğrulandı (`src/lib/assets.ts`). Bu tokenların Base Sepolia sürümü yoktur; Basefolio onlarla işlem yapmaz. Coinbase bu tokenları yalnızca uygun ABD dışı ülkelerde sunar.

## Bilinen sınırlar

- Uyarılar yalnızca sayfa açıkken hesaplanır; bildirim gönderilmez. Morpho sağlık oranı NAV ile tahmindir.
- Canlı LLM sağlayıcısı bağlı değil; adapter sözleşmesi hazır. Gerçek x402 ödemesi ve tarayıcı cüzdanıyla imza denenmedi.
- `StrategyMarketplace` kontratı zincirde açık kalır: uygulamada satın alma yoktur ama kontrat doğrudan çağrılabilir. Kapatmak için sürüm `retireVersion` ile emekliye ayrılmalı veya kontrat `pause` edilmelidir (cüzdan işlemi).
- Adres bakma sınırı (istemci başına dakikada 10) tek sunucu sürecinde tutulur; serverless'ta kesin kota değildir.
- SQLite snapshot deposu tek JSON'dur; tablo bazlı sorgu yoktur.
