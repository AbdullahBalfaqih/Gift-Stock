// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from '@openzeppelin/contracts/token/ERC20/IERC20.sol';
import {ClubRegistry} from './ClubRegistry.sol';

/// @title MembershipManager — dynamic, ownership-proof memberships.
/// Activation requires a live on-chain balance >= tier threshold at call time.
/// Anyone can revoke a membership whose live balance fell below its tier.
contract MembershipManager {
    ClubRegistry public immutable registry;

    // clubId => member => tierId + 1 (0 = inactive)
    mapping(uint256 => mapping(address => uint256)) public membershipTier;

    event MembershipActivated(uint256 indexed clubId, address indexed member, uint256 indexed tierId, uint256 balance);
    event MembershipRevoked(uint256 indexed clubId, address indexed member, uint256 balance);

    error NoClub();
    error NotEligible();
    error NotActive();
    error StillEligible();

    constructor(address registry_) { registry = ClubRegistry(registry_); }

    function activate(uint256 clubId) external {
        (bool ok, uint256 tierId, uint256 bal) = _qualify(clubId, msg.sender);
        if (!ok) revert NotEligible();
        membershipTier[clubId][msg.sender] = tierId + 1;
        emit MembershipActivated(clubId, msg.sender, tierId, bal);
    }

    function revoke(uint256 clubId, address member) external {
        uint256 stored = membershipTier[clubId][member];
        if (stored == 0) revert NotActive();
        ClubRegistry.Club memory c = registry.getClub(clubId);
        uint256 bal = IERC20(c.token).balanceOf(member);
        ClubRegistry.Tier memory t = registry.getTier(clubId, stored - 1);
        if (bal >= t.minBalance) revert StillEligible();
        delete membershipTier[clubId][member];
        emit MembershipRevoked(clubId, member, bal);
    }

    /// @notice Live view: current balance, qualifying tier, and stored membership.
    function check(uint256 clubId, address member)
        external view returns (bool eligible, uint256 qualifyingTierId, uint256 balance, bool active, uint256 activeTierId)
    {
        (bool ok, uint256 tierId, uint256 bal) = _qualify(clubId, member);
        uint256 stored = membershipTier[clubId][member];
        return (ok, tierId, bal, stored != 0, stored == 0 ? 0 : stored - 1);
    }

    function _qualify(uint256 clubId, address member) internal view returns (bool, uint256, uint256) {
        ClubRegistry.Club memory c = registry.getClub(clubId);
        if (c.id == 0) revert NoClub();
        uint256 bal = IERC20(c.token).balanceOf(member);
        bool found = false;
        uint256 best = 0;
        for (uint256 i = 1; i <= c.tierCount; i++) {
            ClubRegistry.Tier memory t = registry.getTier(clubId, i);
            if (bal >= t.minBalance && (!found || t.minBalance > registry.getTier(clubId, best).minBalance)) {
                found = true;
                best = i;
            }
        }
        return (found, best, bal);
    }
}
