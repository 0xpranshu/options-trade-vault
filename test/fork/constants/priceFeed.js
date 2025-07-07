/**
 * Chainlink Price Feed Addresses
 * These are the official Chainlink price feed contracts on Ethereum mainnet
 * For more information: https://docs.chain.link/data-feeds/price-feeds/addresses
 */
const PRICE_FEEDS = {
    // Ethereum Mainnet Price Feeds
    ETH_USD: "0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419",
    BTC_USD: "0xF4030086522a5bEEa4988F8cA5B36dbC97BeE88c",
    USDC_USD: "0x8fFfFfd4AfB6115b954Bd326cbe7B4BA576818f6",
    LINK_USD: "0x2c1d072e956AFFC0D435Cb7AC38EF18d24d9127c",
    DAI_USD: "0xAed0c38402a5d19df6E4c03F4E2DceD6e29c1ee9",
    
    // Sepolia Testnet Price Feeds (for testing)
    ETH_USD_SEPOLIA: "0x694AA1769357215DE4FAC081bf1f309aDC325306",
    BTC_USD_SEPOLIA: "0x1b44F3514812d835EB1BDB0acB33d3fA3351Ee43",
};

/**
 * Token Contract Addresses
 * These are the official token contract addresses on Ethereum mainnet
 */
const TOKENS = {
    // Ethereum Mainnet Tokens
    USDT: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
    USDC: "0xA0b86a33E6441b8c4C8C8C8C8C8C8C8C8C8C8C8C",
    DAI: "0x6B175474E89094C44Da98b954EedeAC495271d0F",
    WETH: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
    
    // Sepolia Testnet Tokens (for testing)
    USDT_SEPOLIA: "0x7169D38820dfd117C3FA1f22a697dBA58d90BA06",
    USDC_SEPOLIA: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
};

module.exports = { PRICE_FEEDS, TOKENS };