import { execSync } from 'child_process'
import dotenv from 'dotenv'

import { getGoldskyAuthToken } from './utils'

// Load environment variables from .env file
dotenv.config()

// Extract and parse command line arguments
interface CommandLineArgs {
  network?: string
  version?: string
}

const args = process.argv.slice(2)
const parsedArgs: CommandLineArgs = args.reduce((acc: CommandLineArgs, arg: string) => {
  const [key, value] = arg.split('=')
  if (key === '--network') acc.network = value
  if (key === '--version') acc.version = value
  return acc;
}, {})

// Validate inputs
if (!parsedArgs.network || !parsedArgs.version) {
  console.error('Both --network and --version arguments are required')
  process.exit(1)
}

// Run the prepare script for the specified network
execSync(`pnpm run subgraph:prepare:${parsedArgs.network}`, { stdio: 'inherit' })

// Run the build script
execSync('pnpm run build', { stdio: 'inherit' })

// Deploy the subgraph to the specified network and version
const authToken = getGoldskyAuthToken(parsedArgs.network)
execSync(`goldsky subgraph deploy splits-${parsedArgs.network}/${parsedArgs.version} --path . --token ${authToken}`, { stdio: 'inherit' })
