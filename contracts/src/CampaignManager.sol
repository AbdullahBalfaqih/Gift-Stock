// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from '@openzeppelin/contracts/token/ERC20/IERC20.sol';
import {SafeERC20} from '@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol';
import {ReentrancyGuard} from '@openzeppelin/contracts/utils/ReentrancyGuard.sol';
import {GiftEscrow} from './GiftEscrow.sol';

/// @title CampaignManager — business bulk-gifting with an on-chain budget.
/// The campaign contract holds the budget; each dispatch creates a real escrow
/// gift. Unclaimed gifts refund back into the campaign; the admin withdraws the
/// remainder after the campaign window ends.
contract CampaignManager is ReentrancyGuard {
    using SafeERC20 for IERC20;

    struct Campaign {
        uint256 id;
        address admin;
        address token;
        uint256 budget;
        uint256 remaining;
        uint256 perGift;
        uint64 endsAt;
        uint256 dispatched;
        bool closed;
    }

    GiftEscrow public immutable escrow;
    uint256 public nextId = 1;
    mapping(uint256 => Campaign) public campaigns;
    mapping(uint256 => mapping(uint256 => bool)) public isCampaignGift; // campaignId => giftId

    event CampaignCreated(uint256 indexed id, address indexed admin, address indexed token, uint256 budget, uint256 perGift, uint64 endsAt);
    event CampaignGiftDispatched(uint256 indexed id, uint256 indexed giftId, address indexed recipient, uint256 amount);
    event CampaignClosed(uint256 indexed id, uint256 withdrawn);

    error NotAdmin();
    error NoCampaign();
    error Closed();
    error Ended();
    error NotEnded();
    error BadAmount();
    error InsufficientBudget();

    constructor(address escrow_) { escrow = GiftEscrow(escrow_); }

    function createCampaign(address token, uint256 budget, uint256 perGift, uint64 endsAt)
        external nonReentrant returns (uint256 id)
    {
        if (budget == 0 || perGift == 0 || perGift > budget) revert BadAmount();
        if (endsAt <= block.timestamp) revert Ended();
        id = nextId++;
        campaigns[id] = Campaign(id, msg.sender, token, budget, budget, perGift, endsAt, 0, false);
        IERC20(token).safeTransferFrom(msg.sender, address(this), budget);
        emit CampaignCreated(id, msg.sender, token, budget, perGift, endsAt);
    }

    function dispatch(uint256 id, address recipient, uint256 amount, uint64 giftExpiresAt)
        external nonReentrant returns (uint256 giftId)
    {
        Campaign storage c = campaigns[id];
        if (c.id == 0) revert NoCampaign();
        if (c.admin != msg.sender) revert NotAdmin();
        if (c.closed) revert Closed();
        if (block.timestamp >= c.endsAt) revert Ended();
        if (amount == 0 || amount > c.perGift) revert BadAmount();
        if (amount > c.remaining) revert InsufficientBudget();
        if (giftExpiresAt <= block.timestamp) revert BadAmount();
        c.remaining -= amount;
        c.dispatched += 1;
        IERC20(c.token).forceApprove(address(escrow), amount);
        giftId = escrow.createGift(c.token, recipient, amount, bytes32(0), bytes32(0), 0, giftExpiresAt);
        isCampaignGift[id][giftId] = true;
        emit CampaignGiftDispatched(id, giftId, recipient, amount);
    }

    function close(uint256 id) external nonReentrant {
        Campaign storage c = campaigns[id];
        if (c.id == 0) revert NoCampaign();
        if (c.admin != msg.sender) revert NotAdmin();
        if (c.closed) revert Closed();
        if (block.timestamp < c.endsAt) revert NotEnded();
        c.closed = true;
        uint256 amount = c.remaining;
        c.remaining = 0;
        if (amount > 0) IERC20(c.token).safeTransfer(c.admin, amount);
        emit CampaignClosed(id, amount);
    }
}
