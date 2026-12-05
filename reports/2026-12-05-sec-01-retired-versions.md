# SEC-01 emekliye ayrılmış sürümler — 2026-12-05

## Risk
Zincirde `publishVersion` ile yayımlanıp içeriği Basefolio'ya hiç ulaşmayan bir sürüm, Basefolio'da listelenmese de `purchaseCopy` ile doğrudan satın alınabiliyordu. Alıcı ödeme yapıp içerik alamazdı.

## Çözüm
- `StrategyRegistry.retireVersion(id, version)`: yalnızca creator, tek yönlü, `VersionRetired` event'i.
- `StrategyRegistry.isPurchasable(id, version)`: hash var ve emekli değil.
- `StrategyMarketplace.purchaseCopy`: `isPurchasable` değilse `InvalidVersion`.
- Backend emekli sürümleri kaydetmez; kurtarma raporu emekli sürümleri eksik saymaz.
- Creator Dashboard kurtarma panelinde eksik sürüm başına onaylı "satıştan kaldır" butonu.

## Kontroller
| Komut | Sonuç |
|---|---|
| `npm run test:contracts` | Başarılı; emekli sürüm durumları eklendi |
| `npm test` | Başarılı: 9 uygulama + 1 kontrat testi |
| `npm run typecheck` / `next build` | Başarılı |

Tarayıcı: Yerel Hardhat zinciri + testnet modunda, kaydı eksik v2 için uyarı ve "v2 sürümünü satıştan kaldır" butonu görüldü (`2026-12-05-retire-version.jpg`). Butonun cüzdanla tetiklenmesi tarayıcıda denenmedi; aynı zincir çağrısı entegrasyon testinde doğrulandı.

## Kalan sınırlar
- Creator emekliye ayırmazsa veya kötü niyetle içeriksiz sürüm yayımlarsa sürüm kontrattan satın alınabilir. Offchain içeriğin teslimi kontratla tam garanti edilemez; Basefolio arayüzü yalnızca içeriği kayıtlı sürümleri sunar.
- Kayıtlı bir sürüm kontrattan doğrudan emekliye ayrılırsa Basefolio onu listelemeye devam eder; satın alma denemesi cüzdan onayından önce simülasyonda reddedilir.
- Base Sepolia'ya deploy ve gerçek cüzdanla deneme yapılmadı.
