import { execSync } from 'child_process'
import dotenv from 'dotenv'
import { CHAINS, PUBLICGOODS_CHAINS } from './utils'

// Load environment variables from .env file
dotenv.config()

// Extract and parse command line arguments
interface CommandLineArgs {
  version?: string
}

const args = process.argv.slice(2)
const parsedArgs: CommandLineArgs = args.reduce((acc: CommandLineArgs, arg: string) => {
  const [key, value] = arg.split('=')
  if (key === '--version') acc.version = value
  return acc;
}, {})

// Validate inputs
if (!parsedArgs.version) {
  console.error('--version argument is required')
  process.exit(1)
}

const allChains = CHAINS.concat(PUBLICGOODS_CHAINS)

allChains.forEach((chain) => {
  if (chain === '') return
  const command = `pnpm ts-node scripts/deploy.ts --network=${chain} --version=${parsedArgs.version}`
  
  try {
    console.log(`Deploying subgraph ${chain}/${parsedArgs.version}`)
    execSync(command, { stdio: 'inherit' })
  } catch (error) {
    console.error(`Error deploying subgraph ${chain}/${parsedArgs.version}:`, error)
    process.exit(1)
  }
})
