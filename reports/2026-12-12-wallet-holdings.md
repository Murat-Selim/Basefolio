# 2026-12-12 — WALLET-01 cüzdan görünümü ve dengeleme planı

## Kapsam
Base mainnet'te salt-okur cüzdan görünümü ve strateji hedefine göre dengeleme planı. İşlem gönderilmez.

## Kaynaklar (hepsi zincirde doğrulandı)
- NAV feed'leri: https://api.coinbase.com/v1/tokenized-stocks/nav-feeds; `latestRoundData` ve `description` ("Coinbase NVDA" vb.), 8 decimals.
- Aerodrome: github.com/aerodrome-finance/contracts ve /slipstream README'leri; v2 PoolFactory, Voter, 3 Slipstream factory + position manager (`factory()` eşleşmesi).
- Morpho Blue `0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb`; piyasa listesi Morpho GraphQL API'sinden, her biri `idToMarketParams` ile USDC borç + hisse teminatı olarak doğrulandı (32).
- Aave V4: github.com/bgd-labs/aave-address-book `AaveV4Base.sol`; Mag-7 spoke `getReserveCount`/`getReserve` (9 reserve), USDC kasası `asset()` = USDC.
- Chainlink ETH/USD: `description()` = "ETH / USD".

## Mantık
- Net maruziyet = cüzdan + LP payı (v2 rezerv payı, Slipstream TickMath ile) + teminat + USDC arz − USDC borç.
- Plan: toplam değer × hedef ağırlık; satış yalnızca cüzdandaki serbest bakiyeden; alım cüzdan USDC'si + satış geliriyle, yetmezse orantılı küçültülür; $1 altı atlanır; NAV'ı 4 günden eski hisse işlem görmez; WETH plan dışı.
- Hedef: satın alınan sürüm + kullanıcının policy'si (`personalize` + `validateAllocation`).

## Kontroller
- `tests/wallet.test.ts` (5 test) ve tüm paket: 22 uygulama + 1 kontrat testi geçti. Typecheck, script `tsc --strict`, `next build` (ikinci denemede) başarılı.
- Gerçek mainnet okumaları (herkese açık adresler): Morpho teminat/borç/HF, Aave V4 teminat/borç/HF, Slipstream pozisyonları, cüzdan bakiyeleri. CL miktarı SugarHelper ile birebir.
- Tarayıcı: mainnet modunda cüzdan kartı ve boş durum; konsol hatası yok.

## Çalıştırılmayanlar
- Dolu cüzdan görünümü ve plan paneli tarayıcıda görülmedi (pozisyonlu cüzdanın anahtarı yok).
- Gauge'da stake edilmiş gerçek bir Slipstream pozisyonu ve gauge'lu v2 havuzu gerçek veriyle denenmedi (sahte okuyucuyla test edildi).

## Açık
- WALLET-02: planı cüzdan onaylı takasla uygulama.
- Coinbase listesi 100+ hisseye çıktı; Basefolio 10 hisseyle sınırlı.
- Uyum: tokenized stock ve Morpho piyasaları ABD dışı kişilere yönelik.
