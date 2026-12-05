// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {StrategyRegistry} from "./StrategyRegistry.sol";

contract StrategyMarketplace is ReentrancyGuard, Pausable, AccessControl {
    using SafeERC20 for IERC20;
    IERC20 public immutable usdc;
    StrategyRegistry public immutable registry;
    address public immutable platform;
    address public immutable rewardPool;
    mapping(address => mapping(uint256 => mapping(uint256 => bool))) public hasAccess;
    event CopyPurchased(address indexed buyer, uint256 indexed strategyId, uint256 indexed version, uint256 price, uint256 creatorShare, uint256 platformShare, uint256 rewardShare);
    error InvalidValue(); error AlreadyPurchased(); error InvalidVersion(); error PriceChanged();
    constructor(address token, address registry_, address platform_, address reward_, address admin) {
        if (token == address(0) || registry_ == address(0) || platform_ == address(0) || reward_ == address(0) || admin == address(0)) revert InvalidValue();
        if (IERC20Metadata(token).decimals() != 6) revert InvalidValue();
        usdc = IERC20(token); registry = StrategyRegistry(registry_); platform = platform_; rewardPool = reward_;
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
    }
    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) { _pause(); }
    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) { _unpause(); }
    // expectedPrice protects the buyer if the creator changes the price before mining.
    function purchaseCopy(uint256 id, uint256 version, uint256 expectedPrice) external nonReentrant whenNotPaused {
        StrategyRegistry.Strategy memory s = registry.getStrategy(id);
        if (!registry.isPurchasable(id, version)) revert InvalidVersion();
        if (hasAccess[msg.sender][id][version]) revert AlreadyPurchased();
        if (s.price != expectedPrice) revert PriceChanged();
        uint256 platformShare = s.price * 1000 / 10000;
        uint256 rewardShare = s.price * 500 / 10000;
        uint256 creatorShare = s.price - platformShare - rewardShare;
        hasAccess[msg.sender][id][version] = true;
        usdc.safeTransferFrom(msg.sender, s.creator, creatorShare);
        usdc.safeTransferFrom(msg.sender, platform, platformShare);
        usdc.safeTransferFrom(msg.sender, rewardPool, rewardShare);
        emit CopyPurchased(msg.sender, id, version, s.price, creatorShare, platformShare, rewardShare);
    }
}
