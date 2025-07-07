# Fork Tests for BasicOption Vault

This directory contains fork tests that test the BasicOption vault against real mainnet data using Hardhat's forking capabilities.

## Overview

The fork tests validate the vault's integration with:
- **Real Chainlink price feeds** on Ethereum mainnet
- **Real USDT token** contract on mainnet
- **Real market conditions** and price movements

## Prerequisites

1. **Environment Setup**: Create a `.env` file in the project root with:
   ```
   MAINNET_RPC_URL=your_mainnet_rpc_url_here
   ```

2. **RPC Provider**: You need access to an Ethereum mainnet RPC endpoint. You can use:
   - Alchemy
   - Infura
   - QuickNode
   - Or any other mainnet RPC provider

## Running the Tests

```bash
# Run all fork tests
npx hardhat test test/fork/basic-options.test.js

# Run with verbose output
npx hardhat test test/fork/basic-options.test.js --verbose
```

## Test Scenarios

### 1. Basic ETH/USD Price Feed Integration
- Tests the vault with real Chainlink ETH/USD price feed
- Validates deposit, trade initiation, and settlement workflow
- Uses current ETH price as strike price

### 2. Put Option Payoff Scenario
- Tests a realistic put option scenario where strike price is 20% above current ETH price
- Validates that the vault can handle market maker payouts when ETH price falls
- Ensures sufficient vault liquidity for potential losses

### 3. Chainlink Price Feed Validation
- Validates integration with real Chainlink oracle data
- Tests the complete vault lifecycle from deposit to settlement
- Ensures proper state transitions

## Test Structure

### Setup (beforeEach)
- **Network Forking**: Creates a fork of Ethereum mainnet
- **Whale Impersonation**: Impersonates a USDT whale to get test funds
- **Vault Deployment**: Deploys a fresh BasicOption vault for each test
- **Token Approvals**: Sets up USDT approvals for all test accounts

### Test Flow
1. **Deposit**: User deposits USDT into the vault
2. **Price Check**: Gets current ETH price from Chainlink
3. **Trade Initiation**: Market maker starts a put option trade
4. **Time Simulation**: Fast-forwards 7 days to simulate trade expiry
5. **Settlement**: Settles the trade using real price data
6. **Validation**: Verifies vault state transitions

## Key Features Tested

- **Real Price Feeds**: Integration with Chainlink ETH/USD oracle
- **Token Integration**: Real USDT token on mainnet
- **Vault Mechanics**: Deposit, trade, settlement workflow
- **State Management**: Proper vault stage transitions
- **Payoff Calculations**: Accurate put option payoff calculations
- **Liquidity Management**: Sufficient vault assets for payouts

## Configuration

### Price Feeds
Located in `constants/priceFeed.js`:
- `ETH_USD`: Mainnet Chainlink ETH/USD price feed
- `BTC_USD`: Mainnet Chainlink BTC/USD price feed
- Additional feeds available for testing

### Tokens
- `USDT`: Mainnet USDT token contract
- `USDC`: Mainnet USDC token contract
- Additional tokens available for testing

## Troubleshooting

### Common Issues

1. **RPC Rate Limits**: If you hit rate limits, consider using a paid RPC service
2. **Fork Block Number**: The fork uses the latest block by default
3. **Whale Balances**: If the USDT whale runs out of funds, update the whale address

### Debug Mode
To enable debug logging, uncomment the console.log statements in the test file.

## Gas Usage

The tests include gas reporting to help optimize the contract:
- **Deployment**: ~1.76M gas
- **Deposit**: ~123K gas
- **Trade Initiation**: ~193K gas
- **Settlement**: ~66K gas

## Security Considerations

- These tests use real mainnet data but in a forked environment
- No real funds are at risk during testing
- The tests validate the contract's behavior with real market conditions
- Always audit the contract before mainnet deployment 