"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { isAddress } from "viem";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// The address travels in the URL fragment, which browsers do not send to the server or in referrers.
export function AddressForm() {
  const router = useRouter(), [value, setValue] = useState(""), [error, setError] = useState("");
  return (
    <form noValidate onSubmit={(e) => {
      e.preventDefault();
      const a = value.trim();
      if (!isAddress(a, { strict: false })) { setError("Enter a full wallet address: 0x followed by 40 characters."); return; }
      setError(""); router.push(`/wallet#${a}`);
    }}>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input aria-label="Wallet address on Base" aria-invalid={!!error} aria-describedby={error ? "address-error" : undefined} placeholder="0x… wallet address" autoComplete="off" spellCheck={false} className="h-12 bg-background/80 font-mono text-sm" value={value} onChange={(e) => { setValue(e.target.value); setError(""); }} />
        <Button type="submit" className="h-12 px-6"><Search data-icon="inline-start" />Look inside</Button>
      </div>
      {error && <p id="address-error" role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    </form>
  );
}
