import { z } from "zod";
import type { Address, Hex } from "viem";

// x402 v2 over HTTP (github.com/x402-foundation/x402, specs/transports-v2/http.md and
// specs/schemes/exact/scheme_exact_evm.md). Shared by the server and the browser.
// Headers carry base64-encoded JSON.
export const X402_VERSION = 2;
export const HEADER_REQUIRED = "PAYMENT-REQUIRED";
export const HEADER_SIGNATURE = "PAYMENT-SIGNATURE";
export const HEADER_RESPONSE = "PAYMENT-RESPONSE";
export const BASE_MAINNET_CAIP2 = "eip155:8453";
// Base mainnet USDC. EIP-712 domain read onchain on 2026-12-12: name() "USD Coin", version() "2".
export const USDC_BASE: Address = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const USDC_BASE_DOMAIN = { name: "USD Coin", version: "2" } as const;

const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
const uint = z.string().regex(/^\d{1,78}$/);
export const requirementsSchema = z.object({
  scheme: z.literal("exact"),
  network: z.string(),
  amount: uint,
  asset: address,
  payTo: address,
  maxTimeoutSeconds: z.number().int().positive(),
  extra: z.object({ name: z.string(), version: z.string() }).passthrough(),
});
export type PaymentRequirements = z.infer<typeof requirementsSchema>;
export const paymentRequiredSchema = z.object({
  x402Version: z.literal(X402_VERSION),
  error: z.string().optional(),
  resource: z.object({ url: z.string(), description: z.string().optional(), mimeType: z.string().optional(), serviceName: z.string().optional() }),
  accepts: z.array(requirementsSchema).min(1),
});
export type PaymentRequired = z.infer<typeof paymentRequiredSchema>;
export const authorizationSchema = z.object({
  from: address, to: address, value: uint, validAfter: uint, validBefore: uint,
  nonce: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
});
export type Authorization = z.infer<typeof authorizationSchema>;
export const paymentPayloadSchema = z.object({
  x402Version: z.literal(X402_VERSION),
  resource: paymentRequiredSchema.shape.resource.optional(),
  accepted: requirementsSchema,
  payload: z.object({ signature: z.string().regex(/^0x[0-9a-fA-F]+$/), authorization: authorizationSchema }),
});
export type PaymentPayload = z.infer<typeof paymentPayloadSchema>;
export const settleResponseSchema = z.object({
  success: z.boolean(), errorReason: z.string().optional(), payer: z.string().optional(),
  transaction: z.string(), network: z.string(),
});
export type SettleResponse = z.infer<typeof settleResponseSchema>;

// Base64 of UTF-8 JSON, in Node and in the browser.
export function encodeHeader(value: unknown): string {
  const json = JSON.stringify(value);
  if (typeof Buffer !== "undefined") return Buffer.from(json, "utf8").toString("base64");
  return btoa(String.fromCharCode(...new TextEncoder().encode(json)));
}
export function decodeHeader<T>(value: string, schema: z.ZodType<T>): T {
  if (value.length > 16000) throw new Error("Payment header is too large.");
  const json = typeof Buffer !== "undefined"
    ? Buffer.from(value, "base64").toString("utf8")
    : new TextDecoder().decode(Uint8Array.from(atob(value), (c) => c.charCodeAt(0)));
  return schema.parse(JSON.parse(json));
}

// EIP-3009 TransferWithAuthorization typed data for the "exact" scheme.
export const transferWithAuthorizationTypes = {
  TransferWithAuthorization: [
    { name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" },
  ],
} as const;
export function typedData(req: PaymentRequirements, auth: Authorization) {
  return {
    domain: { name: req.extra.name, version: req.extra.version, chainId: Number(req.network.split(":")[1]), verifyingContract: req.asset as Address },
    types: transferWithAuthorizationTypes,
    primaryType: "TransferWithAuthorization" as const,
    message: {
      from: auth.from as Address, to: auth.to as Address, value: BigInt(auth.value),
      validAfter: BigInt(auth.validAfter), validBefore: BigInt(auth.validBefore), nonce: auth.nonce as Hex,
    },
  };
}
// The authorization a client signs for one requirement. validAfter is backdated a little for clock skew.
export function authorizationFor(req: PaymentRequirements, from: Address, nonce: Hex, nowSeconds: number): Authorization {
  return {
    from, to: req.payTo, value: req.amount,
    validAfter: String(Math.max(0, nowSeconds - 600)), validBefore: String(nowSeconds + req.maxTimeoutSeconds), nonce,
  };
}
