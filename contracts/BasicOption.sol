// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.17;

// Uncomment this line to use console.log
// import "hardhat/console.sol";

// https://github.com/OpenZeppelin/openzeppelin-contracts/blob/master/contracts/token/ERC20/ERC20.sol
import {IERC20, IERC20Metadata, ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
// https://github.com/OpenZeppelin/openzeppelin-contracts/blob/master/contracts/token/ERC20/utils/SafeERC20.sol
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
// https://github.com/OpenZeppelin/openzeppelin-contracts/blob/master/contracts/token/ERC20/extensions/ERC4626.sol
import {ERC4626} from "@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol";

import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

import "./TestOracle.sol";

/**
 * @title BasicOption
 * @dev A short-put options vault implementing the ERC4626 tokenized vault standard.
 *
 * This contract allows users to deposit USDT and receive vault tokens (shares).
 * Market makers can initiate trades by setting a strike price and paying an options premium.
 * The vault sells put options to market makers, who pay the premium upfront and can settle
 * the trade after expiry based on the settlement price from an oracle.
 *
 * IMPORTANT: Decimal Handling
 * - Strike prices must be in oracle decimals (e.g., 8 decimals for Chainlink price feeds)
 * - Settlement prices from the oracle are in oracle decimals
 * - Premiums and payouts are in asset decimals (e.g., 6 decimals for USDT)
 * - Deposits and withdrawals are in asset decimals
 *
 * Vault Stages:
 * - PreTrade: Users can deposit assets, no active trade
 * - Trading: Active trade with market maker, users cannot deposit/withdraw
 * - PostSettlement: Trade completed, users can redeem shares for assets
 *
 */
contract BasicOption is ERC20, ERC4626 {
    using Math for uint256;
    using SafeERC20 for IERC20;

    // Custom errors for gas optimization
    error NotMarketMaker();
    error InvalidStage(VaultStage expected, VaultStage actual);
    error InvalidStrikePrice();
    error TradeNotExpired();
    error InvalidSettlementPrice();
    error InsufficientVaultAssets();
    error OnlyActiveMarketMaker();
    error DepositNotAllowed();
    error RedemptionNotAllowed();

    /**
     * @dev Emitted when a market maker starts a new trade
     * @param marketMaker The address of the market maker who initiated the trade
     * @param strikePrice The strike price set for the put option
     * @param premium The options premium paid by the market maker
     */
    event TradeStarted(
        address indexed marketMaker,
        uint256 indexed strikePrice,
        uint256 indexed premium
    );

    /**
     * @dev Emitted when a trade is settled after expiry
     * @param marketMaker The address of the market maker who settled the trade
     * @param strikePrice The original strike price of the option
     * @param settlementPrice The settlement price from the oracle
     * @param payoff The final payoff amount (can be negative for vault losses)
     */
    event TradeSettled(
        address indexed marketMaker,
        uint256 indexed strikePrice,
        int256 settlementPrice,
        uint256 indexed payoff
    );

    /**
     * @dev Enum representing the different stages of the vault lifecycle
     */
    enum VaultStage {
        PreTrade, /// @dev Users can deposit assets, no active trade
        Trading, /// @dev Active trade with market maker, users cannot deposit/withdraw
        Settlement, /// @dev Trade is being settled (not currently used)
        PostSettlement /// @dev Trade completed, users can redeem shares for assets
    }

    /**
     * @dev Optimized struct containing all trade-related information
     * Packed for gas efficiency: 256 + 256 + 256 + 256 + 160 = 1184 bits
     */
    struct Trade {
        uint256 strikePrice; /// @dev The strike price for the put option in oracle decimals (e.g., 8 decimals)
        uint256 tradeStartTime; /// @dev Timestamp when the trade started
        uint256 tradeExpiryTime; /// @dev Timestamp when the trade expires
        uint256 optionPremium; /// @dev The premium paid by the market maker in asset decimals (e.g., 6 decimals for USDT)
        address marketMaker; /// @dev The address of the market maker
    }

    /// @dev The maturity period of trades in days
    uint256 public immutable tradeMaturityInDays;

    /// @dev Mapping of whitelisted market maker addresses
    mapping(address => bool) public whitelistedMarketMakers;

    /// @dev The oracle contract providing settlement prices
    TestOracle public immutable underlyingAssetTestOracle;

    /// @dev Current stage of the vault
    VaultStage public currentStage = VaultStage.PreTrade;

    /// @dev Current active trade information
    Trade public trade;

    /**
     * @dev Constructor for the BasicOption vault
     * @param _name The name of the vault token
     * @param _symbol The symbol of the vault token
     * @param _depositAsset The ERC20 token used for deposits (e.g., USDT)
     * @param _underlyingAssetTestOracle The oracle providing settlement prices
     * @param _tradeMaturityInDays The maturity period for trades in days
     * @param _whitelistedMarketMakers Array of addresses that can act as market makers
     */
    constructor(
        string memory _name,
        string memory _symbol,
        ERC20 _depositAsset,
        TestOracle _underlyingAssetTestOracle,
        uint256 _tradeMaturityInDays,
        address[] memory _whitelistedMarketMakers
    ) ERC4626(_depositAsset) ERC20(_name, _symbol) {
        underlyingAssetTestOracle = _underlyingAssetTestOracle;
        tradeMaturityInDays = _tradeMaturityInDays;

        uint256 length = _whitelistedMarketMakers.length;
        for (uint256 i; i < length;) {
            whitelistedMarketMakers[_whitelistedMarketMakers[i]] = true;
            unchecked { ++i; }
        }
    }

    /**
     * @dev Modifier to restrict function access to whitelisted market makers only
     * @param _address The address to check
     */
    modifier onlyMarketMaker(address _address) {
        if (!whitelistedMarketMakers[_address]) revert NotMarketMaker();
        _;
    }

    /**
     * @dev Start the trading phase with a market maker
     *
     * This function allows a whitelisted market maker to initiate a put option trade.
     * The market maker sets the strike price and pays the calculated premium upfront.
     * The vault transitions from PreTrade to Trading stage.
     *
     * @param _strikePrice The strike price for the put option in oracle decimals (e.g., 8 decimals).
     *                     For example, to set a strike price of $50,000, pass 50000 * 10^8 = 5000000000000.
     *                     The strike price must be in the same decimal format as the oracle price feed.
     *
     * Requirements:
     * - Caller must be a whitelisted market maker
     * - Vault must be in PreTrade stage
     * - Strike price must be greater than 0
     * - Strike price must be in oracle decimals (same as underlyingAssetTestOracle.decimals())
     * - Market maker must have approved sufficient premium amount
     *
     * Emits a {TradeStarted} event
     */
    function tradeVault(uint256 _strikePrice) external onlyMarketMaker(msg.sender) {
        if (currentStage != VaultStage.PreTrade) {
            revert InvalidStage(VaultStage.PreTrade, currentStage);
        }
        if (_strikePrice == 0) revert InvalidStrikePrice();
        
        // Validate that strike price is in oracle decimals format
        if (_strikePrice < 10 ** underlyingAssetTestOracle.decimals()) {
            revert InvalidStrikePrice();
        }

        // Calculate the premium
        uint256 premium = getOptionsPremium();

        // Market maker must pay the premium upfront using SafeERC20
        IERC20(asset()).safeTransferFrom(msg.sender, address(this), premium);

        // Optimize storage writes by using a single struct assignment
        trade = Trade({
            marketMaker: msg.sender,
            strikePrice: _strikePrice,
            tradeStartTime: block.timestamp,
            tradeExpiryTime: block.timestamp + (tradeMaturityInDays * 1 days),
            optionPremium: premium
        });
        
        currentStage = VaultStage.Trading;

        emit TradeStarted(msg.sender, _strikePrice, premium);
    }

    /**
     * @dev Settle the vault trade after expiry
     *
     * This function calculates the final payoff based on the settlement price from the oracle.
     * If the settlement price is below the strike price, the vault must pay the market maker.
     * If the settlement price is above the strike price, the vault keeps the premium.
     * The vault transitions from Trading to PostSettlement stage.
     *
     * Payoff calculation:
     * - trade_pnl = MAX(strike_price - settlement_price, 0)
     * - payoff = options_premium - trade_pnl
     *
     * Requirements:
     * - Caller must be the active market maker
     * - Vault must be in Trading stage
     * - Trade must be expired
     * - Settlement price must be greater than 0
     * - Vault must have sufficient assets for payout (if loss scenario)
     *
     * Emits a {TradeSettled} event
     */
    function settleVault() external onlyMarketMaker(msg.sender) {
        if (currentStage != VaultStage.Trading) {
            revert InvalidStage(VaultStage.Trading, currentStage);
        }
        if (msg.sender != trade.marketMaker) revert OnlyActiveMarketMaker();
        if (block.timestamp < trade.tradeExpiryTime) revert TradeNotExpired();

        Trade memory currentTrade = trade;
        uint8 assetDecimals = IERC20Metadata(asset()).decimals();

        // Calculate the payoff using the provided formulas
        (, int256 settlementPrice, , , ) = underlyingAssetTestOracle.latestRoundData();
        if (settlementPrice <= 0) revert InvalidSettlementPrice();

        // Formula: trade_pnl = MAX(strike_price - settlement_price, 0)
        uint256 tradePL = calculateTradePL(currentTrade.strikePrice, settlementPrice);

        // Convert tradePL from oracle decimals to asset decimals
        uint256 tradePLInAssetDecimals = (tradePL * (10 ** assetDecimals)) / (10 ** underlyingAssetTestOracle.decimals());

        // Formula: payoff = options_premium - trade_pnl
        // Use int256 to handle negative payoffs properly
        int256 payoff = int256(currentTrade.optionPremium) - int256(tradePLInAssetDecimals);

        // Handle fund transfers based on payoff
        if (payoff <= 0) {
            // Vault made loss - must pay market maker the trade_pnl amount
            uint256 payoutAmount = tradePLInAssetDecimals;

            // Check if vault has sufficient assets to pay
            uint256 vaultAssets = totalAssets();
            if (vaultAssets < payoutAmount) revert InsufficientVaultAssets();

            // Transfer payout amount from vault to market maker using SafeERC20
            IERC20(asset()).safeTransfer(msg.sender, payoutAmount);
        }
        // If payoff > 0, vault made profit - keeps the premium (no additional transfers needed)

        // Update vault stage
        currentStage = VaultStage.PostSettlement;

        // Clear trade details to refund gas (delete storage slots)
        delete trade;

        emit TradeSettled(
            msg.sender,
            currentTrade.strikePrice,
            settlementPrice,
            uint256(payoff)
        );
    }

    /**
     * @dev Calculate the options premium based on trade maturity
     *
     * The premium is calculated using the formula: sqrt(100 * tradeMaturityInDays)
     * This provides a simple pricing model where longer maturities have higher premiums.
     *
     * @return The calculated options premium amount
     */
    function getOptionsPremium() public view returns (uint256) {
        uint256 basePremium  = Math.sqrt(100 * tradeMaturityInDays);
        uint8 assetDecimals = IERC20Metadata(asset()).decimals();
        return basePremium * (10 ** assetDecimals);
    }

    /**
     * @dev Calculate the trade profit/loss based on strike and settlement prices
     *
     * This function implements the formula: MAX(strike_price - settlement_price, 0)
     * For a put option, the payout is the difference between strike and settlement price,
     * but only if the settlement price is below the strike price.
     *
     * @param _strikePrice The strike price of the put option in oracle decimals (e.g., 8 decimals)
     * @param _settlementPrice The settlement price from the oracle in oracle decimals (e.g., 8 decimals)
     * @return The trade profit/loss amount in oracle decimals (always non-negative)
     */
    function calculateTradePL(
        uint256 _strikePrice,
        int256 _settlementPrice
    ) internal pure returns (uint256) {
        // Optimize: avoid unnecessary conversion if settlement price is negative
        if (_settlementPrice <= 0) return _strikePrice;
        
        // Convert strike price to int256 for the calculation
        int256 strikePriceInt = int256(_strikePrice);

        // Calculate: MAX(strike_price - settlement_price, 0)
        int256 difference = strikePriceInt - _settlementPrice;

        // Return MAX(difference, 0) as uint256
        return difference > 0 ? uint256(difference) : 0;
    }

    /**
     * @dev Get the current stage of the vault
     * @return The current VaultStage enum value
     */
    function getCurrentStage() public view returns (VaultStage) {
        return currentStage;
    }

    /**
     * @dev Check if an address is a whitelisted market maker
     * @param _address The address to check
     * @return True if the address is a whitelisted market maker, false otherwise
     */
    function isWhitelistedMarketMaker(address _address) public view returns (bool) {
        return whitelistedMarketMakers[_address];
    }

    /**
     * @dev Override decimals function to use ERC4626 decimals
     * @return The number of decimals for the vault token
     */
    function decimals() public view override(ERC20, ERC4626) returns (uint8) {
        return ERC4626.decimals();
    }

    /**
     * @dev Internal function to set the decimals offset for ERC4626
     * @return The decimals offset (12)
     */
    function _decimalsOffset() internal pure override returns (uint8) {
        return 12;
    }

    /**
     * @dev Override deposit function to restrict deposits to PreTrade stage only
     *
     * Users can only deposit assets before a trade is initiated.
     * Once a trade is active, deposits are disabled until settlement.
     *
     * @param assets The amount of assets to deposit
     * @param receiver The address to receive the vault shares
     * @return The number of shares minted to the receiver
     *
     * Requirements:
     * - Vault must be in PreTrade stage
     */
    function deposit(
        uint256 assets,
        address receiver
    ) public override returns (uint256) {
        if (currentStage != VaultStage.PreTrade) revert DepositNotAllowed();
        return super.deposit(assets, receiver);
    }

    /**
     * @dev Override redeem function to restrict redemptions to PostSettlement stage only
     *
     * Users can only redeem shares after a trade has been settled.
     * This ensures that the vault's final value is known before redemptions.
     *
     * @param shares The number of shares to redeem
     * @param receiver The address to receive the underlying assets
     * @param owner The address that owns the shares
     * @return The amount of underlying assets redeemed
     *
     * Requirements:
     * - Vault must be in PostSettlement stage
     */
    function redeem(
        uint256 shares,
        address receiver,
        address owner
    ) public override returns (uint256) {
        if (currentStage != VaultStage.PostSettlement) revert RedemptionNotAllowed();
        return super.redeem(shares, receiver, owner);
    }

    /**
     * @dev Override withdraw function to restrict withdrawals to PostSettlement stage only
     *
     * Users can only withdraw assets after a trade has been settled.
     * This ensures that the vault's final value is known before withdrawals.
     *
     * @param assets The amount of underlying assets to withdraw
     * @param receiver The address to receive the underlying assets
     * @param owner The address that owns the shares
     * @return The number of shares burned
     *
     * Requirements:
     * - Vault must be in PostSettlement stage
     */
    function withdraw(
        uint256 assets,
        address receiver,
        address owner
    ) public override returns (uint256) {
        if (currentStage != VaultStage.PostSettlement) revert RedemptionNotAllowed();
        return super.withdraw(assets, receiver, owner);
    }
}
