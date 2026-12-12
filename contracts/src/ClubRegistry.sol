// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from '@openzeppelin/contracts/token/ERC20/IERC20.sol';

/// @title ClubRegistry — stockholder clubs with balance-based tiers.
/// Ownership is always read live from the token contract; nothing is cached.
contract ClubRegistry {
    struct Club {
        uint256 id;
        string name;
        address token;
        address admin;
        uint256 tierCount;
        uint256 benefitCount;
    }
    struct Tier { uint256 id; string name; uint256 minBalance; }
    struct Benefit { uint256 id; uint256 tierId; string name; }

    uint256 public nextId = 1;
    mapping(uint256 => Club) public clubs;
    mapping(uint256 => mapping(uint256 => Tier)) public tiers;       // clubId => tierId => Tier
    mapping(uint256 => mapping(uint256 => Benefit)) public benefits; // clubId => benefitId => Benefit

    event ClubCreated(uint256 indexed id, string name, address indexed token, address indexed admin);
    event TierAdded(uint256 indexed clubId, uint256 indexed tierId, string name, uint256 minBalance);
    event BenefitAdded(uint256 indexed clubId, uint256 indexed benefitId, uint256 indexed tierId, string name);

    error NotAdmin();
    error NoClub();
    error NoTier();

    modifier onlyAdmin(uint256 clubId) {
        if (clubs[clubId].id == 0) revert NoClub();
        if (clubs[clubId].admin != msg.sender) revert NotAdmin();
        _;
    }

    function createClub(string calldata name, address token, address admin) external returns (uint256 id) {
        id = nextId++;
        clubs[id] = Club(id, name, token, admin, 0, 0);
        emit ClubCreated(id, name, token, admin);
    }

    function addTier(uint256 clubId, string calldata name, uint256 minBalance) external onlyAdmin(clubId) returns (uint256 tierId) {
        tierId = ++clubs[clubId].tierCount;
        tiers[clubId][tierId] = Tier(tierId, name, minBalance);
        emit TierAdded(clubId, tierId, name, minBalance);
    }

    function addBenefit(uint256 clubId, uint256 tierId, string calldata name) external onlyAdmin(clubId) returns (uint256 benefitId) {
        if (tierId > clubs[clubId].tierCount || tierId == 0) revert NoTier();
        benefitId = ++clubs[clubId].benefitCount;
        benefits[clubId][benefitId] = Benefit(benefitId, tierId, name);
        emit BenefitAdded(clubId, benefitId, tierId, name);
    }

    function getClub(uint256 clubId) external view returns (Club memory) { return clubs[clubId]; }
    function getTier(uint256 clubId, uint256 tierId) external view returns (Tier memory) { return tiers[clubId][tierId]; }
    function getBenefit(uint256 clubId, uint256 benefitId) external view returns (Benefit memory) { return benefits[clubId][benefitId]; }
}
