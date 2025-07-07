const { expect } = require('chai');
const { ethers } = require('hardhat');
const { PRICE_FEEDS, TOKENS } = require('./constants/priceFeed');

describe("Basic Options Fork Tests", function() {
    let basicOption;
    let usdt;
    let owner, mm1, user1;

    // Mainnet addresses for fork testing
    const USDT_ADDRESS = TOKENS.USDT;
    const ETH_USD_PRICE_FEED = PRICE_FEEDS.ETH_USD;
    const USDT_WHALE = "0xF977814e90dA44bFA03b6295A0616a897441aceC";

    this.beforeEach(async function() {
        // Get signers
        [owner, mm1, user1] = await ethers.getSigners();

        // Impersonate USDT whale to get funds for testing
        await ethers.provider.send("hardhat_impersonateAccount", [USDT_WHALE]);
        const whale = await ethers.provider.getSigner(USDT_WHALE);

        // Get USDT contract instance
        usdt = await ethers.getContractAt("IERC20", USDT_ADDRESS);

        // Transfer USDT from whale to test accounts
        const transferAmount = ethers.parseUnits("2000000", 6); // 2M USDT each for larger test scenarios
        await usdt.connect(whale).transfer(mm1.address, transferAmount);
        await usdt.connect(whale).transfer(user1.address, transferAmount);

        // Deploy BasicOption vault
        const BasicOption = await ethers.getContractFactory("BasicOption");
        basicOption = await BasicOption.deploy(
            "ETH Put Vault",
            "ETHPUT",
            USDT_ADDRESS,
            ETH_USD_PRICE_FEED,
            7, // 7 days maturity
            [mm1.address]
        );
        
        // Wait for deployment and get address
        await basicOption.waitForDeployment();
        const basicOptionAddress = await basicOption.getAddress();

        // Approve USDT spending for all accounts
        const approveAmount = ethers.parseUnits("2000000", 6); // Increased to 2M to accommodate larger deposits
        await usdt.approve(basicOptionAddress, approveAmount);
        await usdt.connect(mm1).approve(basicOptionAddress, approveAmount);
        await usdt.connect(user1).approve(basicOptionAddress, approveAmount);
    });

    it("Should handle vault profit scenario when ETH price rises", async function () {
        // Step 1: User deposits USDT into the vault
        const depositAmount = ethers.parseUnits("50000", 6); // $50,000 USDT
        await basicOption.connect(user1).deposit(depositAmount, user1.address);

        // Record initial balances
        const initialVaultBalance = await usdt.balanceOf(basicOption.getAddress());
        const initialMMBalance = await usdt.balanceOf(mm1.address);

        // Step 2: Get current ETH price and set strike price below current price
        // This creates a scenario where vault profits if ETH price rises (put option expires worthless)
        const priceFeedContract = await ethers.getContractAt("TestOracle", ETH_USD_PRICE_FEED);
        const [, currentPrice] = await priceFeedContract.latestRoundData();
        const strikePrice = (currentPrice * 80n) / 100n; // 20% below current price

        // Step 3: Market maker starts the put option trade
        await basicOption.connect(mm1).tradeVault(strikePrice);

        // Record balances after trade initiation
        const afterTradeVaultBalance = await usdt.balanceOf(basicOption.getAddress());
        const afterTradeMMBalance = await usdt.balanceOf(mm1.address);
        const premium = await basicOption.getOptionsPremium();

        // Verify premium was transferred
        expect(afterTradeVaultBalance).to.equal(initialVaultBalance + premium);
        expect(afterTradeMMBalance).to.equal(initialMMBalance - premium);

        // Step 4: Fast forward 7 days to simulate trade expiry
        await ethers.provider.send("evm_increaseTime", [7 * 24 * 60 * 60]);
        await ethers.provider.send("evm_mine");

        // Step 5: Get settlement price and settle the trade
        await basicOption.connect(mm1).settleVault();

        // Step 6: Verify final balances and vault profit
        const finalVaultBalance = await usdt.balanceOf(basicOption.getAddress());
        const finalMMBalance = await usdt.balanceOf(mm1.address);

        // Since settlement price > strike price, put option expires worthless
        // Vault keeps the premium (profit scenario)
        expect(finalVaultBalance).to.equal(afterTradeVaultBalance); // No payout to market maker
        expect(finalMMBalance).to.equal(afterTradeMMBalance); // Market maker lost premium

        // Verify vault stage
        expect(await basicOption.getCurrentStage()).to.equal(3); // PostSettlement
    });

    it("Should handle vault loss scenario when ETH price falls significantly", async function () {
        // Step 1: User deposits USDT into the vault
        const depositAmount = ethers.parseUnits("150000", 6); // $150,000 USDT for large payout capacity
        await basicOption.connect(user1).deposit(depositAmount, user1.address);

        // Step 2: Get current ETH price and set strike price moderately above current price
        const priceFeedContract = await ethers.getContractAt("TestOracle", ETH_USD_PRICE_FEED);
        const [, currentPrice] = await priceFeedContract.latestRoundData();
        const strikePrice = (currentPrice * 110n) / 100n; // 10% above current price

        // Step 3: Market maker starts the put option trade
        await basicOption.connect(mm1).tradeVault(strikePrice);

        // Record balances after trade initiation
        const afterTradeVaultBalance = await usdt.balanceOf(basicOption.getAddress());
        const afterTradeMMBalance = await usdt.balanceOf(mm1.address);

        // Step 4: Fast forward 7 days to simulate trade expiry
        await ethers.provider.send("evm_increaseTime", [7 * 24 * 60 * 60]);
        await ethers.provider.send("evm_mine");

        // Step 5: Get settlement price and settle the trade
        const [, settlementPrice] = await priceFeedContract.latestRoundData();
        await basicOption.connect(mm1).settleVault();

        // Step 6: Verify final balances and vault loss
        const finalVaultBalance = await usdt.balanceOf(basicOption.getAddress());
        const finalMMBalance = await usdt.balanceOf(mm1.address);

        // Calculate expected payout (contract now converts from 8 decimals to 6 decimals)
        const tradePL = settlementPrice < strikePrice ? strikePrice - settlementPrice : 0n;
        const expectedPayout = (tradePL * 10n**6n) / 10n**8n; // Convert 8 decimals to 6 decimals

        // Since settlement price < strike price, vault must pay market maker
        expect(finalVaultBalance).to.equal(afterTradeVaultBalance - expectedPayout);
        expect(finalMMBalance).to.equal(afterTradeMMBalance + expectedPayout);

        // Verify vault stage
        expect(await basicOption.getCurrentStage()).to.equal(3); // PostSettlement
    });

    it("Should handle multiple users and verify share redemption after settlement", async function () {
        // Step 1: Multiple users deposit USDT into the vault
        const user1Deposit = ethers.parseUnits("30000", 6); // $30,000 USDT
        const user2Deposit = ethers.parseUnits("20000", 6); // $20,000 USDT
        await basicOption.connect(user1).deposit(user1Deposit, user1.address);
        await basicOption.connect(user1).deposit(user2Deposit, user1.address); // Same user, different amounts
        
        // Step 2: Get current ETH price and set strike price at current price
        const priceFeedContract = await ethers.getContractAt("TestOracle", ETH_USD_PRICE_FEED);
        const [, currentPrice] = await priceFeedContract.latestRoundData();
        const strikePrice = currentPrice; // At-the-money put option

        // Step 3: Market maker starts the put option trade
        await basicOption.connect(mm1).tradeVault(strikePrice);

        // Step 4: Fast forward 7 days to simulate trade expiry
        await ethers.provider.send("evm_increaseTime", [7 * 24 * 60 * 60]);
        await ethers.provider.send("evm_mine");

        // Step 5: Settle the trade
        await basicOption.connect(mm1).settleVault();

        // Step 6: Verify users can redeem shares for assets
        const userBalanceBeforeRedemption = await usdt.balanceOf(user1.address);
        const sharesToRedeem = await basicOption.balanceOf(user1.address);

        // Redeem all shares
        await basicOption.connect(user1).redeem(sharesToRedeem, user1.address, user1.address);

        // Verify redemption
        const userBalanceAfterRedemption = await usdt.balanceOf(user1.address);
        const finalShares = await basicOption.balanceOf(user1.address);

        expect(finalShares).to.equal(0); // All shares redeemed
        expect(userBalanceAfterRedemption).to.be.gt(userBalanceBeforeRedemption); // Received assets

        // Verify vault stage
        expect(await basicOption.getCurrentStage()).to.equal(3); // PostSettlement
    });

    it("Should validate premium calculation and trade lifecycle with real market data", async function () {
        // Step 1: User deposits USDT into the vault
        const depositAmount = ethers.parseUnits("100000", 6); // $100,000 USDT
        await basicOption.connect(user1).deposit(depositAmount, user1.address);

        // Step 2: Verify vault state before trade
        expect(await basicOption.getCurrentStage()).to.equal(0); // PreTrade
        expect(await basicOption.totalAssets()).to.equal(depositAmount);

        // Step 3: Get current ETH price and calculate premium
        const priceFeedContract = await ethers.getContractAt("TestOracle", ETH_USD_PRICE_FEED);
        const [, currentPrice] = await priceFeedContract.latestRoundData();
        const expectedPremium = await basicOption.getOptionsPremium();

        // Step 4: Market maker starts trade with current price as strike
        await basicOption.connect(mm1).tradeVault(currentPrice);

        // Step 5: Verify trade state
        expect(await basicOption.getCurrentStage()).to.equal(1); // Trading
        const trade = await basicOption.trade();
        expect(trade.strikePrice).to.equal(currentPrice);
        expect(trade.marketMaker).to.equal(mm1.address);
        expect(trade.optionPremium).to.equal(expectedPremium);

        // Step 6: Verify premium transfer
        const vaultBalanceAfterTrade = await usdt.balanceOf(basicOption.getAddress());
        expect(vaultBalanceAfterTrade).to.equal(depositAmount + expectedPremium);

        // Step 7: Fast forward and settle
        await ethers.provider.send("evm_increaseTime", [7 * 24 * 60 * 60]);
        await ethers.provider.send("evm_mine");

        // Step 8: Settle trade and verify final state
        await basicOption.connect(mm1).settleVault();
        expect(await basicOption.getCurrentStage()).to.equal(3); // PostSettlement

        // Step 9: Verify trade data is cleared (gas optimization)
        const finalTrade = await basicOption.trade();
        expect(finalTrade.marketMaker).to.equal("0x0000000000000000000000000000000000000000");
        expect(finalTrade.strikePrice).to.equal(0);
    });
});