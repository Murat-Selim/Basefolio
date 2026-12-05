import { defineConfig } from "hardhat/config";
import hardhatToolboxViem from "@nomicfoundation/hardhat-toolbox-viem";

export default defineConfig({
  plugins: [hardhatToolboxViem],
  solidity: { version: "0.8.30", settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "shanghai" } },
  paths: { tests: { nodejs: "./test/contracts" } },
  networks: { hardhatMainnet: { type: "edr-simulated", chainType: "l1", throwOnTransactionFailures: false } },
});
