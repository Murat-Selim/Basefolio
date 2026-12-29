# Sabitler ve proje kararları

Kaynak: `basefolio_mvp_build_spec.md`. Bu dosya uygulama kodu veya ortam yapılandırması değildir.

## Güncel ürün kararı (2026-12-26)
- Marketplace, paper portföy, dilimler ve Pro abonelik yok; ayrıntı `basefolio_mvp_build_spec.md` bölüm 0. Aşağıdaki marketplace, paper, dilim, kurtarma ve %85/%10/%5 maddeleri geçmiş kaydıdır; kontratlar zincirde durur.
- Hedef: `State.targets`, kullanıcı başına tek kayıt (`src/lib/domain.ts` `Target`). Validator'dan geçmeyen hedef kaydedilmez. Şablonlar ve paylaşım linki `src/lib/templates.ts`; linkte ad ve cüzdan yer almaz.
- Uyarı eşikleri: sağlık < 1,50 uyarı, < 1,20 acil; hisse payı > limit; sapma >= 5 puan. $10 altı portföyde ağırlık uyarısı yok.
- İşlem maliyeti: Aerodrome quoter, $1.000, NAV'a göre; <= %2 kolay, <= %10 sınırlı, üstü pahalı. Önbellek 5 dk.
- Günlük değişim: gün = en yeni fiyatın New York tarihi; referans = önceki hafta içi günün 16:00 kapanışından önceki son round. Kanıtlanamayan fiyat gösterilmez.
- Değer geçmişi: `State.valueHistory`, yalnız giriş yapan cüzdanlar (`src/lib/history.ts`, `src/lib/server/history.ts`). `WalletSnapshot.partial` true ise kaydedilmez. Değişim kâr/zarar değildir; para giriş çıkışını içerir.
- Eski veriler silinmez: `strategies`, `purchases`, `portfolios`, `sleeves` kayıtları depoda kalır. Satın alınmış sürüm `GET purchases/:strategyId/:version` ile yalnız alıcısına (zincirde `hasAccess`) açılır.
- Builder Code yalnız uygulamanın gönderdiği işlemlere eklenir; uygulama artık işlem göndermediği için şu an kullanılmıyor (`src/lib/chain.ts`).

## Ürün ve kapsam
- Ürün: Basefolio — Create → Publish → Copy → Earn.
- Roller: Creator, Copier, Platform.
- Başlangıç: paper stock portfolios + Base testnet USDC settlement.
- Depolama: SQLite. Yerelde `node:sqlite` dosyası (`DATA_DIR`); serverless hosting'te Turso/libSQL (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`). Her iki durumda mod başına tek JSON snapshot; Turso'da sürüm sütunuyla iyimser eşzamanlılık ve yeniden deneme.
- Satın alma belirli strateji sürümüne erişim verir; yeni sürümler otomatik satın alınmış sayılmaz.
- Kullanıcı fonları kullanıcının cüzdanında kalır; kullanıcı onayı olmadan trade yapılmaz.
- Arena, Reward Box, leverage, perpetuals, cross-chain ve izinsiz otomatik trading MVP dışıdır.

## Ekonomik sabitler
| Alıcı | Pay |
|---|---:|
| Creator | %85 |
| Platform | %10 |
| Reward Pool | %5 |

- USDC hesapları integer base units ile yapılır. Base Sepolia (84532) resmi Circle USDC adresi: `0x036CbD53842c5426634e7929541eC2318f3dCF7e`; kontrat kurulumu 6 decimals şartını kontrol eder.
- Ajanlar (AGENT-01, 2026-12-12): x402 v2 (github.com/x402-foundation/x402, specs/transports-v2/http.md ve schemes/exact/scheme_exact_evm.md). Ödeme yalnız mainnet modunda; ağ `eip155:8453`, varlık Base USDC, EIP-712 alanı zincirden okundu: name "USD Coin", version "2". Facilitator: Coinbase CDP (`@coinbase/x402` + `@x402/core` HTTPFacilitatorClient), anahtarlar `CDP_API_KEY_ID`/`CDP_API_KEY_SECRET`. x402.org facilitator'ı yalnız testnet. Akış: kendi kontrollerimiz (tutar, alıcı, ödeyen = oturum cüzdanı, en fazla 5 dk geçerlilik) → verify → nonce rezervi → ajan → settle → rapor. Settle ajandan sonra; rapor settle başarılıysa döner. Fiyat `AGENT_PRICE_USDC` (0.10), alıcı `AGENT_PAY_TO` → `PLATFORM_ADDRESS` → deploy edilen platform. Ajan raporları ve ödeme kaydı state'te (`agentRuns`, kullanıcı başına son 50; nonce istemciye dönmez).
- Dengeleme planı kuralı (2026-12-12 düzeltmesi): alımlar yalnız USDC hedefinin üstündeki nakitle yapılır; net USDC hedefin altındaysa (örneğin borç yüzünden) plan cüzdandaki nakdi hisseye çevirmez.
- Cüzdan görünümü (WALLET-01, 2026-12-12): salt-okur, her modda Base mainnet okur (`BASE_RPC_URL`). Fiyat: her hisse için Chainlink NAV feed'i (`src/lib/assets.ts` `navFeed`, Coinbase `nav-feeds` API'sinden, zincirde doğrulandı; değer = hisse fiyatı × çarpan, ham token başına). 4 günden eski NAV bayat sayılır ve planda o hisse işlem görmez. WETH için Chainlink ETH/USD. Protokol adresleri `src/lib/defi-contracts.ts`, havuz/piyasa listesi `src/lib/defi-registry.ts` (script ile üretilir). Dengeleme yalnızca plandır: hedef = satın alınan sürüm + policy uyarlaması (validator'dan geçer); yalnızca cüzdan bakiyesi alınıp satılır, havuz/lending maruziyete dahil ama taşınmaz, $1 altı işlemler atlanır, nakit yetmezse alımlar orantılı küçültülür.
- İzinli varlıklar (2026-12-06): USDC + Coinbase'in Base tokenized stock listesi (base.org/stocks): NVDAc, AAPLc, MSFTc, METAc, GOOGLc, AMZNc, TSLAc, MSTRc, SNDKc, SPCXc. Base mainnet B20 adresleri `src/lib/assets.ts` içinde, onchain doğrulandı (8 decimals). Testnet karşılığı yok; paper fiyatları simüle. Yeni token yalnızca listenin sonuna eklenir.
- Örnek fiyatlar: 0.01–5 USDC; bu aralık belgede örnektir, henüz zorunlu kontrat limiti değildir.
- Referans demo: 0.50 USDC → 0.425 creator / 0.05 platform / 0.025 reward pool.
- Gas ve DEX masrafları copy fee'den ayrıdır.
- Platform ve reward payları aşağı yuvarlanır; kalan tüm base units creator'a gider. Toplam korunumu test edilir.
- Aynı kullanıcı aynı sürüm için ikinci kez ödeme yapamaz. Yeni sürüm ayrıca satın alınır. Beklenen fiyat kontrata gönderilir; fiyat değişirse işlem reddedilir.

## Teknik yönelim
- Frontend: Next.js, TypeScript, Tailwind CSS, shadcn/ui, wagmi/viem.
- Contracts: Solidity 0.8.30, OpenZeppelin, Hardhat 3 + viem/Node test runner; StrategyRegistry ve StrategyMarketplace.
- Backend: Next.js TypeScript Route Handlers, Node.js 24 yerleşik SQLite. Kullanıcının 2026-10-31 talimatıyla PostgreSQL kaldırıldı ve Foundry yerine Hardhat seçildi.
- Agent: LLM önerisi + deterministik Policy Validator.
- Validator: allocation toplamı %100, izinli token, minimum USDC, varlık yoğunlaşması ve risk kuralları.
- Ücretli ayrıntılar backend erişim kontrolüyle sunulur; onchain hash/erişim kanıtı tutulur.
- Giriş: EOA cüzdan imzası, 5 dakikalık tek kullanımlık challenge ve 24 saatlik HttpOnly oturum cookie'si; veritabanında cookie'nin yalnız SHA-256 özeti durur. Demo giriş testnet modunda kapalıdır.
- SQLite demo/testnet verileri ayrı dosyalarda tutulur. Tek Node instance ve kalıcı özel disk hedeflenir; serverless/geçici dosya sistemi desteklenmez.
- AI: opsiyonel sunucu HTTP adapter'ı. Anahtar/endpoint olmadan deterministik demo taslağı; kişiselleştirme policy kurallarıyla yapılır. Canlı LLM doğrulaması henüz yapılmadı.
- Paper değerleme: deterministik simüle fiyat beslemesi, token birimleri ve USDC 6 ondalıklı integer. Rebalance eşiği 500 bps (5 puan) sapma; rebalance yalnızca açık kullanıcı onayıyla, paper olarak ve ücretsiz modellenir.
- Sürüm numaraları zincirde belirlenir; backend, içerik hash'ini zincirdeki kaydı olmayan ilk sürümle eşleştirir. Numaralarda boşluk olabilir (içeriği kaybolan sürüm listelenmez).
- Emekli sürüm: `retireVersion` tek yönlüdür, yalnızca creator çağırır; yeni satın almaları engeller, mevcut erişimleri korur. Marketplace yalnızca `isPurchasable` sürümleri satar.
- Yayın kurtarma: içerik yalnızca zincirdeki `metadataHash` ve `versionHash` ile eşleşirse kaydedilir. `metadataHash` = keccak256(JSON {name, description, category, risk}, kırpılmış).
- Testnet RPC varsayılanı: `https://sepolia.base.org`.
- Ağ modları (2026-12-12): `APP_MODE` = `demo` | `testnet` | `mainnet`; ağ bilgileri tek yerde `src/lib/network.ts`. Production varsayılanı `testnet`; mainnet yalnızca açık `APP_MODE=mainnet` ile. Her modun verisi ayrıdır.
- Base mainnet (8453) resmi Circle USDC: `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` (Circle listesi ve zincirde symbol/decimals, 2026-12-12). Mainnet RPC varsayılanı `https://mainnet.base.org` (`BASE_RPC_URL`).
- Mainnet deploy kuralları: `DEPLOY_NETWORK=base-mainnet`, `CONFIRM_MAINNET_DEPLOY=yes`, zorunlu `ADMIN_ADDRESS` (Safe önerilir), platform/reward pool deployer olamaz, 20 sn iptal penceresi, 5 blok onayı, `deployments/base-mainnet.json` üzerine yazılmaz.
- Base mainnet deploy (2026-12-12, kayıt `deployments/base-mainnet.json`): StrategyRegistry `0x7799a57f0483183312c61e7d9e8734d9d5de7bd3` (blok 69551314), StrategyMarketplace `0xd4fddb260a000c317fea2f8f3d758ba07b8a8aba` (blok 69551326). Deployer `0xD4975A2FE4Fb5B7773cE6b037032f20931Af1116` (admin rolü yok), admin ve reward pool `0x04220478A827E2E8E5d7229C81E033F24E7310e7` (EOA), platform `0xf0E1D5A1Aa4DdA4E24115831f887a95064d8cF8A`. Kontrat kodu değişirse yeniden deploy ve adres güncellemesi gerekir.
- Base Sepolia deploy (2026-12-05, kayıt `deployments/base-sepolia.json`): StrategyRegistry `0x9d646d474ba0d1bf03e61453898c160b7f9e3e90` (blok 67880263), StrategyMarketplace `0xeb6976fb3a3bbb4f3acae20617f6e5610ac0cd39` (blok 67880271). Deployer/admin ve reward pool `0xD4975A2FE4Fb5B7773cE6b037032f20931Af1116`, platform `0xf0E1D5A1Aa4DdA4E24115831f887a95064d8cF8A`. Kontrat kodu değişirse yeniden deploy ve adres güncellemesi gerekir.
- Deploy kuralları: önce salt-okur ön kontrol; Base Sepolia deploy'u `CONFIRM_TESTNET_DEPLOY=yes` ister, iki blok onayı bekler, mevcut `deployments/base-sepolia.json` kaydının üzerine yazmaz. Platform ve reward pool adresleri farklı ve sıfırdan farklı olmalı. `REGISTRY_DEPLOY_BLOCK` gerçek deploy bloğundan sonra olamaz.
- Base Builder Code (2026-12-12): `bc_av22jpw6`. Uygulamanın gönderdiği her işlemin calldata'sına ERC-8021 data suffix'i `0x62635f617632326a7077360b0080218021802180218021802180218021` eklenir (`src/lib/chain.ts` → `BUILDER_DATA_SUFFIX`, `workspace.tsx` `write()`). x402 ödemesi zincir dışı imza olduğundan (facilitator settle eder) suffix taşımaz; deploy script'leri de taşımaz.
- Dilim (sleeve) modeli (2026-12-23, `src/lib/sleeves.ts`): kopyalanan strateji cüzdandaki belirli token birimlerine bağlanır. Strateji başına tek dilim; bir birim en fazla bir dilimde; en az 10 USDC değer; yalnızca serbest cüzdan bakiyesi (havuz/lending hariç). Zincir bakiyesi esastır: eksilirse dilimler orantılı küçülür, kayıt okuma sırasında değişmez. Kayıt sunucudadır, zincirde değildir; token hareketi yoktur. Eski `strategies/:id/wallet-plan` uç noktası kaldırıldı.
