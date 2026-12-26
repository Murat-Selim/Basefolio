# Basefolio - AI Stock Strategy Marketplace

> **Create → Publish → Copy → Earn**  
> Base üzerinde tokenized stock stratejileri oluşturma, kişiselleştirilmiş kopyalama ve USDC tabanlı creator ekonomisi.

## 0. Kapsam kararı — 2026-12-26 (kullanıcı)

**Bu bölüm aşağıdaki maddelerle çelişirse geçerlidir.** Aşağısı ilk MVP'nin kaydıdır.

- Ürün artık Base'deki tokenized hisseler için cüzdan asistanıdır: **Bağlan → Gör → Hedef seç → Takip et**.
- Kaldırıldı: strateji marketplace'i, ücretli kopya, Creator Dashboard, paper portföyler, dilimler (sleeve). Pro abonelik yapılmayacak.
- Ekranlar: Discover, My wallet, My target. Kullanıcı başına tek hedef; paylaşım linkle ve ücretsizdir.
- Gelir: yalnızca ajan raporu başına ücret (x402).
- Değişmeyenler: AI yalnızca önerir, Policy Validator zorunludur, işlem yapılmaz, sahte getiri gösterilmez.

---

## 1. Ürün Vizyonu

Basefolio, kullanıcıların tokenized stock portföy stratejileri oluşturup paylaşabildiği; diğer kullanıcıların bu stratejileri creator tarafından belirlenen USDC ücreti karşılığında kopyalayabildiği bir AI destekli marketplace'tir.

**Temel fark:** Klasik copy trading'de işlemler birebir taklit edilir. Basefolio'da satın alınan strateji, kullanıcının risk tercihleri ve limitlerine göre AI tarafından uyarlanır. **Fonlar kullanıcının kendi cüzdanında kalır.**

### Temel roller
- **Creator:** Strateji oluşturur, fiyat belirler, yayımlar ve kopyalama gelirini alır.
- **Copier:** Strateji satın alır, AI önerisini inceler ve portföy işlemlerini onaylar.
- **Platform:** Marketplace, doğrulama, sıralama, ödeme bölüştürme ve ödül altyapısını işletir.

## 2. MVP Özellikleri

### A. AI Portfolio Builder
Kullanıcı doğal dille amaç belirtir:

> "Orta riskli teknoloji portföyü oluştur. En az %30 USDC tut, tek hisse en fazla %40 olsun."

Agent, izinli varlık listesi içinden hedef ağırlıklar ve açıklama üretir. Örnek: **%30 USDC / %30 NVDAc / %25 AAPLc / %15 MSFTc**.

- Risk profili: Conservative / Balanced / Growth
- Allocation toplamı tam %100
- Minimum USDC, maksimum varlık yoğunlaşması ve izinli token denetimi
- Kullanıcının açık onayı olmadan swap yapılmaz
- İlk sürümde gerçek fiyat ve likidite uygun değilse **paper portfolio** kullanılır

### B. Strategy Marketplace
Creator aşağıdaki alanlarla strateji yayımlar:
- Ad, kısa açıklama, kategori, risk düzeyi
- Başlangıç allocation'ı, rebalance kuralları ve sürüm numarası
- Kopyalama fiyatı (örnek: 0.01–5 USDC; creator belirler)
- Public preview: risk, varlık kategorileri, doğrulanmış performans ve max drawdown
- Paid details: kesin ağırlıklar ve strateji kuralları (erişim satın alma sonrası)

Marketplace filtreleri: **Low Risk, Balanced, Growth, Most Copied, Best Risk-adjusted**.

### C. USDC Paid Copy + Revenue Split
Kullanıcı **Copy** butonuna basar, ücret ve risk uyarısını görür, cüzdanından ödeme onaylar. Akıllı sözleşme ücreti dağıtır ve erişim hakkını kaydeder.

**Örnek: 1 USDC copy fee**

| Alıcı | Pay | USDC |
|---|---:|---:|
| Creator | %85 | 0.85 |
| Platform | %10 | 0.10 |
| Reward Pool | %5 | 0.05 |

- Creator ücreti değiştirilebilir; yeni fiyat yalnızca yeni satın almalara uygulanır.
- Satın alma, stratejinin **belirli bir sürümüne** erişim sağlar.
- Ödeme ile erişim aynı işlemde (atomic) tamamlanmalıdır.
- USDC decimal hesapları doğru yapılmalı, ücretler integer base units ile işlenmelidir.
- `SafeERC20`, `ReentrancyGuard`, rol bazlı yönetim, event'ler ve testler kullanılmalıdır.
- Swap gas/DEX masrafları **copy fee'den ayrıdır**; işlem öncesi gösterilir.

### D. AI Personalized Copy
Satın alan kullanıcının risk profili, USDC alt sınırı ve varlık başına limitleri doğrultusunda strateji adapte edilir.

**Creator stratejisi:** %50 NVDAc / %30 MSFTc / %20 USDC  
**Conservative copier önerisi:** %25 NVDAc / %20 MSFTc / %55 USDC

Agent uyarlamanın nedenini açıklar. **Policy Validator** tahsis toplamını, token izinlerini, kullanıcı limitlerini ve risk kurallarını doğrular. Kullanıcı onayından sonra işlemler gerçekleştirilebilir; MVP'de paper execution yeterlidir.

### E. Strategy Reputation Score
Sıralama sadece getiriye göre yapılmaz:
- Risk-adjusted return
- Maximum drawdown
- Performans geçmişi uzunluğu
- Net getiri (işlem maliyetleri sonrası)
- Aktif ve gerçek kopyalama sayısı

**Önlem:** Geçmiş getiri gelecekteki başarıyı garanti etmez. Creator'ın kendi beyanı yerine doğrulanabilir geçmiş kullanılmalı; kısa ömürlü stratejiler ve sahte kopyalamalar öne çıkarılmamalıdır.

## 3. Sonraki Sürüm: Portfolio Arena & Reward Box

İlk MVP'de **zorunlu değil**.

- Haftalık yarışmalar: Best Performance, Best Risk Manager, Best Creator
- USDC Reward Pool, platform gelirinin belirlenmiş payı ve sponsor katkılarıyla fonlanır
- Ödül dağıtımı açık kurallarla ve doğrulanabilir performansla yapılır
- Reward Box yalnızca kazanılmış ödülü gösteren eğlenceli bir claim deneyimidir; rastgele para ödülü/şans oyunu değildir
- Getiri garantisi veya risksiz kazanç iddiası yapılmaz

## 4. Teknik Mimari

**Network:** Base (testnet-first)  
**Frontend:** Next.js, TypeScript, Tailwind CSS, wagmi/viem  
**Contracts:** Solidity, OpenZeppelin, Hardhat 3 (kullanıcı kararı: 2026-10-31)  
**Backend:** TypeScript API, SQLite; PostgreSQL gerekmiyor (kullanıcı kararı: 2026-10-31)  
**Agent:** LLM + deterministic Policy Validator  
**Payments:** Base üzerinde doğrulanmış resmi USDC kontratı

### Smart Contracts
1. **StrategyRegistry**
   - `createStrategy(metadataHash, price, creator)`
   - `updateStrategyPrice(strategyId, newPrice)`
   - `publishVersion(strategyId, versionHash)`
   - `getStrategy(...)`
2. **StrategyMarketplace**
   - `purchaseCopy(strategyId, version)`
   - USDC tahsilatı, creator/platform/reward paylaştırma
   - Satın alınan sürüm için erişim kaydı, event yayını
3. **RewardVault (v2)**
   - Biriken USDC reward payı
   - Yetkili ve denetlenebilir hak ediş dağıtımı

**Not:** Gizli strateji detaylarını plaintext onchain tutma. Onchain yalnızca hash/erişim kanıtı bulunsun; gerçek detaylar backend'de yetki denetimiyle sunulsun. Onchain işlem geçmişinden strateji çıkarımı tamamen engellenemez.

### Agent Pipeline
`User Intent → Strategy Draft → Risk & Policy Validation → User Approval → Paper/Onchain Execution`

Paid copy akışı:
`Marketplace → USDC Purchase → Access Granted → Fetch Strategy → AI Personalization → Policy Validation → User Approval → Execution`

## 5. Ekranlar

1. **Discover:** Strateji kartları, risk skoru, net performans, copy price, filtreler
2. **Strategy Detail:** Creator, geçmiş performans, riskler, sürümler, ödeme CTA
3. **Build & Publish:** Prompt, AI önerisi, ağırlıklar, risk kuralları, fiyatlandırma
4. **My Portfolio:** Holdings, performans, drawdown uyarıları, rebalance önerileri
5. **Creator Dashboard:** Yayınlar, kopyalamalar, gelir, fiyat güncelleme
6. **My Purchases:** Satın alınan strateji sürümleri, kişiselleştirme ve uygula akışı

## 6. Demo Akışı

1. **Wallet A / Creator:** "AI-heavy balanced portfolio, min %25 USDC" yazar; strateji üretir.
2. Creator stratejiyi **0.50 USDC** fiyatla yayınlar.
3. **Wallet B / Copier:** Marketplace'te stratejiyi bulur ve 0.50 USDC öder.
4. Sözleşme **0.425 creator / 0.05 platform / 0.025 reward pool** USDC dağıtır.
5. Wallet B için agent stratejiyi daha konservatif bir dağılıma uyarlar.
6. Policy Validator onay verir, kullanıcı paper portfolio oluşturur.
7. UI işlem hash'ini, satın alınan sürümü ve creator gelirini gösterir.

## 7. MVP Kabul Kriterleri

- [ ] Creator AI veya manuel yolla strateji oluşturabiliyor.
- [ ] Creator stratejiyi fiyatla yayınlayabiliyor ve yeni sürüm çıkarabiliyor.
- [ ] İki ayrı wallet ile gerçek **testnet USDC** ödeme akışı çalışıyor.
- [ ] Payment split zincir üzerinde doğrulanıyor; erişim ödemeyle birlikte veriliyor.
- [ ] Copier satın aldığı sürümü görebiliyor.
- [ ] AI stratejiyi copier risk limitlerine göre uyarlıyor.
- [ ] Deterministik validator geçersiz allocation'ı reddediyor.
- [ ] Kullanıcı onayı olmadan trade yapılmıyor.
- [ ] Strateji kartlarında doğrulanmış/örnek performans açıkça ayrılıyor.
- [ ] Kontrat testleri: çift ödeme, yanlış sürüm, decimal, fee split, reentrancy ve yetki kontrolü.

## 8. MVP Dışı

Leverage, perpetuals, cross-chain, otomatik izinsiz trading, gerçek zamanlı çoklu piyasa tahmini, yield farming, tokenized portfolio share, rastgele ödül/lottery ve gelişmiş sosyal ağ.

## 9. Güvenlik ve Uyumluluk

- Tokenized stock'ların erişilebilirliği, ekonomik/hukuki hakları, ülke ve kullanıcı uygunluğu ihraççıya göre değişir.
- Strateji satışı ve kişiselleştirilmiş portföy önerileri bazı ülkelerde yatırım danışmanlığı/lisans konularını tetikleyebilir: gerçek para lansmanından önce hukuk/uyum incelemesi gerekir.
- Önce **paper stock portfolios + Base testnet USDC settlement** ile prototip oluştur.
- Gerçek varlığa geçmeden kontrat adresi, DEX likiditesi, oracle, fiyat tazeliği ve işlem maliyeti doğrulaması yap.
- Başarı, kâr veya ödül garantisi verme.

## 10. Build Talimatı (AI Coding Agent / Base App Builder)

> Build **Basefolio**, a polished, testnet-first AI-powered tokenized-stock strategy marketplace on Base. Prioritize a functioning end-to-end creator-to-copier USDC payment flow over complicated trading integrations. Implement StrategyRegistry, StrategyMarketplace, 85/10/5 atomic USDC splits, wallet connections, versioned strategy access, AI strategy builder, deterministic risk-policy validation, personalized copy suggestions, paper portfolio execution, marketplace browsing, creator revenue dashboard, and clear transaction status. Keep tokenized stock examples simulated until verified issuer assets and compliant execution are available. Never let the AI move user funds without explicit approval. Add automated contract tests, deployment scripts, `.env.example`, seed demo strategies, and README setup/demo instructions. Do not fabricate live returns, token liquidity, or guaranteed rewards.

---

**Ürünün vaadi:** *Create strategies. Share intelligence. Earn from expertise.*
