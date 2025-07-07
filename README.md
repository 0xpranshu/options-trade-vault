# BasicOption - Short-Put Options Vault

A decentralized short-put options vault implementing the ERC-4626 tokenized vault standard. This project allows users to deposit USDT and market makers to trade put options with real Chainlink price feeds.

## Overview

The BasicOption vault is a DeFi protocol that enables:
- **User Deposits**: Users can deposit USDT and receive vault tokens (shares)
- **Market Maker Trading**: Whitelisted market makers can initiate put option trades
- **Real Price Feeds**: Integration with Chainlink oracles for settlement prices
- **Automated Settlement**: Options automatically settle after maturity period
- **ERC-4626 Compliance**: Standard tokenized vault interface for compatibility

## Features

- **Short-Put Options**: Market makers can sell put options to the vault
- **Real Oracle Integration**: Uses Chainlink price feeds for settlement
- **Gas Optimized**: Custom errors, immutable variables, and storage optimization
- **Security Focused**: Comprehensive access controls and validation
- **Fork Testing**: Real mainnet testing with actual price feeds and tokens

## Project Structure

```
├── contracts/
│   ├── BasicOption.sol          # Main vault contract
│   ├── TestOracle.sol           # Oracle interface for testing
│   └── TestERC20.sol            # Test token contract
├── test/
│   ├── BasicOption.js           # Unit tests
│   └── fork/                    # Fork tests with real mainnet data
│       ├── basic-options.test.js
│       ├── constants/
│       │   └── priceFeed.js     # Price feed addresses
│       └── README.md            # Fork testing documentation
├── scripts/
│   └── deploy.js                # Deployment script
├── hardhat.config.js            # Hardhat configuration
└── package.json                 # Dependencies
```

## Prerequisites

- Node.js (v16 or higher)
- npm or yarn
- Access to Ethereum mainnet RPC endpoint (for fork testing)

## Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd take_home_your_name
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Set up environment variables**
   Create a `.env` file in the project root by copying `.env.example`:
   ```bash
   cp .env.example .env
   ```
   
   Then edit `.env` and add your actual values:
   - `MAINNET_RPC_URL`: Your Ethereum mainnet RPC endpoint (required for fork testing)
   - `COINMARKETCAP_API_KEY`: Your CoinMarketCap API key (optional, for gas reporting)
   - `PRIVATE_KEY`: Your wallet private key (optional, for deployment)

## Dependencies

### Core Dependencies
- **@openzeppelin/contracts**: ^4.8.0 - OpenZeppelin smart contract library
- **hardhat**: ^2.17.1 - Ethereum development environment
- **@nomicfoundation/hardhat-toolbox**: ^3.0.0 - Hardhat plugins and tools
- **dotenv**: ^17.0.1 - Environment variable management

### Development Dependencies
- **chai**: Testing framework (included in hardhat-toolbox)
- **ethers**: ^6.15.0 - Ethereum library (included in hardhat-toolbox)
- **solidity-coverage**: Code coverage (included in hardhat-toolbox)

## Environment Variables

The project uses the following environment variables (see `.env.example` for the complete list):

### Required Variables
- **MAINNET_RPC_URL**: Ethereum mainnet RPC endpoint for fork testing
  - Get from: [Alchemy](https://www.alchemy.com/), [Infura](https://infura.io/), or other providers

### Optional Variables
- **REPORT_GAS**: Set to `true` to enable gas usage reporting during tests
- **COINMARKETCAP_API_KEY**: API key for USD gas cost reporting
  - Get from: [CoinMarketCap API](https://coinmarketcap.com/api/)
- **PRIVATE_KEY**: Wallet private key for deployment (never commit to version control)
- **NETWORK**: Default network for deployment (defaults to `hardhat`)

## Configuration

### Hardhat Configuration
The project uses Hardhat with the following features:
- **Solidity 0.8.19** with optimizer enabled
- **Fork testing** support for mainnet integration
- **Gas reporting** for optimization
- **Extended test timeouts** for fork tests

### Network Configuration
- **Hardhat Network**: Local development and testing
- **Mainnet Fork**: For integration testing with real data

## Usage

### Compilation
```bash
npx hardhat compile
```

### Testing

**Unit Tests** (local network)
```bash
npx hardhat test
```

**Fork Tests** (mainnet fork)
```bash
npx hardhat test test/fork/basic-options.test.js
```

**All Tests**
```bash
npx hardhat test
```

### Deployment
```bash
npx hardhat run scripts/deploy.js --network <network-name>
```

### Gas Reporting
```bash
REPORT_GAS=true npx hardhat test
```

## Testing Strategy

### Unit Tests (`test/BasicOption.js`)
- Tests basic vault functionality
- Uses mock contracts and local network
- Fast execution for development feedback
- Covers all core functions and edge cases

### Fork Tests (`test/fork/basic-options.test.js`)
- Integration tests with real mainnet data
- Uses actual Chainlink price feeds
- Tests with real USDT token contract
- Validates real market conditions

For detailed information about fork testing, see [test/fork/README.md](test/fork/README.md).

## Contract Architecture

### BasicOption Contract
- **ERC-4626 Compliance**: Standard tokenized vault interface
- **Vault Stages**: PreTrade → Trading → PostSettlement
- **Market Maker System**: Whitelisted addresses for trading
- **Oracle Integration**: Chainlink price feeds for settlement
- **Gas Optimization**: Custom errors, immutable variables, storage clearing

### Key Functions
- `deposit()`: User deposits USDT for vault shares
- `tradeVault()`: Market maker initiates put option trade
- `settleVault()`: Settles trade after maturity
- `redeem()`: Users redeem shares for underlying assets

## Security Features

- **Access Control**: Only whitelisted market makers can trade
- **Stage Validation**: Functions restricted to appropriate vault stages
- **Price Validation**: Settlement price must be positive
- **Liquidity Checks**: Vault must have sufficient assets for payouts
- **Reentrancy Protection**: SafeERC20 for token transfers

## Gas Optimization

- **Custom Errors**: Replaced string revert messages
- **Immutable Variables**: Gas-efficient storage for constants
- **Unchecked Math**: Safe arithmetic operations
- **Storage Clearing**: Delete storage slots after use
- **Struct Packing**: Optimized trade data structure

## Troubleshooting

### Common Issues

**Fork Test Failures**
- Check MAINNET_RPC_URL in .env (see .env.example for format)
- Ensure RPC endpoint supports forking
- Verify whale address has sufficient funds

**Compilation Errors**
- Check Solidity version compatibility
- Verify OpenZeppelin contract versions
- Ensure all imports are correct

**Test Timeouts**
- Increase timeout in hardhat.config.js
- Check network connectivity
- Use faster RPC endpoint


## License

This project is licensed under the UNLICENSED license.

## References

- [ERC-4626 Standard](https://eips.ethereum.org/EIPS/eip-4626)
- [Chainlink Price Feeds](https://docs.chain.link/data-feeds/price-feeds)
- [OpenZeppelin Contracts](https://docs.openzeppelin.com/contracts/)
- [Hardhat Documentation](https://hardhat.org/docs)
- [Fork Testing Guide](test/fork/README.md)
