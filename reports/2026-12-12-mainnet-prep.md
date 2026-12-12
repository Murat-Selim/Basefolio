# 2026-12-12 — MAINNET-01 kod hazırlığı

## Kapsam
Base mainnet geçişi için yalnızca kod hazırlığı. Mainnet'e işlem gönderilmedi, ETH veya USDC harcanmadı, deploy yapılmadı.

## Doğrulanan bilgiler
- Base mainnet USDC: `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`. Kaynak: https://developers.circle.com/stablecoins/usdc-contract-addresses (2026-12-12). Zincirde (`https://mainnet.base.org`, salt-okur): chain ID 8453, symbol `USDC`, name `USD Coin`, decimals 6.
- Aynı sayfada Base Sepolia adresi const.md'deki kayıtla aynı.

## Değişiklikler
- `src/lib/network.ts`: modlar (`demo`, `testnet`, `mainnet`), ağ tablosu, `appMode()`.
- `src/lib/chain.ts`, `src/lib/server/store.ts`, `src/lib/domain.ts`, `src/app/api/[...path]/route.ts`: zincir işlemleri moda göre; mainnet verisi ayrı; giriş mesajında moda göre chain ID.
- `src/components/providers.tsx`, `src/components/workspace.tsx`: iki ağ; işlem/okuma/USDC/explorer/metinler moda göre; mainnet'te gerçek ödeme uyarısı.
- `scripts/deploy-lib.ts`, `cli-env.ts`, `deploy.ts`, `preflight.ts`, `check-deployment.ts`: `base-mainnet` hedefi ve korumaları (zorunlu `ADMIN_ADDRESS`, deployer alıcı olamaz, `CONFIRM_MAINNET_DEPLOY=yes`, 20 sn iptal penceresi, 5 onay, kayıt koruması).
- `.env.example`: Alchemy anahtarlı RPC URL'si kaldırıldı, geçersiz `DEPLOY_NETWORK` değeri düzeltildi, `BASE_RPC_URL` ve `ADMIN_ADDRESS` eklendi.

## Çalıştırılan kontroller
- `npm test`: 18 uygulama testi + 1 kontrat testi geçti (yeni `tests/network.test.ts`, genişletilmiş `tests/deploy.test.ts`).
- `npm run typecheck` geçti; `scripts/*.ts` ve `tests/deploy.test.ts` ayrıca `tsc --strict` ile geçti.
- `npm run build`: ilk deneme Next.js güvenlik uyarısıyla durdu (UPG-01), ikinci deneme başarılı.

- Uygulama içi tarayıcı, `APP_MODE=mainnet` (yerel libSQL dosyası, kontrat yok): başlık "Base", rozet "Base mainnet · real USDC · paper assets", 0 strateji, konsol hatası yok. Cüzdan eklentisi olmadığı için işlem akışı denenmedi.

- CLI (işlem gönderilmedi): `DEPLOY_NETWORK=base-mainnet npm run contracts:deploy`, `CONFIRM_MAINNET_DEPLOY` olmadan durdu. Salt-okur mainnet ön kontrolü: tahmini maliyet ~0.000044 ETH (2x pay), mevcut `.env.local` deployer bakiyesi yeterli; iki beklenen hata: reward pool deployer ile aynı, `ADMIN_ADDRESS` eksik.

## Çalıştırılmayanlar
- Gerçek cüzdanla herhangi bir mainnet işlemi.

## Mainnet deploy'undan önce kalanlar
1. Testnet E2E-01: iki cüzdanla gerçek yayın ve satın alma.
2. Yeni mainnet deployer cüzdanı, birbirinden ve deployer'dan farklı platform ve reward pool adresleri, admin için Safe multisig.
3. Kontrat incelemesi (bağımsız göz).
4. Hukuki ve uyum kararı (tokenized stock bölge kısıtları, ücretli strateji satışı).
5. Git geçmişindeki Alchemy anahtarının iptali.
6. Deploy sonrası hosting: `APP_MODE=mainnet`, mainnet kontrat adresleri, `REGISTRY_DEPLOY_BLOCK`, yeniden build.

## Deploy (aynı gün, kullanıcı onayıyla)
- StrategyRegistry `0x7799a57f0483183312c61e7d9e8734d9d5de7bd3` (blok 69551314, tx `0x5a59f5f6362f11d805b667fce2370f5cac2791dd593fd51ac5f64e8e3d7a043d`).
- StrategyMarketplace `0xd4fddb260a000c317fea2f8f3d758ba07b8a8aba` (blok 69551326, tx `0xa7d6574a437e591709e4e20913771c5cb542acd7ac716cab6166dc53de0002ee`).
- Admin ve reward pool `0x04220478A827E2E8E5d7229C81E033F24E7310e7` (EOA), platform `0xf0E1D5A1Aa4DdA4E24115831f887a95064d8cF8A`, deployer `0xD4975A2FE4Fb5B7773cE6b037032f20931Af1116` (admin rolü yok).
- Kontroller: deploy sonrası doğrulama ve ayrı `contracts:check` geçti; `hasRole` zincirde okundu. Gas ~0.000009 ETH.
- Açık riskler: admin tek EOA ve reward pool ile aynı; testnet E2E-01 deploy'dan önce yapılmadı; kontrat incelemesi ve uyum kararı bekliyor.
