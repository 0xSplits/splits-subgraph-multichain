import { execSync } from 'child_process'
import dotenv from 'dotenv'
import fs from 'fs'
import path from 'path'

import { getGoldskyAuthToken } from '../utils'

// Load environment variables from .env file
dotenv.config()

// Extract and parse command line arguments
interface CommandLineArgs {
  version?: string
  env?: string
}

const updateSecretInConfig = (secretName: string, env: 'beta' | 'prod') => {
  const FILE_PATHS = [
    `src/pipelines/config/${env}.json`,
    `src/pipelines/config/publicgoods-${env}.json`,
  ]

  FILE_PATHS.forEach((filePath) => {
    const fullPath = path.resolve(__dirname, '../..', filePath)
    const fileContent = fs.readFileSync(fullPath, 'utf8')
    const config = JSON.parse(fileContent)

    config.secretName = secretName
    const updatedFileContent = JSON.stringify(config, null, 2)
    fs.writeFileSync(fullPath, updatedFileContent, 'utf8')
    console.log(`Set secret ${secretName} in ${filePath}`)
  })
}

const main = () => {
  const args = process.argv.slice(2)
  const parsedArgs: CommandLineArgs = args.reduce(
    (acc: CommandLineArgs, arg: string) => {
      const [key, value] = arg.split('=')
      if (key === '--version') acc.version = value
      if (key === '--env') acc.env = value
      return acc
    },
    {},
  )

  // Validate inputs
  if (!parsedArgs.version || !parsedArgs.env) {
    console.error(parsedArgs)
    console.error('--version, --env arguments are required')
    process.exit(1)
  }

  if (parsedArgs.env !== 'prod' && parsedArgs.env !== 'beta') {
    throw new Error(`Unknown env: ${parsedArgs.env}`)
  }

  const host = process.env.SUBGRAPH_HOST
  const password = process.env.PGPASSWORD

  const formattedVersion = parsedArgs.version.replaceAll('.', '_')
  const secretName = `SPLITS_SUBGRAPH_${parsedArgs.env.toUpperCase()}_${formattedVersion}`
  const secretValue = `'{"type":"jdbc","protocol":"postgres","host":"${host}","port":5432,"databaseName":"splits","user":"postgres","password":"${password}"}'`

  // Update config files first, its very bad if we don't update those. Better to have that
  // updated when it shouldn't, instead of creating the new secret and not updating the config
  // files. In that case we may end up writing to our live db instead of the new one.
  updateSecretInConfig(secretName, parsedArgs.env)

  let authToken = getGoldskyAuthToken('mainnet')
  console.log(`Creating secret ${secretName} for splits project`)
  execSync(
    `goldsky secret create --token ${authToken} --name ${secretName} --value ${secretValue}`,
  )

  authToken = getGoldskyAuthToken('base-sepolia')
  console.log(`Creating secret ${secretName} for splits publicgoods project`)
  execSync(
    `goldsky secret create --token ${authToken} --name ${secretName} --value ${secretValue}`,
  )
}

main()
