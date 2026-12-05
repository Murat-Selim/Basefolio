// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

// Local test fixture only. Deployment script always uses Circle testnet USDC.
contract MockUSDC is ERC20 {
    uint8 private d;
    address public failTo;
    address public target;
    bool public attack;
    bool public blocked;
    constructor(uint8 decimals_) ERC20("Mock USDC", "USDC") { d = decimals_; }
    function decimals() public view override returns (uint8) { return d; }
    function mint(address to, uint256 amount) external { _mint(to, amount); }
    function setFail(address to) external { failTo = to; }
    function setAttack(address t, bool enabled) external { target = t; attack = enabled; }
    function transferFrom(address from, address to, uint256 amount) public override returns (bool) {
        require(to != failTo, "mock transfer failure");
        if (attack) {
            (bool ok,) = target.call(abi.encodeWithSignature("purchaseCopy(uint256,uint256,uint256)", 1, 1, 500000));
            blocked = !ok;
        }
        return super.transferFrom(from, to, amount);
    }
}
