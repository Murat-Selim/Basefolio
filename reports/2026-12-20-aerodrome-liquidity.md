# 2026-12-20 — Aerodrome router ve hisse likiditesi (salt-okur)

Amaç: "dilim modeli + tek onayla swap" fikrinin Base mainnet'te uygulanabilir olup olmadığını görmek. İşlem gönderilmedi.
Komut: `npx tsx scripts/liquidity-check.ts` (Base mainnet blok 73038985, 2026-12-20 Cumartesi; ABD piyasası kapalı, NAV son kapanış değeri).

## Router'lar
Kaynak: github.com/aerodrome-finance/contracts ve /slipstream README dağıtım tabloları. Hepsinin zincirde kodu var.
- v2 Router `0xcF77a3Ba9A5CA399B7c97c74d54e5b1Beb874E43`
- Slipstream SwapRouter: CL1 `0xBE6D8f0d…18a5`, CL2 `0xcbBb8035…Ce0D`, CL3 `0x698Cb2b6…A92F`. Üçünde de `multicall(bytes[])` çalışıyor.
- Aerodrome'un resmi README'lerinde "Universal Router" yok.
- Bütün kullanılabilir hisse/USDC havuzları CL3 fabrikasında. Yani tüm satış ve alımlar CL3 SwapRouter'ına tek `multicall` işlemi olarak gönderilebilir; satışlardan gelen USDC aynı işlemdeki alımlarda kullanılabilir. Bu her cüzdanda çalışır (EIP-5792 gerekmez); router için token izni bir kez verilir.

## Likidite (NAV'a göre alınan değer; negatif = maliyet)
| Hisse | Havuz | Al $100 | Al $1k | Al $10k | Sat $100 | Sat $1k | Sat $10k |
|---|---|---|---|---|---|---|---|
| AAPLc | CL3 ts10 | -0.48% | -0.99% | -75% | +0.26% | -0.26% | -3.4% |
| METAc | CL3 ts10 | -0.43% | -1.18% | -50% | +0.16% | -0.86% | -59% |
| SPCXc | CL3 ts10 | -1.05% | -1.91% | -6.5% | +0.76% | -0.13% | -60% |
| GOOGLc | CL3 ts10 | -1.31% | -5.2% | -13% | +0.36% | -3.3% | -76% |
| MSTRc | CL3 ts10 | -2.05% | -6.9% | -54% | +0.82% | -4.2% | -82% |
| MSFTc | CL3 ts10 | -2.07% | -9.0% | -80% | -1.63% | -80% | -98% |
| TSLAc | CL3 ts10 | +0.08% | -19% | -92% | -0.69% | -3.0% | -6.6% |
| AMZNc | CL3 ts10 | -0.85% | -40% | -94% | -1.07% | -9.4% | -91% |
| NVDAc | CL3 ts10 | -2.65% | -22% | -28% | -29% | -92% | -99% |
| SNDKc | CL3 ts10 | -18% | -21% | -82% | -75% | -98% | -99.8% |

v2 havuzları (AAPLc, NVDAc, SPCXc) ve NVDAc ts200 havuzu boş veya kullanılamaz.

## Sonuç
- Teknik yol var: CL3 SwapRouter + `multicall`, her cüzdanda tek işlem.
- Likidite çok sığ. Hisse başına yaklaşık $100 sorunsuz; AAPLc/METAc/SPCXc'de ~$1k kabul edilebilir; diğerlerinde $1k bile %5–40 kayıp. $10k neredeyse hiçbir hissede mümkün değil. NVDAc ve SNDKc havuz fiyatı NAV'dan kopuk.
- Bu yüzden swap yürütme, her işlem için NAV'a göre fiyat etkisi sınırı (ör. %1–2) koymalı, sınırı aşan işlemleri küçültmeli veya atlamalı ve kullanıcıya göstermeli.
- Doğrulanmadı: DEX dışı yollar (Coinbase uygulaması üzerinden mint/redeem, aggregator'ların başka kaynakları) ve piyasa açıkken fiyatlar. Ölçüm hafta sonu yapıldı; hafta içi tekrar edilmeli.
