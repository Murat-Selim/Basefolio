// Read-only: prints the Base mainnet stock-token snapshot Basefolio shows for one address.
//   $env:WALLET="0x..."; npm run wallet:snapshot
import { formatUnits, isAddress, type Address } from "viem";
import { readWallet } from "../src/lib/server/wallet";

const address = process.env.WALLET;
if (!address || !isAddress(address)) throw new Error("WALLET geçerli bir adres olmalı.");
const s = await readWallet(address as Address);
const usd = (v: string) => `$${Number(formatUnits(BigInt(v), 6)).toFixed(2)}`;
console.log(`Adres ${s.address}, blok ${s.block}`);
for (const p of s.positions) console.log(`  [${p.protocol}/${p.kind}] ${p.label}: ${p.assets.map(a => `${a.units} ${a.asset}`).join(", ")}${p.debt.length ? ` | borç ${p.debt.map(d => `${d.units} ${d.asset}`).join(", ")}` : ""} = ${usd(p.value)}${p.healthFactorBps ? ` HF ${(p.healthFactorBps / 10000).toFixed(2)}` : ""}${p.inRange === false ? " (aralık dışı)" : ""}`);
console.log("Maruziyet:");
for (const e of s.exposure) console.log(`  ${e.asset}: ${usd(e.value)} (cüzdanda serbest ${usd(e.movableValue)})`);
console.log(`Net ${usd(s.netValue)}, strateji varlıkları ${usd(s.strategyValue)}, diğer ${usd(s.otherValue)}, borç ${usd(s.debtValue)}`);
for (const w of s.warnings) console.log(`  UYARI: ${w}`);
