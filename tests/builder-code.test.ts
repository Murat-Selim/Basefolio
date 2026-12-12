import { test } from "node:test";
import assert from "node:assert/strict";
import { Attribution } from "ox/erc8021";
import { concatHex, encodeFunctionData } from "viem";
import { BUILDER_CODE, BUILDER_DATA_SUFFIX, marketplaceAbi } from "../src/lib/chain";

test("builder data suffix is the ERC-8021 encoding of the builder code", () => {
  assert.equal(BUILDER_DATA_SUFFIX, Attribution.toDataSuffix({ codes: [BUILDER_CODE] }));
});

test("builder code is recoverable from transaction calldata", () => {
  const call = encodeFunctionData({ abi: marketplaceAbi, functionName: "purchaseCopy", args: [1n, 1n, 1_000_000n] });
  const parsed = Attribution.fromData(concatHex([call, BUILDER_DATA_SUFFIX]));
  assert.deepEqual(parsed?.codes, [BUILDER_CODE]);
});
