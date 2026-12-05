# PAPER-01 paper değerleme ve rebalance — 2026-12-05

## Değişiklik
- `src/lib/paper.ts`: simüle fiyat beslemesi, integer holdings, değerleme, drawdown, sapma ve rebalance.
- `src/app/api/[...path]/route.ts`: `valuation` alanı, `POST portfolios/:id/rebalance`, demo-only `POST paper/advance`.
- `src/components/workspace.tsx`: My Portfolio kartı ve demo simülasyon saati.
- Testler: `tests/paper.test.ts` (yeni), `tests/api.test.ts` (genişletildi).

## Kontroller
| Komut | Sonuç |
|---|---|
| `npm test` | Başarılı: 8 uygulama testi + 1 Hardhat kontrat testi |
| `npm run typecheck` | Başarılı |
| `npx next build` | Başarılı. Build çıktısı kullanılan Next.js sürümü için bilinen bir güvenlik açığı uyarısı verdi; yükseltme yapılmadı. |

Test kapsamı: fiyatların deterministik ve pozitif olması, USDC'nin sabit kalması, açılış alımında her base unit'in korunması, getiri/drawdown hesabı, eşik altında rebalance reddi (409), sahibi olmayan kullanıcıya 404, onaysız istek 400, eski `expectedDay` ile 409, rebalance sonrası değerin korunması ve sapmanın sıfıra yakın olması, testnet modunda saat ilerletmenin kapalı olması.

## Uygulama içi tarayıcı
- İzole QA veritabanı (scratchpad) ile `next dev` port 3100; kullanıcının `.data` dosyaları değiştirilmedi.
- Demo copier: AI Momentum Core v1 satın alındı, Balanced politika ile 1000 USDC paper portföy açıldı (0 gün, değer 1000 USDC).
- +90 gün: 1,020.02 USDC, +%2.00, max drawdown -%4.25, sapma %1.97 (öneri yok).
- +270 gün: 1,242.66 USDC, +%24.26, max drawdown -%6.43, sapma %7.43 → öneri: Sat NVDAc ≈ 92.42, Al MSFTc ≈ 10.53 USDC.
- "Onaylıyorum, uygula" sonrası değer 1,242.66 USDC'de kaldı; ağırlıklar 33.75/39.99/26.24 (hedef 33.75/40/26.25).
- Konsol hatası yok. 375px mobilde `scrollWidth` 375 (taşma yok). Tarih satırının kırılması düzeltildi; düzeltme sonrası mobil ekran tekrar görüntülenmedi.
- Görseller: `2026-12-05-paper-rebalance-proposal.jpg`, `2026-12-05-paper-mobile.jpg`.

## Sınırlar
- Fiyatlar simülasyondur; gerçek piyasa verisi, canlı getiri veya likidite iddiası değildir (PRICE-01 açık).
- Gas/DEX ücretleri ve slippage modellenmez. Demo saati demo veritabanında ortaktır.
