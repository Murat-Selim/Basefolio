import type { Metadata } from "next";
import { Providers } from "@/components/providers";
import "./globals.css";
export const metadata:Metadata={title:"Basefolio — Strategy marketplace",description:"Create strategies. Share intelligence. Paper portfolios and testnet USDC on Base."};
export default function RootLayout({children}:{children:React.ReactNode}) {return <html lang="tr" className="dark"><body><Providers>{children}</Providers></body></html>;}
