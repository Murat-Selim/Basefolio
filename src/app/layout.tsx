import type { Metadata } from "next";
import { Providers } from "@/components/providers";
import "./globals.css";
export const metadata:Metadata={title:"Basefolio — Tokenized stocks on Base, in one view",description:"See your tokenized stocks, pools and loans on Base together, set a target and spot risks early."};
export default function RootLayout({children}:{children:React.ReactNode}) {return <html lang="en" className="dark"><body><Providers>{children}</Providers></body></html>;}
