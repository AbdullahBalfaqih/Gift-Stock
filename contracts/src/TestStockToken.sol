// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from '@openzeppelin/contracts/token/ERC20/ERC20.sol';
import {Ownable} from '@openzeppelin/contracts/access/Ownable.sol';

/// @notice TEST issuer token for Base Sepolia / local demos. Mirrors B20 read
///         semantics (decimals 8, WAD multiplier, balanceOfUI, memo transfers).
///         NOT a real security. Clearly labeled in name/symbol by the deployer.
contract TestStockToken is ERC20, Ownable {
    uint8 private immutable _dec;
    uint256 public multiplier = 1e18; // WAD, mirrors B20 uiMultiplier semantics

    event Memo(address indexed from, address indexed to, uint256 value, bytes32 indexed memo);
    event MultiplierUpdated(uint256 oldMultiplier, uint256 newMultiplier);

    constructor(string memory name_, string memory symbol_, uint8 decimals_, address admin)
        ERC20(name_, symbol_) Ownable(admin)
    {
        _dec = decimals_;
    }

    function decimals() public view override returns (uint8) { return _dec; }

    function mint(address to, uint256 amount) external onlyOwner { _mint(to, amount); }

    function setMultiplier(uint256 m) external onlyOwner {
        emit MultiplierUpdated(multiplier, m);
        multiplier = m;
    }

    function uiMultiplier() external view returns (uint256) { return multiplier; }
    function balanceOfUI(address a) external view returns (uint256) { return balanceOf(a) * multiplier / 1e18; }
    function totalSupplyUI() external view returns (uint256) { return totalSupply() * multiplier / 1e18; }

    function transferWithMemo(address to, uint256 value, bytes32 memo) external returns (bool) {
        _transfer(msg.sender, to, value);
        emit Memo(msg.sender, to, value, memo);
        return true;
    }
}
