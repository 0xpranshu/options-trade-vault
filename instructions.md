# Smart Contract Dev take home Exercise

# Test Overview
We're looking to see how well you can interpret requirements and deliver a solution that reflects clarity, and strong engineering practices. The ideal submission will be straightforward for users to operate and simple for developers to test, debug, and enhance.

Ensure there solution can be run locally and include the necessary tests

# Task Description
## ETH Short-Put Options Vault
You will be implementing a few methods for a basic options vault contract based on the tokenized vault standard (ERC-4626). Options can be structured as long put, long call, short put, or short call strategies; however, for this exercise, we will concentrate solely on the short-put approach.


The option vault will reflect the following trading parameters:
 - deposit asset [USDT]
 - asset: ERC-20 [tokens]
 - asset market price [based on provided oracle]
 - options style: [european]
 - maturity period: [1 day - 1 year]
 - options premium: create a method `getOptionsPremium` .

You have been given a starting smart contract that contains an empty ERC-4626 implementation and is already set up to interact with mock oracle contracts.

Options premium pricing formula:
```
options_premium = ( 100 * maturity_in_days ) ^ 0.5
```

Trade Profit and Loss (`trade_pnl`) formula:
```
MAX(strike_price - settlement_price, 0)
```

Options payoff formula:
```
payoff = options_premium - trade_pnl
```

## Vault Cycle Flow Architecture
### 1. Vault Creation
- Deploy and initialize your vault contract with the required structure and trading parameters.
### 2. Pre-Trade (Deposits)
- Users deposit USDT into the vault and receive vault tokens in return. This deposit functionality is already provided for you.
### 3. Trading Phase
- A Market Maker agrees to participate in the trade. Once confirmed, only this Market Maker is authorized to settle the trade at expiry.
- You are required to implement a method named `tradeVault` to handle this process.
### 4. Post-Expiration (Settlement)
- After the trade expires, calculate the payoff using the provided formula. Implement a method called `settleVault` to perform this calculation and execute the appropriate fund transfers.
- Only the Market Maker who entered the trade is permitted to settle.
### 5. Withdrawals
- Users can withdraw funds from the vault by redeeming their vault tokens.

## Example Vault
 - asset: wBTC
 - asset spot price: wBTC Oracle
 - settlement style: european
 - trade start date: July 1, 2023 at 2pm UTC
 - trade expiration date: July 15, 2023 at 2pm UTC
 - trade maturity: 14 days

# Submitting your exercise
1. **Zip your project folder:**
   - Ensure your project includes all source files, tests, and this instructions file.
   - From the root directory (`take_home_your_name`), zip the entire folder:
2. **Email your submission:**
   - Attach the zipped file (`take_home_your_name.zip`) to your email.
   - Use the subject line: "Solidity Take-Home Submission - [Your Name]".
   - Send to nelson.phillips@blockridge.com


# Bonus: Improvements with More Time
If you had additional time to work on this exercise, please briefly describe any improvements, features, or enhancements you would consider adding. This could include additional tests, documentation, optimizations, or other ideas you believe would strengthen your submission.
