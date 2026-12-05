// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

contract StrategyRegistry is AccessControl {
    struct Strategy { address creator; uint256 price; uint256 latestVersion; bytes32 metadataHash; }
    uint256 public nextId = 1;
    mapping(uint256 => Strategy) private strategies;
    mapping(uint256 => mapping(uint256 => bytes32)) public versionHashes;
    // A retired version can no longer be bought; existing access is unaffected. One-way.
    mapping(uint256 => mapping(uint256 => bool)) public versionRetired;
    event StrategyCreated(uint256 indexed id, address indexed creator, bytes32 metadataHash, uint256 price);
    event VersionPublished(uint256 indexed id, uint256 indexed version, bytes32 versionHash);
    event PriceUpdated(uint256 indexed id, uint256 price);
    event VersionRetired(uint256 indexed id, uint256 indexed version);
    error InvalidStrategy(); error Unauthorized(); error InvalidValue(); error InvalidVersion();
    constructor(address admin) { if (admin == address(0)) revert InvalidValue(); _grantRole(DEFAULT_ADMIN_ROLE, admin); }
    function createStrategy(bytes32 metadataHash, uint256 price, address creator) external returns (uint256 id) {
        if (creator != msg.sender) revert Unauthorized();
        if (metadataHash == bytes32(0) || price == 0) revert InvalidValue();
        id = nextId++;
        strategies[id] = Strategy(creator, price, 0, metadataHash);
        emit StrategyCreated(id, creator, metadataHash, price);
    }
    function updateStrategyPrice(uint256 id, uint256 price) external {
        if (strategies[id].creator != msg.sender) revert Unauthorized();
        if (price == 0) revert InvalidValue();
        strategies[id].price = price;
        emit PriceUpdated(id, price);
    }
    function publishVersion(uint256 id, bytes32 versionHash) external {
        Strategy storage s = strategies[id];
        if (s.creator != msg.sender) revert Unauthorized();
        if (versionHash == bytes32(0)) revert InvalidValue();
        uint256 version = ++s.latestVersion;
        versionHashes[id][version] = versionHash;
        emit VersionPublished(id, version, versionHash);
    }
    // Lets a creator withdraw a version whose offchain content was lost or must not be sold.
    function retireVersion(uint256 id, uint256 version) external {
        if (strategies[id].creator != msg.sender) revert Unauthorized();
        if (versionHashes[id][version] == bytes32(0) || versionRetired[id][version]) revert InvalidVersion();
        versionRetired[id][version] = true;
        emit VersionRetired(id, version);
    }
    function isPurchasable(uint256 id, uint256 version) external view returns (bool) {
        return versionHashes[id][version] != bytes32(0) && !versionRetired[id][version];
    }
    function getStrategy(uint256 id) external view returns (Strategy memory) {
        if (strategies[id].creator == address(0)) revert InvalidStrategy();
        return strategies[id];
    }
}
