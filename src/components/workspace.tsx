"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAccount, useConfig, useConnect, useDisconnect, useSignMessage } from "wagmi";
import { connect as connectWallet, getAccount, getWalletClient, switchChain as switchWalletChain } from "wagmi/actions";
import { isAddress, type Hex } from "viem";
import { Check, CircleHelp, Compass, LoaderCircle, LogOut, Target as TargetIcon, Wallet } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import type { AgentsInfo, PublicTarget } from "@/components/agents";
import { Discover } from "@/components/discover";
import { TargetPage, type Purchased, type TargetQuery } from "@/components/target-page";
import { getJson, useWallet } from "@/components/wallet-holdings";
import { WalletPage } from "@/components/wallet-page";
import { NETWORKS, networkFor, type AppMode, type NetworkInfo } from "@/lib/network";
import { authorizationFor, encodeHeader, typedData, type PaymentRequired } from "@/lib/x402";

export type PageKey = "discover" | "wallet" | "target";
type Bootstrap = { mode: AppMode; user: string | null; target: PublicTarget | null; purchases: Purchased[]; aiConfigured: boolean; agents: AgentsInfo };
const navigation = [
  { key: "discover", label: "Discover", href: "/", icon: Compass },
  { key: "wallet", label: "My wallet", href: "/wallet", icon: Wallet },
  { key: "target", label: "My target", href: "/target", icon: TargetIcon },
];
// Wallet libraries throw technical errors; show the user what to do instead.
function walletErrorMessage(e: unknown, net: NetworkInfo = NETWORKS.testnet): string {
  const chain: { name?: string; code?: number; shortMessage?: string; message?: string }[] = [];
  for (let x = e as { cause?: unknown } | undefined, i = 0; x && i < 6; x = x.cause as { cause?: unknown } | undefined, i++) chain.push(x as never);
  const has = (test: (x: (typeof chain)[number]) => boolean) => chain.some(test);
  if (has((x) => x.name === "ProviderNotFoundError" || /provider not found/i.test(x.message ?? "")))
    return "No Ethereum wallet was found in this browser. Install a wallet extension such as MetaMask or Coinbase Wallet, then reload the page.";
  if (has((x) => x.name === "UserRejectedRequestError" || x.code === 4001 || /user (rejected|denied)/i.test(x.message ?? "")))
    return "The request was rejected in your wallet. Nothing was signed or sent.";
  if (has((x) => x.code === -32002 || /already pending/i.test(x.message ?? "")))
    return "Your wallet already has a pending request. Open the wallet extension and finish or dismiss it.";
  if (has((x) => x.name === "SwitchChainError" || x.code === 4902 || /chain/i.test(x.name ?? "")))
    return `Switch your wallet to ${net.name} (chain ID ${net.chain.id}) and try again.`;
  if (has((x) => /insufficient funds/i.test(x.message ?? "")))
    return `Not enough ${net.name} ETH in this wallet to pay for gas.`;
  const first = chain[0];
  return first?.shortMessage ?? (e instanceof Error ? e.message : "The action failed.");
}
const short = (user: string) =>
  user.startsWith("demo:")
    ? user.replace("demo:", "Demo · ")
    : user.slice(0, 6) + "…" + user.slice(-4);

export function Workspace({ page, query }: { page: PageKey; query: TargetQuery }) {
  const [data, setData] = useState<Bootstrap | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), [notice, setNotice] = useState(""), [walletOpen, setWalletOpen] = useState(false);
  // The server's APP_MODE decides the sign-in network; holdings are always read on Base mainnet.
  const net = networkFor(data?.mode ?? "testnet"), user = data?.user ?? null, ownAddress = user && !user.startsWith("demo:") ? user : null;
  // A pasted address lives in the URL fragment: /wallet#0x...
  const [looked, setLooked] = useState<string | null>(null);
  useEffect(() => {
    const read = () => { const a = location.hash.slice(1); setLooked(page === "wallet" && isAddress(a, { strict: false }) ? a : null); };
    read(); window.addEventListener("hashchange", read); return () => window.removeEventListener("hashchange", read);
  }, [page]);
  const address = looked ?? ownAddress, own = !!address && address.toLowerCase() === ownAddress?.toLowerCase();
  const wallet = useWallet(data ? address : null, own);
  const account = useAccount(), connect = useConnect(), disconnect = useDisconnect(), sign = useSignMessage(), wagmiConfig = useConfig();
  const refresh = useCallback(async () => setData(await getJson<Bootstrap>("bootstrap")), []);
  useEffect(() => { refresh().catch((e) => setError(e.message)); }, [refresh]);
  async function run(work: () => Promise<void>) {
    setBusy(true); setError(""); setNotice("");
    try { await work(); } catch (e) { setError(walletErrorMessage(e, net)); } finally { setBusy(false); }
  }
  const changed = async (message: string) => { await refresh(); setNotice(message); };
  const openWallet = () => { setError(""); setWalletOpen(true); };
  async function walletLogin() {
    await run(async () => {
      let address = account.address;
      if (!address) {
        const connector = connect.connectors[0];
        if (!connector)
          throw new Error("No Ethereum wallet was found in this browser.");
        const r = await connect.connectAsync({ connector });
        address = r.accounts[0];
      }
      const challenge = await getJson<{ id: string; message: string }>(
        "auth/challenge",
        { address },
      );
      const signature = await sign.signMessageAsync({
        message: challenge.message,
      });
      await getJson("auth/verify", { id: challenge.id, signature });
      await refresh();
      setWalletOpen(false);
    });
  }
  // Read the live connection (not render-time hook state): after a reload the session cookie
  // survives but the wallet may not be reconnected yet, so reconnect quietly here.
  async function signedInWallet() {
    let current = getAccount(wagmiConfig);
    if (!current.address) {
      const connector = wagmiConfig.connectors[0];
      if (!connector) throw new Error("No Ethereum wallet was found in this browser.");
      await connectWallet(wagmiConfig, { connector });
      current = getAccount(wagmiConfig);
    }
    if (!current.address || !data?.user) throw new Error("Connect your wallet and sign in again.");
    if (current.address.toLowerCase() !== data.user.toLowerCase())
      throw new Error(
        `Your wallet is using ${short(current.address)}, but you signed in as ${short(data.user)}. Switch to that account in your wallet, or sign out and sign in with the current one.`,
      );
    if (current.chainId !== net.chain.id)
      await switchWalletChain(wagmiConfig, { chainId: net.chain.id });
    const walletClient = await getWalletClient(wagmiConfig, {
      account: current.address,
      chainId: net.chain.id,
    });
    return { address: current.address, walletClient };
  }
  // x402: sign an EIP-3009 USDC transfer authorization in the wallet. Nothing moves until the server settles it.
  async function signAgentPayment(required: PaymentRequired): Promise<string> {
    const req = required.accepts[0];
    if (req.network !== `eip155:${net.chain.id}`) throw new Error(`Switch the app to ${net.name}; this payment is for another network.`);
    const { address, walletClient } = await signedInWallet();
    const nonce = `0x${Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("")}` as Hex;
    const authorization = authorizationFor(req, address, nonce, Math.floor(Date.now() / 1000));
    const signature = await walletClient.signTypedData({ account: address, ...typedData(req, authorization) });
    return encodeHeader({ x402Version: 2, resource: required.resource, accepted: req, payload: { signature, authorization } });
  }

  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:bg-background focus:p-4">Skip to content</a>
      <header className="border-b border-border bg-card/40">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-5 px-5 md:px-10">
          <Link href="/" className="flex items-center gap-2.5 py-4" aria-label="Basefolio home">
            <img src="/logo.png" alt="" aria-hidden="true" width={40} height={40} className="size-10 shrink-0 rounded-lg" />
            <span className="text-xl font-bold tracking-tight">Basefolio</span>
          </Link>
          <nav aria-label="Main menu" className="site-nav order-3 flex w-full items-center gap-1 overflow-x-auto py-2 md:order-none md:w-auto">
            {navigation.map((n) => <Link className="nav-link" aria-current={page === n.key ? "page" : undefined} key={n.key} href={n.href}><n.icon className="nav-icon" aria-hidden="true" />{n.label}</Link>)}
          </nav>
          <Button variant={user ? "outline" : "default"} size="sm" onClick={openWallet}><Wallet data-icon="inline-start" />{user ? short(user) : "Connect wallet"}</Button>
        </div>
      </header>
      <main id="main" className="page-shell">
        {error && !walletOpen && (
          <Alert variant="destructive" className="mb-6" role="alert"><CircleHelp /><AlertTitle>Something went wrong</AlertTitle>
            <AlertDescription>{error} <Button size="sm" variant="outline" onClick={() => { setError(""); refresh().catch((e) => setError(e.message)); }}>Try again</Button></AlertDescription>
          </Alert>
        )}
        {notice && <Alert className="mb-6" role="status"><Check /><AlertTitle>Done</AlertTitle><AlertDescription>{notice}</AlertDescription></Alert>}
        {page === "discover" ? <Discover wallet={own ? wallet.data : null} signedIn={!!ownAddress} onConnect={openWallet} />
          : !data ? (!error && <div className="flex flex-col gap-4" role="status" aria-label="Loading"><Skeleton className="h-12 w-64" /><Skeleton className="h-64" /></div>)
          : page === "wallet" ? <WalletPage key={address ?? "none"} address={address} own={own} wallet={wallet} target={own || !ownAddress ? data.target : null} agents={data.agents} signPayment={signAgentPayment} onTargetChanged={changed} onConnect={openWallet} />
          : <TargetPage target={data.target} purchases={data.purchases} query={query} signedIn={!!user} hasWallet={own} aiConfigured={data.aiConfigured} wallet={wallet} onConnect={openWallet} onChanged={changed} />}
      </main>
      <Dialog open={walletOpen} onOpenChange={(open) => { if (!busy) { setWalletOpen(open); if (!open) setError(""); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle className="text-lg">{user ? "Your account" : "Connect your wallet"}</DialogTitle>
            <DialogDescription>{user ? <span className="break-all font-mono text-xs">{user}</span> : "You sign a message to prove the address is yours. It costs nothing and cannot move funds."}</DialogDescription></DialogHeader>
          <div className="flex flex-col gap-3">
            {user ? (
              <Button variant="outline" disabled={busy} onClick={() => run(async () => { await getJson("auth/logout", {}); disconnect.disconnect(); await refresh(); setWalletOpen(false); })}><LogOut data-icon="inline-start" />Sign out</Button>
            ) : (
              <>
                <Button disabled={busy || !data} onClick={walletLogin}>{busy ? <LoaderCircle className="animate-spin" data-icon="inline-start" /> : <Wallet data-icon="inline-start" />}Connect and sign</Button>
                {data?.mode === "demo" && <Button variant="outline" disabled={busy} onClick={() => run(async () => { await getJson("auth/demo", {}); await refresh(); setWalletOpen(false); })}>Continue as a demo guest</Button>}
              </>
            )}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
