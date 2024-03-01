import { execSync } from 'child_process'

import { getGoldskyAuthToken } from '../utils'

// Extract and parse command line arguments
interface CommandLineArgs {
  version?: string
  env?: string
  host?: string
  password?: string
}

const args = process.argv.slice(2)
const parsedArgs: CommandLineArgs = args.reduce((acc: CommandLineArgs, arg: string) => {
  const [key, value] = arg.split('=')
  if (key === '--version') acc.version = value
  if (key === '--env') acc.env = value
  if (key === '--host') acc.host = value
  if (key === '--password') acc.password = value
  return acc;
}, {})

// Validate inputs
if (!parsedArgs.version || !parsedArgs.env || !parsedArgs.host || !parsedArgs.password) {
  console.error(parsedArgs)
  console.error('--version, --env, --host, --password arguments are required')
  process.exit(1)
}

if (parsedArgs.env !== 'prod' && parsedArgs.env !== 'beta') {
  throw new Error(`Unknown env: ${parsedArgs.env}`)
}

const formattedVersion = parsedArgs.version.replaceAll('.', '_')
const secretName = `SPLITS_SUBGRAPH_${parsedArgs.env.toUpperCase()}_${formattedVersion}`
const secretValue = `'{"type":"jdbc","protocol":"postgres","host":"${parsedArgs.host}","port":5432,"databaseName":"splits","user":"postgres","password":"${encodeURIComponent(parsedArgs.password)}"}'`
let authToken = getGoldskyAuthToken('mainnet')
console.log(`Creating secret ${secretName} for splits project`)
execSync(`goldsky secret create --token ${authToken} --name ${secretName} --value ${secretValue}`)

authToken = getGoldskyAuthToken('base-sepolia')
console.log(`Creating secret ${secretName} for splits publicgoods project`)
execSync(`goldsky secret create --token ${authToken} --name ${secretName} --value ${secretValue}`)

