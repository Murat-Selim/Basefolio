# 2026-12-05 — DEPLOY-01 testnet deploy hazırlığı

## Kapsam
Base Sepolia deploy'u için araçlar ve güvenlik kontrolleri. **Base Sepolia'ya bağlanılmadı, işlem gönderilmedi, test ETH harcanmadı.** Tüm prova yerel Hardhat zincirinde (chain id 31337) yapıldı.

## Değişiklikler
- `scripts/deploy-lib.ts`
  - `preflight`: ağ kimliği; resmi USDC adresinde kontrat, 6 decimals ve `USDC` sembolü; platform/reward adresleri geçerli, sıfır değil ve birbirinden farklı (deployer ile aynıysa uyarı); iki deploy için gas tahmini ×2 ile bakiye kontrolü. İşlem göndermez.
  - `deployPair`: Registry, sonra Marketplace; ağa göre onay sayısı (Base Sepolia 2).
  - `checkDeployment`: kontrat kodu; Marketplace'in USDC, registry, platform ve reward pool bağlantıları; paused durumu; admin rolü; `REGISTRY_DEPLOY_BLOCK` doğruluğu. Geç blok hata (kurtarma taraması eski yayınları kaçırır), erken blok uyarıdır.
  - Base Sepolia USDC adresi koddan gelir (`src/lib/chain.ts`), ortam değişkeninden alınmaz.
- `scripts/cli-env.ts`, `scripts/preflight.ts`, `scripts/deploy.ts`, `scripts/check-deployment.ts`
- npm komutları: `contracts:preflight`, `contracts:deploy`, `contracts:check` (`.env.local` yoksa da çalışır).
- `deploy.ts` korumaları: `CONFIRM_TESTNET_DEPLOY=yes` olmadan Base Sepolia'da çalışmaz; ön kontrol hatasında işlem göndermez; `deployments/base-sepolia.json` varsa yeniden deploy etmez. Sonuç kaydı ve `.env.local` satırlarını yazdırır.
- `DEPLOY_NETWORK=local`: aynı akışın yerel provası (MockUSDC ile). `deployments/local.json` git dışında.
- README deploy bölümü, `.env.example`, backlog, backlog-log, notes, const güncellendi. README'deki eski "kurtarma arayüzü yok" cümlesi düzeltildi. Önceki QA'dan kalan yanlış adlı veri klasörü silindi.

## Doğrulama (gerçekten çalıştırılanlar)
- `tests/deploy.test.ts` (2 test, süreç içi Hardhat):
  - alıcı adresi kuralları
  - yanlış ağ, 18 decimals token, EOA'yı USDC sanma, yetersiz bakiye, aynı alıcı reddi
  - ön kontrolün işlem göndermediği
  - deploy sonrası temiz doğrulama
  - geç deploy bloğu hatası, erken blok uyarısı
  - ters alıcılar, yer değiştirmiş registry/marketplace, yanlış USDC, yanlış admin
- `npm test`: 11 uygulama testi + 1 kontrat testi geçti. `npm run typecheck` başarılı; `scripts/` ve yeni test ayrıca `tsc --strict` ile kontrol edildi.
- CLI provası (`npm run contracts:node` üzerinde, herkese açık Hardhat test anahtarıyla):
  - preflight: bakiye 10000 ETH, tahmini maliyet 0.0138 ETH (2x), tüm kontroller geçti
  - deploy: MockUSDC, registry (blok 2), marketplace (blok 3), deploy sonrası doğrulama geçti, kayıt yazıldı
  - check: doğru blokla geçti; `REGISTRY_DEPLOY_BLOCK=3` ve yanlış platform adresi hata verdi
  - onaysız Base Sepolia deploy'u ve hatalı private key ağa bağlanmadan reddedildi
  - Düğüm ve prova kaydı sonra kaldırıldı.

## Denenmeyenler
- Gerçek Base Sepolia RPC'si (gas fiyatı, onay süresi, geçmiş blok sorgusu). Public RPC geçmiş `getCode` sorgusunu vermezse `contracts:check` bunu uyarı olarak bildirir.
- Next.js `next build` bu turda yeniden çalıştırılmadı (uygulama kodu değişmedi).

## Gerçek deploy için kullanıcıdan gerekenler
1. Yalnızca test için ayrılmış bir deployer cüzdanı ve Base Sepolia test ETH'si.
2. Birbirinden farklı platform ve reward pool adresleri.
3. E2E-01 için iki ayrı test cüzdanı ve Circle faucet'ten test USDC.
4. `npm run contracts:preflight`, sonra açık onayla `$env:CONFIRM_TESTNET_DEPLOY="yes"; npm run contracts:deploy`, sonra `.env.local` güncellemesi ve `npm run contracts:check`.

## Ek: Base Sepolia deploy (aynı gün)
- Ön kontrol geçti (bakiye 0.0003 ETH, tahmini maliyet 2x payla ~0.0000182 ETH). Uyarı: reward pool adresi deployer ile aynı.
- StrategyRegistry `0x9d646d474ba0d1bf03e61453898c160b7f9e3e90`, blok 67880263, tx `0x9a1fc6141a242413085f88e5bc1f094812dc2052a77ed4449fac9d778f706706`.
- StrategyMarketplace `0xeb6976fb3a3bbb4f3acae20617f6e5610ac0cd39`, blok 67880271, tx `0x5e7b77c49ef62c57633497fe48940f5f46737f566c5872d2bab03109c4a615d7`.
- USDC `0x036CbD53842c5426634e7929541eC2318f3dCF7e`, platform `0xf0E1D5A1Aa4DdA4E24115831f887a95064d8cF8A`, reward pool/admin `0xD4975A2FE4Fb5B7773cE6b037032f20931Af1116`.
- Deploy sonrası doğrulama ve `npm run contracts:check` geçti.
- Uygulama testnet modunda bu adreslerle çalıştırılmadı; cüzdanla yayın ve satın alma (E2E-01) yapılmadı.
