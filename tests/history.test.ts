import { test } from "node:test";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { GET, POST } from "../src/app/api/[...path]/route";
import { changeOver, withDay, type DayValue } from "../src/lib/history";
import { ACTIVE_MS } from "../src/lib/server/history";
import { transact } from "../src/lib/server/store";
import type { MainnetReader } from "../src/lib/server/wallet";
import { fakeReader } from "./fake-mainnet";

test("one value per day, the last read wins; change compares with the last earlier day", () => {
  let days: DayValue[] = [];
  days = withDay(days, "2026-12-20", "100"); days = withDay(days, "2026-12-20", "200");
  assert.deepEqual(days, [["2026-12-20", "200"]]); assert.equal(changeOver(days), null, "one day has nothing to compare with");
  days = withDay(days, "2026-12-23", "150");
  assert.deepEqual(changeOver(days), { since: "2026-12-20", delta: "-50", bps: -2500 });
  assert.equal(changeOver([["2026-12-20", "0"], ["2026-12-21", "5"]])!.bps, null, "no percentage from zero");
  let long: DayValue[] = []; for (let i = 0; i < 800; i++) long = withDay(long, new Date(i * 86_400_000).toISOString().slice(0, 10), "1");
  assert.equal(long.length, 730);
});

test("a visit saves today's value; the daily job needs its secret, skips inactive wallets and never saves partial reads", async () => {
  process.env.APP_MODE = "mainnet"; process.env.DATA_DIR = await mkdtemp(path.join(os.tmpdir(), "basefolio-history-"));
  delete process.env.TURSO_DATABASE_URL; delete process.env.CRON_SECRET;
  const user = "0x1111111111111111111111111111111111111111", idle = "0x2222222222222222222222222222222222222222", today = new Date().toISOString().slice(0, 10);
  const req = (route: string, method: string, headers: Record<string, string>) => new NextRequest(`http://localhost:3000/api/${route}`, { method, headers });
  const holdings = async () => (await GET(req("wallet/holdings", "GET", { cookie: "bf-session=t" }))).json();
  const cron = (auth?: string) => POST(req("cron/values", "POST", auth ? { authorization: auth } : {}));
  const g = globalThis as { basefolioMainnetReader?: MainnetReader }, good = fakeReader(user);
  await transact(s => { s.sessions.push({ token: createHash("sha256").update("t").digest("hex"), user, expires: Date.now() + 60_000 }); });
  try {
    g.basefolioMainnetReader = { ...good, multicall: async o => (await good.multicall(o)).map((r, i) => (i === 0 ? { status: "failure" as const, error: new Error("rpc") } : r)) } as MainnetReader;
    assert.deepEqual((await holdings()).history, [], "a partial read starts no history");
    g.basefolioMainnetReader = good;
    const read = await holdings();
    assert.deepEqual(read.history, [[today, read.netValue]]);

    assert.equal((await cron("Bearer x")).status, 404, "off without a secret");
    process.env.CRON_SECRET = "s3cret";
    assert.equal((await cron()).status, 401); assert.equal((await cron("Bearer wrong")).status, 401);
    await transact(s => {
      s.valueHistory![0].days = [["2026-01-01", "5"]];
      s.valueHistory!.push({ user: idle, seen: Date.now() - ACTIVE_MS - 1000, days: [["2026-01-01", "7"]] });
    });
    assert.deepEqual(await (await cron("Bearer s3cret")).json(), { day: today, saved: 1, failed: 0, left: 0 });
    const saved = await transact(s => s.valueHistory!);
    assert.deepEqual(saved.map(h => h.days.length), [2, 1]);
    g.basefolioMainnetReader = { ...good, getBlockNumber: async () => { throw new Error("down"); } };
    assert.equal((await (await cron("Bearer s3cret")).json()).failed, 1);
    assert.equal((await transact(s => s.valueHistory!))[0].days.length, 2, "a failed read keeps the saved values");
  } finally { delete g.basefolioMainnetReader; delete process.env.CRON_SECRET; }
});
