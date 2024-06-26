import { execSync } from 'child_process'

import { getGoldskyAuthToken } from '../utils'

// Extract and parse command line arguments
interface CommandLineArgs {
  version?: string
  env?: string
  project?: string
}

const NUM_LABELS = ['first', 'second', 'third']

const deployPipelines = (pipelineName: string, env: 'prod' | 'beta', isPublicGoods: boolean) => {
  NUM_LABELS.forEach((numLabel) => {
    const fullName = `${pipelineName}-${numLabel}`
    const fullDefinitionPath = isPublicGoods
      ? `src/pipelines/pipeline-publicgoods-${env}-${numLabel}.yaml`
      : `src/pipelines/pipeline-${env}-${numLabel}.yaml`
    const authToken = isPublicGoods ? getGoldskyAuthToken('base-sepolia') : getGoldskyAuthToken('mainnet')

    console.log(`Creating pipeline ${fullName}`)
    execSync(`goldsky pipeline create ${fullName} --definition-path ${fullDefinitionPath} --token ${authToken}`, { stdio: 'inherit' })  
  })
}

const main = () => {
  const args = process.argv.slice(2)
  const parsedArgs: CommandLineArgs = args.reduce((acc: CommandLineArgs, arg: string) => {
    const [key, value] = arg.split('=')
    if (key === '--version') acc.version = value
    if (key === '--env') acc.env = value
    if (key === '--project') acc.project = value
    return acc;
  }, {})
  
  // Validate inputs
  if (!parsedArgs.version || !parsedArgs.env) {
    console.error('--version and --env arguments are required')
    process.exit(1)
  }

  if (parsedArgs.project) {
    if (parsedArgs.project !== 'splits' && parsedArgs.project !== 'publicgoods') {
      throw new Error('invalid --project, must be splits or publicgoods')
    }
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
  let pipelineName = `pipeline-${parsedArgs.env}-${formattedVersion}`
  let isPublicGoods = false
  if (!parsedArgs.project || parsedArgs.project === 'splits')
    deployPipelines(pipelineName, parsedArgs.env, isPublicGoods)

  pipelineName = `pipeline-publicgoods-${parsedArgs.env}-${formattedVersion}`
  isPublicGoods = true
  if (!parsedArgs.project || parsedArgs.project === 'publicgoods')
    deployPipelines(pipelineName, parsedArgs.env, isPublicGoods)
}


main()
