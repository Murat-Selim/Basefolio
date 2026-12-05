# İlk yerel build ve doğrulama — 2026-10-31

## Kapsam
Next.js 16.4.3 / React 19, TypeScript, Tailwind 4, resmi @shadcn Radix bileşenleri, wagmi/viem, Node 24 SQLite ve Hardhat 3.21.2. Kullanıcının talimatıyla PostgreSQL ve Foundry kullanılmıyor. Ganache ve doğrudan solc bağımlılığı kaldırıldı; derlemeyi Hardhat yönetiyor.

## Otomatik kontroller
| Komut | Sonuç |
|---|---|
| `npm test` | Başarılı: 5 uygulama testi + 1 kapsamlı Hardhat kontrat testi |
| `npm run contracts:compile` / Hardhat test derlemesi | StrategyRegistry, StrategyMarketplace ve test MockUSDC derlendi; Solidity 0.8.30, Shanghai |
| `npm run typecheck` | Başarılı |
| `npm run build` | Başarılı; son build içinde TypeScript de geçti |
| Yerel HTTP `/` ve `/api/bootstrap` | 200 |

Uygulama testleri; allocation toplamı/izinli token/yoğunlaşma limitleri, 60 farklı policy kombinasyonu, integer USDC ve yuvarlama, public API veri ayrımı, creator/copier izolasyonu, sürüm erişimi, fiyat güncellemesi, gelir, açık onay zorunluluğu, eşzamanlı ikinci satın alma, CSRF Origin kontrolü, imza doğrulama ve replay reddini kapsıyor.

Hardhat yerel EVM testi; %85/%10/%5 split, toplam korunumu, access kaydı, yanlış sürüm, ikinci ödeme, fiyat değişimi, creator/admin yetkileri, pause, yanlış decimals, ikinci transfer hatasında tüm ödeme/erişimin rollback olması ve token callback reentrancy reddini doğruluyor. Bu test gerçek Base Sepolia işlemi değildir.

Node v24.14.0, SQLite için `ExperimentalWarning` gösteriyor; kontroller başarılı tamamlandı. İlk sandbox test denemesi Windows `uv_os_get_passwd` erişiminde durdu; testler izinli normal kullanıcı ortamında çalıştırıldı.

## Uygulama içi tarayıcı
- Creator demo stratejisi 0.50 USDC ile yayımlandı; yeni stratejiye sahte performans atanmadı.
- Ayrı Demo Copier hesabı satın alma öncesi allocation/rules göremedi.
- Ücret bölüşümü: 0.425 creator / 0.05 platform / 0.025 reward gösterildi.
- Demo satın alma sonrasında v1 açıldı. Conservative uyarlaması: %55.01 USDC / %19.28 NVDAc / %16.07 AAPLc / %9.64 MSFTc.
- Açık onay butonuyla 1000 USDC paper portföy oluşturuldu ve My Portfolio'da görüldü.
- Creator Dashboard'da 1 kopyalama ve 0.425 USDC demo gelir görüldü.
- Low Risk filtresi yalnızca Steady Base Growth ve Capital Preservation kartlarını döndürdü.
- 390×844 mobil görünüm: tek sütun, body genişliği 375px; yatay sayfa taşması yok. Navigasyon kendi içinde yatay kaydırılabilir.
- 1440×1000 masaüstü: ilk üç kartın her biri 435px; body 1425px, sayfa taşması yok.
- Dialog başlıkları, form label'ları ve skip link erişilebilirlik ağacında mevcut. Tam ekran okuyucu/klavye denetimi yapılmadı.
- Uygulama içi tarayıcı konsolunda son kontrolde error/warn listesi boştu. Chrome'da görülen MetaMask extension session hataları uygulama içi tarayıcıda oluşmadı.

Görseller: `2026-10-31-discover.png`, `2026-10-31-mobile.png`, `2026-10-31-portfolio.png` (yerel QA çıktıları).

## Kabul sınırları ve açık işler
- E2E-01: Gerçek Base Sepolia deployment ve iki cüzdanlı USDC ödeme yapılmadı; deployment adresleri ve test fonları gerekli.
- ACCESS-01 / UI-04: Gerçek browser EOA wallet flow ve zincirden backend senkronizasyonu henüz entegrasyon ortamında doğrulanmadı.
- AI-01: HTTP adapter hazır; canlı LLM bağlı değil. Mevcut kişiselleştirme deterministik policy hesaplamasıdır.
- PAPER-01: Paper allocation ve başlangıç tutarı mevcut; canlı fiyat, getiri/drawdown ve otomatik rebalance sinyali yok.
- REP-01: Doğrulanmış performans kaynağı ve reputation hesabı yok; örnek getiriler gerçek skor olarak sunulmuyor.
- Creator yayını birden fazla zincir işlemi içerir; yarıda kalan yayının recovery arayüzü açık iş.
- SQLite snapshot repository tek kalıcı Node instance MVP'sidir; çok instance/serverless deployment doğrulanmadı.

MVP'nin tamamı kabul edilmiş sayılmaz. Mevcut sonuç, çalışan yerel demo ve test edilmiş kontrat/domain temelidir.
