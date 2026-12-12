// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from '@openzeppelin/contracts/token/ERC20/IERC20.sol';
import {SafeERC20} from '@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol';
import {ReentrancyGuard} from '@openzeppelin/contracts/utils/ReentrancyGuard.sol';

/// @title GiftEscrow — non-custodial stock-gift escrow.
/// Funds are pulled from the sender at creation and can only go to the
/// designated recipient (or first holder of the claim secret), or back to
/// the sender after cancel/expiry. No admin can move funds.
contract GiftEscrow is ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum Status { None, Funded, Claimed, Cancelled, Expired, Refunded }

    struct Gift {
        address sender;
        address recipient;   // address(0) => open claim link
        address token;
        uint256 amount;
        bytes32 messageHash;
        bytes32 secretHash;  // keccak256(secret) for open gifts
        uint64 unlockAt;
        uint64 expiresAt;
        Status status;
    }

    uint256 public nextId = 1;
    mapping(uint256 => Gift) public gifts;

    event GiftCreated(uint256 indexed id, address indexed sender, address indexed recipient, address token, uint256 amount, bytes32 messageHash, bytes32 secretHash, uint64 unlockAt, uint64 expiresAt);
    event GiftFunded(uint256 indexed id, address indexed sender, address token, uint256 amount);
    event GiftSent(uint256 indexed id, address indexed recipient);
    event GiftClaimed(uint256 indexed id, address indexed claimer, uint256 amount);
    event GiftCancelled(uint256 indexed id, address indexed sender);
    event GiftExpired(uint256 indexed id);
    event GiftRefunded(uint256 indexed id, address indexed sender, uint256 amount);

    error NotSender();
    error BadStatus();
    error NotRecipient();
    error BadSecret();
    error Locked();
    error Expired();
    error NotExpired();
    error BadWindow();
    error ZeroAmount();

    function createGift(
        address token,
        address recipient,
        uint256 amount,
        bytes32 messageHash,
        bytes32 secretHash,
        uint64 unlockAt,
        uint64 expiresAt
    ) external nonReentrant returns (uint256 id) {
        if (amount == 0) revert ZeroAmount();
        if (expiresAt <= block.timestamp || unlockAt >= expiresAt) revert BadWindow();
        if (recipient == address(0) && secretHash == bytes32(0)) revert BadWindow();
        id = nextId++;
        gifts[id] = Gift(msg.sender, recipient, token, amount, messageHash, secretHash, unlockAt, expiresAt, Status.Funded);
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        emit GiftCreated(id, msg.sender, recipient, token, amount, messageHash, secretHash, unlockAt, expiresAt);
        emit GiftFunded(id, msg.sender, token, amount);
    }

    /// @notice Direct an open gift to a specific recipient (locks the link).
    function sendTo(uint256 id, address recipient) external {
        Gift storage g = gifts[id];
        if (g.sender != msg.sender) revert NotSender();
        if (g.status != Status.Funded) revert BadStatus();
        if (g.recipient != address(0)) revert BadStatus();
        if (recipient == address(0)) revert BadWindow();
        if (block.timestamp >= g.expiresAt) revert Expired();
        g.recipient = recipient;
        emit GiftSent(id, recipient);
    }

    function claim(uint256 id, bytes32 secret) external nonReentrant {
        Gift storage g = gifts[id];
        if (g.status != Status.Funded) revert BadStatus();
        if (block.timestamp < g.unlockAt) revert Locked();
        if (block.timestamp >= g.expiresAt) revert Expired();
        if (g.recipient != address(0)) {
            if (msg.sender != g.recipient) revert NotRecipient();
        } else {
            if (secretHashOf(secret) != g.secretHash) revert BadSecret();
        }
        g.status = Status.Claimed;
        IERC20(g.token).safeTransfer(msg.sender, g.amount);
        emit GiftClaimed(id, msg.sender, g.amount);
    }

    function cancel(uint256 id) external {
        Gift storage g = gifts[id];
        if (g.sender != msg.sender) revert NotSender();
        if (g.status != Status.Funded) revert BadStatus();
        g.status = Status.Cancelled;
        emit GiftCancelled(id, g.sender);
    }

    /// @notice Anyone may mark an expired gift; keeps liveness without admin keys.
    function expire(uint256 id) external {
        Gift storage g = gifts[id];
        if (g.status != Status.Funded) revert BadStatus();
        if (block.timestamp < g.expiresAt) revert NotExpired();
        g.status = Status.Expired;
        emit GiftExpired(id);
    }

    /// @notice Anyone may trigger the refund; funds always return to the sender.
    function refund(uint256 id) external nonReentrant {
        Gift storage g = gifts[id];
        if (g.status != Status.Cancelled && g.status != Status.Expired) revert BadStatus();
        g.status = Status.Refunded;
        IERC20(g.token).safeTransfer(g.sender, g.amount);
        emit GiftRefunded(id, g.sender, g.amount);
    }

    function secretHashOf(bytes32 secret) public pure returns (bytes32) {
        return keccak256(abi.encodePacked(secret));
    }

    function isClaimable(uint256 id, address who, bytes32 secret) external view returns (bool ok, string memory reason) {
        Gift storage g = gifts[id];
        if (g.status != Status.Funded) return (false, 'BAD_STATUS');
        if (block.timestamp < g.unlockAt) return (false, 'LOCKED');
        if (block.timestamp >= g.expiresAt) return (false, 'EXPIRED');
        if (g.recipient != address(0) && who != g.recipient) return (false, 'NOT_RECIPIENT');
        if (g.recipient == address(0) && secretHashOf(secret) != g.secretHash) return (false, 'BAD_SECRET');
        return (true, '');
    }
}
