import { execSync } from 'child_process'

import { getGoldskyAuthToken } from '../utils'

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

// Deploy the subgraph to the specified network and version
const authToken = getGoldskyAuthToken(parsedArgs.network)
execSync(`goldsky subgraph delete splits-${parsedArgs.network}/${parsedArgs.version} --force --token ${authToken}`, { stdio: 'inherit' })
