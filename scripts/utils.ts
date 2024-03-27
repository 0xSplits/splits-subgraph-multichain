import dotenv from 'dotenv'

// Load environment variables from .env file
dotenv.config()

export const CHAINS = [
  'mainnet',
  'polygon',
  'optimism',
  'base',
  'zora',
]

export const PUBLICGOODS_CHAINS = [
  'arbitrum',
  'xdai',
  'bsc',
  'blast',

  // Testnets
  'sepolia',
  'holesky',
  'mumbai',
  'optimism-sepolia',
  'base-sepolia',
  'zora-sepolia',
]

export const getGoldskyAuthToken = (chain: string) => {
  if (CHAINS.includes(chain)) return process.env.GOLDSKY_API_KEY
  if (PUBLICGOODS_CHAINS.includes(chain)) return process.env.GOLDSKY_PUBLICGOODS_API_KEY
  throw new Error(`Invalid chain: ${chain}`)
}
