# 2026-12-06 — ASSET-01: Base tokenized stock listesi

## İstek
Stratejiler yalnızca 4 varlıkla (USDC, NVDAc, AAPLc, MSFTc) sınırlı kalmasın; Base üzerindeki farklı hisselerden seçilebilsin.

## Kaynak ve doğrulama
- https://www.base.org/stocks "Listings" tablosu: Coinbase'in Base üzerinde ihraç ettiği 10 tokenized stock. Sayfa, listede olmayan bir tokenın Coinbase tarafından ihraç edilmediğini belirtiyor.
- https://docs.base.org/specifications/b20/tokenized-stocks-on-base: tokenlar B20 native precompile; fiyat için Chainlink NAV feed'leri; liste API'si `https://api.coinbase.com/v1/tokenized-stocks`.
- Her adreste Base mainnet'te `symbol`, `name`, `decimals` okundu (salt-okur RPC, `mainnet.base.org`):

| Ticker | Şirket | Base mainnet adresi | Decimals |
|---|---|---|---|
| NVDAc | NVIDIA Corporation | `0xb20000000000000000000078ee7ce2fE4908108C` | 8 |
| AAPLc | Apple Inc. | `0xb200000000000000000000C2e324d24d7eEcd1fb` | 8 |
| MSFTc | Microsoft Corporation | `0xB200000000000000000000Ab99cFa739E253872B` | 8 |
| METAc | Meta Platforms Inc. | `0xb2000000000000000000008bC8786B856E61707C` | 8 |
| GOOGLc | Alphabet Inc. | `0xb2000000000000000000002D0BA3164cc74f58B7` | 8 |
| AMZNc | Amazon.com Inc. | `0xb200000000000000000000d9192b6B456483C2E8` | 8 |
| TSLAc | Tesla Inc. | `0xb2000000000000000000001e800a7f5189430cD0` | 8 |
| MSTRc | Strategy Inc. | `0xb2000000000000000000004884b426556b92883d` | 8 |
| SNDKc | Sandisk Corporation | `0xb200000000000000000000397293Cb8cda9a10c5` | 8 |
| SPCXc | Space Exploration Technologies Corp. | `0xb2000000000000000000007b9fcbd005511aCBd5` | 8 |

## Değişiklikler
- `src/lib/assets.ts`: liste, mainnet adresleri, kaynak notu.
- `src/lib/domain.ts`: `TOKENS` 11 varlık; allocation en fazla 11 kayıt.
- `src/lib/paper.ts`: 7 yeni token için simüle başlangıç seviyesi, oynaklık ve drift. Bunlar piyasa fiyatı değildir. Mevcut 3 hissenin değerleri değişmedi.
- API: AI adapter'ına giden `allowedTokens` = `TOKENS`.
- Build ekranı: hisse ekle/çıkar, şirket adları, kaynak açıklaması, yeni renkler.

## Doğrulama
- `npm run typecheck` geçti; `npm run test:app` 12/12 geçti (yeni varlık testi dahil).
- Uygulama içi tarayıcıda testnet modunda Build ekranı: TSLAc eklendi, AAPLc çıkarıldı, toplam %100; konsol hatası yok. Görsel: `reports/2026-12-06-base-stocks-build.jpg`.

## Sınırlar
- Bu tokenların Base Sepolia sürümü yok. Basefolio onlarla işlem yapmaz; paper fiyatları simüle.
- Coinbase bu tokenları yalnızca uygun ABD dışı ülkelerde sunar.
- %0 ağırlıklı satırlar yayımlanan sürüme dahil edilir (kullanıcı çıkarmazsa).
- Demo seed stratejileri ilk 3 hisseyi kullanmaya devam ediyor.
- Gerçek fiyat (Chainlink NAV feed) entegrasyonu PRICE-01'de, kullanıcı kararıyla.
