"use client";
import { useState } from "react";
import { WagmiProvider, createConfig, http } from "wagmi";
import { injected } from "wagmi/connectors";
import { base, baseSepolia } from "wagmi/chains";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
// Both networks are known to the wallet layer; the server's APP_MODE (from /api/bootstrap) picks which one transactions use.
const config=createConfig({chains:[baseSepolia,base],connectors:[injected()],transports:{[baseSepolia.id]:http(),[base.id]:http()},ssr:true});
export function Providers({children}:{children:React.ReactNode}) { const [client]=useState(()=>new QueryClient()); return <WagmiProvider config={config} reconnectOnMount><QueryClientProvider client={client}>{children}</QueryClientProvider></WagmiProvider>; }
