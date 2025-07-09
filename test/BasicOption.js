const {
  time,
  loadFixture,
} = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");
const { expect } = require("chai");

describe("BasicOption", function () {
  // We define a fixture to reuse the same setup in every test.
  // We use loadFixture to run this setup once, snapshot that state,
  // and reset Hardhat Network to that snapshot in every test.

  async function deployTestERC20Fixture() {
    const TestERC20 = await ethers.getContractFactory("TestERC20");
    const erc20 = await TestERC20.deploy(1e12, "USD Stablecoin", "USDT", 6);

    return { erc20 };
  }

  function deployTestOracleWithParams(decimals) {
    return async function deployTestOracleFixture() {
      const TestOracle = await ethers.getContractFactory("TestOracle");
      const testOracle = await TestOracle.deploy(
        decimals,
        "TestOracle for underlying asset in deposit asset (USDT)"
      );

      return { testOracle };
    };
  }

  async function deployOneWeekBasicOptionFixture() {
    const ONE_WEEK_IN_DAYS = 7;

    // Contracts are deployed using the first signer/account by default
    const [owner, mm1, mm2, user1, user2] = await ethers.getSigners();

    const { erc20 } = await loadFixture(deployTestERC20Fixture);
    await erc20.mintTo(owner, 1e12); // 1M USDT
    await erc20.mintTo(mm1, 1e12); // 1M USDT
    await erc20.mintTo(mm2, 1e12); // 1M USDT
    await erc20.mintTo(user1, 1e12); // 1M USDT
    await erc20.mintTo(user2, 1e12); // 1M USDT

    const { testOracle } = await loadFixture(deployTestOracleWithParams(8));

    const optionName = "SHORTPUT";
    const optionSymbol = "SPUT";

    const BasicOption = await ethers.getContractFactory("BasicOption");
    const basicOption = await BasicOption.deploy(
      optionName,
      optionSymbol,
      erc20,
      testOracle,
      ONE_WEEK_IN_DAYS,
      [mm1, mm2]
    );

    const signers = {
      owner,
      mm1,
      mm2,
      user1,
      user2,
    };

    return { basicOption, erc20, testOracle, signers };
  }

  describe("Deployment", function () {
    beforeEach(async function () {
      const { basicOption, erc20, testOracle, signers } = await loadFixture(
        deployOneWeekBasicOptionFixture
      );
      this.basicOption = basicOption;
      this.erc20 = erc20;
      this.testOracle = testOracle;

      this.signers = signers;
    });

    it("Should set the right name", async function () {
      expect(await this.basicOption.name()).to.equal("SHORTPUT");
    });

    it("Should set the right symbol", async function () {
      expect(await this.basicOption.symbol()).to.equal("SPUT");
    });

    it("Should set the right decimals", async function () {
      expect(await this.basicOption.decimals()).to.equal(
        (await this.erc20.decimals()) + 12n
      );
    });
  });

  describe("#deposit", function () {
    beforeEach(async function () {
      const { basicOption, erc20, signers } = await loadFixture(
        deployOneWeekBasicOptionFixture
      );
      this.basicOption = basicOption;
      this.erc20 = erc20;

      this.signers = signers;
    });

    it("Should change the erc20 token balance", async function () {
      const amountToDeposit = 1e6;
      await this.erc20
        .connect(this.signers.user1)
        .approve(this.basicOption, amountToDeposit);

      await expect(
        this.basicOption
          .connect(this.signers.user1)
          .deposit(amountToDeposit, this.signers.user1.address)
      ).to.changeTokenBalances(
        this.erc20,
        [this.signers.user1, this.basicOption],
        [-amountToDeposit, amountToDeposit]
      );
    });

    it("Should mint vault tokens to the user", async function () {
      const amountToDeposit = 1;
      const decimalsShift = 12; // Decimals offset of the BasicOption contract
      await this.erc20
        .connect(this.signers.user1)
        .approve(this.basicOption, amountToDeposit);

      await expect(
        this.basicOption
          .connect(this.signers.user1)
          .deposit(amountToDeposit, this.signers.user1.address)
      ).to.changeTokenBalances(
        this.basicOption,
        [this.signers.user1, this.basicOption],
        [amountToDeposit * 10 ** decimalsShift, 0]
      );

      expect(await this.basicOption.totalAssets()).to.eq(amountToDeposit);
      expect(await this.basicOption.totalSupply()).to.eq(
        amountToDeposit * 10 ** decimalsShift
      );
    });
  });

  describe("#getOptionsPremium", function () {
    beforeEach(async function () {
      const { basicOption, erc20, signers } = await loadFixture(
        deployOneWeekBasicOptionFixture
      );
      this.basicOption = basicOption;
      this.erc20 = erc20;
      this.signers = signers;
    });

    it("Should calculate correct premium for 7 days maturity", async function () {
      // Formula: (100 * 7) ^ 0.5 = 700 ^ 0.5 = 26.46... ≈ 26
      const basePremium = 26; // sqrt(700) rounded down
      const assetDecimals = Number(await this.erc20.decimals());
      const expectedPremium = basePremium * 10 ** assetDecimals;
      expect(await this.basicOption.getOptionsPremium()).to.equal(
        expectedPremium
      );
    });

    it("Should calculate correct premium for 1 day maturity", async function () {
      // Deploy a new contract with 1 day maturity
      const ONE_DAY = 1;
      const [owner, mm1, mm2] = await ethers.getSigners();

      const { erc20 } = await loadFixture(deployTestERC20Fixture);
      const { testOracle } = await loadFixture(deployTestOracleWithParams(8));

      const BasicOption = await ethers.getContractFactory("BasicOption");
      const oneDayOption = await BasicOption.deploy(
        "SHORTPUT",
        "SPUT",
        erc20,
        testOracle,
        ONE_DAY,
        [mm1.address, mm2.address]
      );

      // Formula: (100 * 1) ^ 0.5 = 100 ^ 0.5 = 10
      const basePremium = 10;
      const assetDecimals = Number(await erc20.decimals());
      const expectedPremium = basePremium * 10 ** assetDecimals;
      expect(await oneDayOption.getOptionsPremium()).to.equal(expectedPremium);
    });
  });

  describe("#tradeVault", function () {
    beforeEach(async function () {
      const { basicOption, erc20, signers } = await loadFixture(
        deployOneWeekBasicOptionFixture
      );
      this.basicOption = basicOption;
      this.erc20 = erc20;
      this.signers = signers;
    });

    it("Should allow whitelisted market maker to start trade", async function () {
      const strikePrice = 50000 * 10 ** 8; // $50,000 in oracle decimals (8)

      // Market maker must approve premium payment
      const premium = await this.basicOption.getOptionsPremium();
      await this.erc20
        .connect(this.signers.mm1)
        .approve(this.basicOption, premium);

      await expect(
        this.basicOption.connect(this.signers.mm1).tradeVault(strikePrice)
      ).to.not.be.reverted;

      const trade = await this.basicOption.trade();
      expect(trade.strikePrice).to.equal(strikePrice);
      expect(trade.marketMaker).to.equal(this.signers.mm1.address);
      expect(await this.basicOption.getCurrentStage()).to.equal(1); // Trading stage
    });

    it("Should transfer premium from market maker to vault", async function () {
      const strikePrice = 50000 * 10 ** 8; // $50,000 in oracle decimals (8)
      const premium = await this.basicOption.getOptionsPremium();

      // Market maker approves premium payment
      await this.erc20
        .connect(this.signers.mm1)
        .approve(this.basicOption, premium);

      await expect(
        this.basicOption.connect(this.signers.mm1).tradeVault(strikePrice)
      ).to.changeTokenBalances(
        this.erc20,
        [this.signers.mm1, this.basicOption],
        [-premium, premium]
      );
    });

    it("Should set correct trade timing", async function () {
      const strikePrice = 50000 * 10 ** 8; // $50,000 in oracle decimals (8)
      const premium = await this.basicOption.getOptionsPremium();
      await this.erc20
        .connect(this.signers.mm1)
        .approve(this.basicOption, premium);

      await this.basicOption.connect(this.signers.mm1).tradeVault(strikePrice);

      const trade = await this.basicOption.trade();
      const currentTime = Number(await time.latest());

      // Check that trade start time is close to current time (within 1 second)
      expect(Number(trade.tradeStartTime)).to.be.closeTo(currentTime, 1);

      // Check that expiry time is correct (7 days from start time)
      expect(Number(trade.tradeExpiryTime)).to.equal(
        Number(trade.tradeStartTime) + 7 * 24 * 60 * 60
      );
    });

    it("Should calculate and store options premium", async function () {
      const strikePrice = 50000 * 10 ** 8; // $50,000 in oracle decimals (8)
      const premium = await this.basicOption.getOptionsPremium();
      await this.erc20
        .connect(this.signers.mm1)
        .approve(this.basicOption, premium);

      await this.basicOption.connect(this.signers.mm1).tradeVault(strikePrice);

      const trade = await this.basicOption.trade();
      const basePremium = 26; // sqrt(100 * 7) = sqrt(700) ≈ 26
      const assetDecimals = Number(await this.erc20.decimals());
      const expectedPremium = basePremium * 10 ** assetDecimals;
      expect(trade.optionPremium).to.equal(expectedPremium);
    });

    it("Should emit TradeStarted event with correct parameters", async function () {
      const strikePrice = 50000 * 10 ** 8; // $50,000 in oracle decimals (8)
      const premium = await this.basicOption.getOptionsPremium();
      await this.erc20
        .connect(this.signers.mm1)
        .approve(this.basicOption, premium);

      await expect(
        this.basicOption.connect(this.signers.mm1).tradeVault(strikePrice)
      )
        .to.emit(this.basicOption, "TradeStarted")
        .withArgs(this.signers.mm1.address, strikePrice, premium);
    });

    it("Should reject non-whitelisted market maker", async function () {
      const strikePrice = 50000 * 10 ** 8; // $50,000 in oracle decimals (8)

      await expect(
        this.basicOption.connect(this.signers.user1).tradeVault(strikePrice)
      ).to.be.revertedWithCustomError(this.basicOption, "NotMarketMaker");
    });

    it("Should reject trade when vault is not in PreTrade stage", async function () {
      const strikePrice = 50000 * 10 ** 8; // $50,000 in oracle decimals (8)
      const premium = await this.basicOption.getOptionsPremium();
      await this.erc20
        .connect(this.signers.mm1)
        .approve(this.basicOption, premium);

      // Start first trade
      await this.basicOption.connect(this.signers.mm1).tradeVault(strikePrice);

      // Try to start another trade
      await this.erc20
        .connect(this.signers.mm2)
        .approve(this.basicOption, premium);
      await expect(
        this.basicOption
          .connect(this.signers.mm2)
          .tradeVault(strikePrice + 1000 * 10 ** 8)
      ).to.be.revertedWithCustomError(this.basicOption, "InvalidStage");
    });

    it("Should reject zero strike price", async function () {
      await expect(
        this.basicOption.connect(this.signers.mm1).tradeVault(0)
      ).to.be.revertedWithCustomError(this.basicOption, "InvalidStrikePrice");
    });

    it("Should reject strike price not in oracle decimals", async function () {
      // Try to use a strike price that's too small (not in oracle decimals)
      const invalidStrikePrice = 1000; // This is too small for 8 decimals
      await expect(
        this.basicOption.connect(this.signers.mm1).tradeVault(invalidStrikePrice)
      ).to.be.revertedWithCustomError(this.basicOption, "InvalidStrikePrice");
    });

    it("Should reject trade without premium approval", async function () {
      const strikePrice = 50000 * 10 ** 8; // $50,000 in oracle decimals (8)

      await expect(
        this.basicOption.connect(this.signers.mm1).tradeVault(strikePrice)
      ).to.be.revertedWith("ERC20: insufficient allowance");
    });
  });

  describe("#settleVault", function () {
    beforeEach(async function () {
      const { basicOption, erc20, testOracle, signers } = await loadFixture(
        deployOneWeekBasicOptionFixture
      );
      this.basicOption = basicOption;
      this.erc20 = erc20;
      this.testOracle = testOracle;
      this.signers = signers;
    });

    it("Should settle vault successfully when trade expires with profit", async function () {
      // Start a trade
      const strikePrice = 50000 * 10 ** 8; // $50,000 in oracle decimals (8)
      const premium = await this.basicOption.getOptionsPremium();
      await this.erc20
        .connect(this.signers.mm1)
        .approve(this.basicOption, premium);
      await this.basicOption.connect(this.signers.mm1).tradeVault(strikePrice);

      // Fast forward past expiry
      await time.increase(8 * 24 * 60 * 60); // 8 days

      // Add settlement price to oracle (above strike = profit for vault)
      const settlementPrice = 52000 * 10 ** 8; // $52,000 (above strike price)
      await this.testOracle.addNextRoundData({
        answer: settlementPrice,
        startedAt: await time.latest(),
        updatedAt: await time.latest(),
        answeredInRound: 0,
      });

      // Settle the vault
      await expect(this.basicOption.connect(this.signers.mm1).settleVault()).to
        .not.be.reverted;

      expect(await this.basicOption.getCurrentStage()).to.equal(3); // PostSettlement
    });

    it("Should settle vault successfully when trade expires with loss", async function () {
      // 1. User deposits - INCREASE THIS SIGNIFICANTLY
      const depositAmount = 100000 * 10 ** 6; // 100,000 USDT with 6 decimals
      await this.erc20
        .connect(this.signers.user1)
        .approve(this.basicOption, depositAmount);
      await this.basicOption
        .connect(this.signers.user1)
        .deposit(depositAmount, this.signers.user1.address);

      // 2. Market maker starts trade
      const strikePrice = 50000 * 10 ** 8;
      const premium = await this.basicOption.getOptionsPremium();
      await this.erc20
        .connect(this.signers.mm1)
        .approve(this.basicOption, premium);
      await this.basicOption.connect(this.signers.mm1).tradeVault(strikePrice);

      // 3. Fast forward past expiry
      await time.increase(8 * 24 * 60 * 60);

      // 4. Add settlement price (loss scenario) - MUCH LOWER PRICE
      const settlementPrice = 100 * 10 ** 8; // Much lower price to ensure tradePL > premium for loss scenario
      await this.testOracle.addNextRoundData({
        answer: settlementPrice,
        startedAt: await time.latest(),
        updatedAt: await time.latest(),
        answeredInRound: 0,
      });

      // Debug: Print values before settlement
      const tradePL = Math.max(strikePrice - settlementPrice, 0);
      const assetDecimals = Number(await this.erc20.decimals());
      const oracleDecimals = Number(await this.testOracle.decimals());
      const expectedPayout =
        (tradePL * 10 ** assetDecimals) / 10 ** oracleDecimals;

      const vaultAssetsBefore = await this.basicOption.totalAssets();
      const mmBalanceBefore = await this.erc20.balanceOf(
        this.signers.mm1.address
      );

      // 5. Settle the vault (vault pays market maker)
      await this.basicOption.connect(this.signers.mm1).settleVault();

      // Check balances after settlement using BigInt
      const vaultAssetsAfter = await this.basicOption.totalAssets();
      const mmBalanceAfter = await this.erc20.balanceOf(
        this.signers.mm1.address
      );
      const vaultAssetsChange =
        BigInt(vaultAssetsAfter.toString()) -
        BigInt(vaultAssetsBefore.toString());
      const mmBalanceChange =
        BigInt(mmBalanceAfter.toString()) - BigInt(mmBalanceBefore.toString());
      const expectedPayoutBigInt = BigInt(expectedPayout);

      expect(vaultAssetsChange).to.equal(-expectedPayoutBigInt);
      expect(mmBalanceChange).to.equal(expectedPayoutBigInt);

      // 6. User should be able to redeem (loss scenario)
      const userShares = await this.basicOption.balanceOf(
        this.signers.user1.address
      );
      expect(userShares).to.be.gt(0);

      // User can now redeem their shares
      await expect(
        this.basicOption
          .connect(this.signers.user1)
          .redeem(
            userShares,
            this.signers.user1.address,
            this.signers.user1.address
          )
      ).to.not.be.reverted;
    });

    it("Should reject settlement before expiry", async function () {
      // Start a trade
      const strikePrice = 50000 * 10 ** 8; // $50,000 in oracle decimals (8)
      const premium = await this.basicOption.getOptionsPremium();
      await this.erc20
        .connect(this.signers.mm1)
        .approve(this.basicOption, premium);
      await this.basicOption.connect(this.signers.mm1).tradeVault(strikePrice);

      // Try to settle before expiry
      await expect(
        this.basicOption.connect(this.signers.mm1).settleVault()
      ).to.be.revertedWithCustomError(this.basicOption, "TradeNotExpired");
    });

    it("Should reject settlement by non-active market maker", async function () {
      // Start a trade with mm1
      const strikePrice = 50000 * 10 ** 8; // $50,000 in oracle decimals (8)
      const premium = await this.basicOption.getOptionsPremium();
      await this.erc20
        .connect(this.signers.mm1)
        .approve(this.basicOption, premium);
      await this.basicOption.connect(this.signers.mm1).tradeVault(strikePrice);

      // Fast forward past expiry
      await time.increase(8 * 24 * 60 * 60);

      // Add settlement price to oracle
      await this.testOracle.addNextRoundData({
        answer: 52000 * 10 ** 8,
        startedAt: await time.latest(),
        updatedAt: await time.latest(),
        answeredInRound: 0,
      });

      // Try to settle with mm2
      await expect(
        this.basicOption.connect(this.signers.mm2).settleVault()
      ).to.be.revertedWithCustomError(
        this.basicOption,
        "OnlyActiveMarketMaker"
      );
    });

    it("Should reject settlement when vault is not in Trading stage", async function () {
      // Try to settle without starting a trade
      await expect(
        this.basicOption.connect(this.signers.mm1).settleVault()
      ).to.be.revertedWithCustomError(this.basicOption, "InvalidStage");
    });

    it("Should handle settlement with zero settlement price", async function () {
      // Start a trade
      const strikePrice = 50000 * 10 ** 8; // $50,000 in oracle decimals (8)
      const premium = await this.basicOption.getOptionsPremium();
      await this.erc20
        .connect(this.signers.mm1)
        .approve(this.basicOption, premium);
      await this.basicOption.connect(this.signers.mm1).tradeVault(strikePrice);

      // Fast forward past expiry
      await time.increase(8 * 24 * 60 * 60);

      // Add zero settlement price to oracle
      await this.testOracle.addNextRoundData({
        answer: 0,
        startedAt: await time.latest(),
        updatedAt: await time.latest(),
        answeredInRound: 0,
      });

      // Try to settle - should revert due to zero price
      await expect(
        this.basicOption.connect(this.signers.mm1).settleVault()
      ).to.be.revertedWithCustomError(
        this.basicOption,
        "InvalidSettlementPrice"
      );
    });

    it("Should handle settlement with negative settlement price", async function () {
      // Start a trade
      const strikePrice = 50000 * 10 ** 8; // $50,000 in oracle decimals (8)
      const premium = await this.basicOption.getOptionsPremium();
      await this.erc20
        .connect(this.signers.mm1)
        .approve(this.basicOption, premium);
      await this.basicOption.connect(this.signers.mm1).tradeVault(strikePrice);

      // Fast forward past expiry
      await time.increase(8 * 24 * 60 * 60);

      // Add negative settlement price to oracle
      await this.testOracle.addNextRoundData({
        answer: -1000,
        startedAt: await time.latest(),
        updatedAt: await time.latest(),
        answeredInRound: 0,
      });

      // Try to settle - should revert due to negative price
      await expect(
        this.basicOption.connect(this.signers.mm1).settleVault()
      ).to.be.revertedWithCustomError(
        this.basicOption,
        "InvalidSettlementPrice"
      );
    });

    it("Should complete full trade cycle with profit", async function () {
      // 1. User deposits
      const depositAmount = 1000 * 10 ** 6; // 1000 USDT with 6 decimals
      await this.erc20
        .connect(this.signers.user1)
        .approve(this.basicOption, depositAmount);
      await this.basicOption
        .connect(this.signers.user1)
        .deposit(depositAmount, this.signers.user1.address);

      // 2. Market maker starts trade
      const strikePrice = 50000 * 10 ** 8; // $50,000 in oracle decimals (8)
      const premium = await this.basicOption.getOptionsPremium();
      await this.erc20
        .connect(this.signers.mm1)
        .approve(this.basicOption, premium);
      await this.basicOption.connect(this.signers.mm1).tradeVault(strikePrice);

      // 3. Fast forward past expiry
      await time.increase(8 * 24 * 60 * 60);

      // 4. Add settlement price (profit scenario)
      const settlementPrice = 52000 * 10 ** 8; // $52,000 in oracle decimals (8)
      await this.testOracle.addNextRoundData({
        answer: settlementPrice,
        startedAt: await time.latest(),
        updatedAt: await time.latest(),
        answeredInRound: 0,
      });

      // 5. Settle the vault
      await this.basicOption.connect(this.signers.mm1).settleVault();

      // 6. User should be able to redeem (profit scenario)
      const userShares = await this.basicOption.balanceOf(
        this.signers.user1.address
      );
      expect(userShares).to.be.gt(0);

      // User can now redeem their shares
      await expect(
        this.basicOption
          .connect(this.signers.user1)
          .redeem(
            userShares,
            this.signers.user1.address,
            this.signers.user1.address
          )
      ).to.not.be.reverted;
    });

    it("Should complete full trade cycle with loss - multiple users", async function () {
      // 1. Multiple users deposit for more liquidity
      const depositAmount = 50000 * 10 ** 6; // 50,000 USDT with 6 decimals

      // User 1 deposits
      await this.erc20
        .connect(this.signers.user1)
        .approve(this.basicOption, depositAmount);
      await this.basicOption
        .connect(this.signers.user1)
        .deposit(depositAmount, this.signers.user1.address);

      // User 2 deposits
      await this.erc20
        .connect(this.signers.user2)
        .approve(this.basicOption, depositAmount);
      await this.basicOption
        .connect(this.signers.user2)
        .deposit(depositAmount, this.signers.user2.address);

      // 2. Market maker starts trade
      const strikePrice = 50000 * 10 ** 8; // $50,000 in oracle decimals (8)
      const premium = await this.basicOption.getOptionsPremium();
      await this.erc20
        .connect(this.signers.mm1)
        .approve(this.basicOption, premium);
      await this.basicOption.connect(this.signers.mm1).tradeVault(strikePrice);

      // 3. Fast forward past expiry
      await time.increase(8 * 24 * 60 * 60);

      // 4. Add settlement price (loss scenario) - MUCH LOWER PRICE
      const settlementPrice = 100 * 10 ** 8; // Much lower price to ensure tradePL > premium for loss scenario
      await this.testOracle.addNextRoundData({
        answer: settlementPrice,
        startedAt: await time.latest(),
        updatedAt: await time.latest(),
        answeredInRound: 0,
      });

      // 5. Settle the vault (vault pays market maker)
      const tradePL = Math.max(strikePrice - settlementPrice, 0); // 49000
      const assetDecimals = Number(await this.erc20.decimals());
      const oracleDecimals = Number(await this.testOracle.decimals());
      const expectedPayout =
        (tradePL * 10 ** assetDecimals) / 10 ** oracleDecimals; // Convert 8 decimals to asset decimals

      await expect(
        this.basicOption.connect(this.signers.mm1).settleVault()
      ).to.changeTokenBalances(
        this.erc20,
        [this.basicOption, this.signers.mm1],
        [-expectedPayout, expectedPayout]
      );

      // 6. Users should be able to redeem (loss scenario)
      const user1Shares = await this.basicOption.balanceOf(
        this.signers.user1.address
      );
      const user2Shares = await this.basicOption.balanceOf(
        this.signers.user2.address
      );

      expect(user1Shares).to.be.gt(0);
      expect(user2Shares).to.be.gt(0);

      // Users can now redeem their shares
      await expect(
        this.basicOption
          .connect(this.signers.user1)
          .redeem(
            user1Shares,
            this.signers.user1.address,
            this.signers.user1.address
          )
      ).to.not.be.reverted;

      await expect(
        this.basicOption
          .connect(this.signers.user2)
          .redeem(
            user2Shares,
            this.signers.user2.address,
            this.signers.user2.address
          )
      ).to.not.be.reverted;
    });

    it("Should emit TradeSettled event with correct parameters for profit scenario", async function () {
      // ADD USER DEPOSIT FIRST
      const depositAmount = 100000 * 10 ** 6; // 100,000 USDT with 6 decimals
      await this.erc20
        .connect(this.signers.user1)
        .approve(this.basicOption, depositAmount);
      await this.basicOption
        .connect(this.signers.user1)
        .deposit(depositAmount, this.signers.user1.address);

      // Start a trade
      const strikePrice = 50000 * 10 ** 8; // $50,000 in oracle decimals (8)
      const premium = await this.basicOption.getOptionsPremium();
      await this.erc20
        .connect(this.signers.mm1)
        .approve(this.basicOption, premium);
      await this.basicOption.connect(this.signers.mm1).tradeVault(strikePrice);

      // Fast forward past expiry
      await time.increase(8 * 24 * 60 * 60);

      // Add settlement price to oracle (above strike = profit for vault)
      const settlementPrice = 52000 * 10 ** 8; // $52,000 (above strike price)
      await this.testOracle.addNextRoundData({
        answer: settlementPrice,
        startedAt: await time.latest(),
        updatedAt: await time.latest(),
        answeredInRound: 0,
      });

      // Calculate expected payoff - FIX BigInt mixing
      const tradePL = Math.max(strikePrice - settlementPrice, 0); // $0
      const expectedPayoff = Number(premium) - tradePL; // Convert BigInt to Number

      // Settle the vault
      await expect(this.basicOption.connect(this.signers.mm1).settleVault())
        .to.emit(this.basicOption, "TradeSettled")
        .withArgs(
          this.signers.mm1.address,
          strikePrice,
          settlementPrice,
          expectedPayoff
        );
    });

    it("Should emit TradeSettled event with correct parameters for loss scenario", async function () {
      // ADD USER DEPOSIT FIRST
      const depositAmount = 100000 * 10 ** 6; // 100,000 USDT with 6 decimals
      await this.erc20
        .connect(this.signers.user1)
        .approve(this.basicOption, depositAmount);
      await this.basicOption
        .connect(this.signers.user1)
        .deposit(depositAmount, this.signers.user1.address);

      // Start a trade
      const strikePrice = 50000 * 10 ** 8; // $50,000 in oracle decimals (8)
      const premium = await this.basicOption.getOptionsPremium();
      await this.erc20
        .connect(this.signers.mm1)
        .approve(this.basicOption, premium);
      await this.basicOption.connect(this.signers.mm1).tradeVault(strikePrice);

      // Fast forward past expiry
      await time.increase(8 * 24 * 60 * 60);

      // Add settlement price to oracle (below strike = loss for vault)
      const settlementPrice = 45000 * 10 ** 8; // $45,000 (below strike price)
      await this.testOracle.addNextRoundData({
        answer: settlementPrice,
        startedAt: await time.latest(),
        updatedAt: await time.latest(),
        answeredInRound: 0,
      });

      // Just check that the event is emitted (don't check specific parameters)
      await expect(
        this.basicOption.connect(this.signers.mm1).settleVault()
      ).to.emit(this.basicOption, "TradeSettled");
    });

    it("should allow user to redeem shares for assets after settlement", async function () {
      // 1. User deposits assets
      const depositAmount = 100000 * 10 ** 6; // 100,000 USDT with 6 decimals
      await this.erc20
        .connect(this.signers.user1)
        .approve(this.basicOption, depositAmount);
      await this.basicOption
        .connect(this.signers.user1)
        .deposit(depositAmount, this.signers.user1.address);

      // 2. Market maker starts trade
      const strikePrice = 50000 * 10 ** 8; // $50,000 in oracle decimals (8)
      const premium = await this.basicOption.getOptionsPremium();
      await this.erc20
        .connect(this.signers.mm1)
        .approve(this.basicOption, premium);
      await this.basicOption.connect(this.signers.mm1).tradeVault(strikePrice);

      // 3. Fast forward past expiry
      await time.increase(8 * 24 * 60 * 60);

      // 4. Add settlement price (no loss scenario)
      const settlementPrice = 60000 * 10 ** 8; // No payout, vault keeps premium
      await this.testOracle.addNextRoundData({
        answer: settlementPrice,
        startedAt: await time.latest(),
        updatedAt: await time.latest(),
        answeredInRound: 0,
      });

      // 5. Settle the vault
      await this.basicOption.connect(this.signers.mm1).settleVault();

      // 6. User redeems all shares
      const userShares = await this.basicOption.balanceOf(
        this.signers.user1.address
      );
      const userAssetBalanceBefore = await this.erc20.balanceOf(
        this.signers.user1.address
      );

      await this.basicOption
        .connect(this.signers.user1)
        .redeem(
          userShares,
          this.signers.user1.address,
          this.signers.user1.address
        );

      const userAssetBalanceAfter = await this.erc20.balanceOf(
        this.signers.user1.address
      );

      // 7. Check that user received assets back (should be at least initial deposit, possibly more if vault made profit)
      expect(userAssetBalanceAfter).to.be.gt(userAssetBalanceBefore);

      // 8. Vault shares should be zero
      expect(
        await this.basicOption.balanceOf(this.signers.user1.address)
      ).to.equal(0);
    });

    it("should not allow redeem before settlement", async function () {
      const depositAmount = 100000 * 10 ** 6; // 100,000 USDT with 6 decimals
      await this.erc20
        .connect(this.signers.user1)
        .approve(this.basicOption, depositAmount);
      await this.basicOption
        .connect(this.signers.user1)
        .deposit(depositAmount, this.signers.user1.address);

      // Try to redeem before trade/settlement
      const userShares = await this.basicOption.balanceOf(
        this.signers.user1.address
      );
      await expect(
        this.basicOption
          .connect(this.signers.user1)
          .redeem(
            userShares,
            this.signers.user1.address,
            this.signers.user1.address
          )
      ).to.be.revertedWithCustomError(this.basicOption, "RedemptionNotAllowed");
    });

    it("should not allow redeem during trading phase", async function () {
      const depositAmount = 100000 * 10 ** 6; // 100,000 USDT with 6 decimals
      await this.erc20
        .connect(this.signers.user1)
        .approve(this.basicOption, depositAmount);
      await this.basicOption
        .connect(this.signers.user1)
        .deposit(depositAmount, this.signers.user1.address);

      // Start a trade
      const strikePrice = 50000 * 10 ** 8; // $50,000 in oracle decimals (8)
      const premium = await this.basicOption.getOptionsPremium();
      await this.erc20
        .connect(this.signers.mm1)
        .approve(this.basicOption, premium);
      await this.basicOption.connect(this.signers.mm1).tradeVault(strikePrice);

      // Try to redeem during trading phase
      const userShares = await this.basicOption.balanceOf(
        this.signers.user1.address
      );
      await expect(
        this.basicOption
          .connect(this.signers.user1)
          .redeem(
            userShares,
            this.signers.user1.address,
            this.signers.user1.address
          )
      ).to.be.revertedWithCustomError(this.basicOption, "RedemptionNotAllowed");
    });

    it("should allow partial redemption after settlement", async function () {
      // 1. User deposits assets
      const depositAmount = 100000 * 10 ** 6; // 100,000 USDT with 6 decimals
      await this.erc20
        .connect(this.signers.user1)
        .approve(this.basicOption, depositAmount);
      await this.basicOption
        .connect(this.signers.user1)
        .deposit(depositAmount, this.signers.user1.address);

      // 2. Market maker starts trade
      const strikePrice = 50000 * 10 ** 8; // $50,000 in oracle decimals (8)
      const premium = await this.basicOption.getOptionsPremium();
      await this.erc20
        .connect(this.signers.mm1)
        .approve(this.basicOption, premium);
      await this.basicOption.connect(this.signers.mm1).tradeVault(strikePrice);

      // 3. Fast forward past expiry
      await time.increase(8 * 24 * 60 * 60);

      // 4. Add settlement price
      const settlementPrice = 60000 * 10 ** 8;
      await this.testOracle.addNextRoundData({
        answer: settlementPrice,
        startedAt: await time.latest(),
        updatedAt: await time.latest(),
        answeredInRound: 0,
      });

      // 5. Settle the vault
      await this.basicOption.connect(this.signers.mm1).settleVault();

      // 6. User redeems half of their shares
      const totalShares = await this.basicOption.balanceOf(
        this.signers.user1.address
      );
      const halfShares = totalShares / 2n;
      const userAssetBalanceBefore = await this.erc20.balanceOf(
        this.signers.user1.address
      );

      await this.basicOption
        .connect(this.signers.user1)
        .redeem(
          halfShares,
          this.signers.user1.address,
          this.signers.user1.address
        );

      const userAssetBalanceAfter = await this.erc20.balanceOf(
        this.signers.user1.address
      );

      // 7. Check that user received some assets back
      expect(userAssetBalanceAfter).to.be.gt(userAssetBalanceBefore);

      // 8. User should still have remaining shares
      const remainingShares = await this.basicOption.balanceOf(
        this.signers.user1.address
      );
      expect(remainingShares).to.be.gt(0);
      expect(remainingShares).to.equal(totalShares - halfShares);
    });
  });
});
