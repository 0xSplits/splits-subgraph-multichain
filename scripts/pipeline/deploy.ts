import { execSync } from 'child_process'

import { getGoldskyAuthToken } from '../utils'

// Extract and parse command line arguments
interface CommandLineArgs {
  version?: string
  env?: string
}

const args = process.argv.slice(2)
const parsedArgs: CommandLineArgs = args.reduce((acc: CommandLineArgs, arg: string) => {
  const [key, value] = arg.split('=')
  if (key === '--version') acc.version = value
  if (key === '--env') acc.env = value
  return acc;
}, {})

// Validate inputs
if (!parsedArgs.version || !parsedArgs.env) {
  console.error('--version and --env arguments are required')
  process.exit(1)
}

if (parsedArgs.env !== 'prod' && parsedArgs.env !== 'beta') {
  throw new Error(`Unknown env: ${parsedArgs.env}`)
}

// Run the prepare script for the specified env
execSync(`pnpm run pipeline:prepare:${parsedArgs.env}`, { stdio: 'inherit' })
execSync(`pnpm run pipeline:prepare:publicgoods-${parsedArgs.env}`, { stdio: 'inherit' })

// Deploy the pipeline
// TODO: figure out why I'm getting errors on these pipeline create commands (though the pipelines are getting created)
const formattedVersion = parsedArgs.version.replaceAll('.', '-') // Only - allowed in pipeline names
let authToken = getGoldskyAuthToken('mainnet') // Get token for primary project
let pipelineName = `subgraph-${parsedArgs.env}-${formattedVersion}`
console.log(`Creating pipeline ${pipelineName} for splits project`)
execSync(`goldsky pipeline create ${pipelineName} --definition-path src/pipelines/subgraph-${parsedArgs.env}.yaml --token ${authToken}`, { stdio: 'inherit' })  

authToken = getGoldskyAuthToken('base-sepolia') // Get token for public goods project
pipelineName = `subgraph-publicgoods-${parsedArgs.env}-${formattedVersion}`
console.log(`Creating pipeline ${pipelineName} for splits publicgoods project`)
execSync(`goldsky pipeline create ${pipelineName} --definition-path src/pipelines/subgraph-publicgoods-${parsedArgs.env}.yaml --token ${authToken}`, { stdio: 'inherit' })  
