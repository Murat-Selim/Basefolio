import type { State } from "./domain";
import { versionHash } from "./hash";
export function seedState(demo = true): State {
  const names = ["Steady Base Growth", "AI Momentum Core", "Balanced Tech Basket", "Capital Preservation", "Next Wave Technology", "Quality Compounders"];
  const risks = ["Conservative", "Growth", "Balanced", "Conservative", "Growth", "Balanced"] as const;
  const creators = ["murat.base", "zara.eth", "devon.base", "elif.base", "alex.eth", "maya.base"];
  const weights = [[5500,1500,2000,1000],[2000,5000,0,3000],[3000,3000,2500,1500],[7000,1000,1000,1000],[1000,4500,2000,2500],[4000,1500,2500,2000]];
  const rules = "Aylık gözden geçir. Hedef ağırlıktan 5 puan sapmada kullanıcıya rebalance öner; onay olmadan işlem yapma.";
  return { strategies: demo ? names.map((name,i) => {
    const allocation = weights[i].map((bps,j) => ({ token: (["USDC","NVDAc","AAPLc","MSFTc"] as const)[j], bps })).filter(x=>x.bps>0);
    return { id: `sample-${i+1}`, creator: `demo:creator-${i+1}`, creatorName: creators[i], name, risk: risks[i], category: i === 3 ? "Capital protection" : "US technology", description: ["Sermayeyi korumayı hedefleyen, nakit ağırlıklı dengeli büyüme yaklaşımı.", "Yapay zekâ ekosistemini izleyen, yüksek dalgalanmalı teknoloji stratejisi.", "Teknoloji liderleri ve USDC rezervi arasında dengeli bir yaklaşım."][i%3], price: ["250000","1000000","500000","200000","750000","500000"][i],
      versions: [{ version: 1, allocation, rules, hash: versionHash(allocation,rules), createdAt: "2026-10-01T00:00:00Z" }], createdAt: "2026-10-01T00:00:00Z",
      performance: { net: [6.2,18.4,11.7,3.1,15.8,9.2][i], drawdown: [3.1,14.7,8.2,1.4,12.2,5.6][i], days: 90, sampleCopies: [214,489,356,128,271,183][i], series: [10,16,13,24,20,29,25,38,34,44,40,57].map((n,j)=>n + ((i+j)%3)*5) },
    };
  }) : [], purchases: [], portfolios: [], sessions: [], challenges: [] };
}
