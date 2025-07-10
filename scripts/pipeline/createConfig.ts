#!/usr/bin/env ts-node

/**
 * Config Generation Script for Splits Subgraph
 *
 * This script automates the process of creating prod.json and publicgoods-prod.json configuration files
 * by fetching deployment IDs from goldsky subgraphs.
 *
 * USAGE:
 *
 * Via npm script:
 *   pnpm run config:generate <version> <env>
 *
 * Direct execution:
 *   ts-node scripts/pipeline/createConfig.ts <version> <env>
 *
 * EXAMPLES:
 *
 *   # Generate prod.json and publicgoods-prod.json for version 2.6.0
 *   pnpm run config:generate 2.6.0 prod
 *
 *   # Generate beta.json and publicgoods-beta.json for version 2.6.0
 *   pnpm run config:generate 2.6.0 beta
 *
 * REQUIREMENTS:
 *
 *   - goldsky CLI must be installed and configured
 *   - curl must be available (for GraphQL API calls)
 *   - Internet connection for API calls
 *   - Environment variables: GOLDSKY_API_KEY and GOLDSKY_PUBLICGOODS_API_KEY
 *
 * PROCESS:
 *
 *   1. For each environment, generates TWO config files:
 *      a. Main config (e.g., prod.json)
 *      b. Publicgoods config (e.g., publicgoods-prod.json)
 *   2. For each subgraph in each config:
 *      - Runs `goldsky subgraph list <subgraph>/<version>`
 *      - Extracts the GraphQL API URL from the output
 *      - Calls the GraphQL API to get deployment ID via `_meta { deployment }` query
 *      - Adds the deployment info to the config
 *   3. Generates the appropriate secret name
 *   4. Saves both configs to src/pipelines/config/
 *
 * ENVIRONMENTS:
 *
 *   - prod:
 *     - Main: splits-base, split-zora, splits-mainnet, splits-polygon, splits-optimism
 *     - Publicgoods: splits-arbitrum, splits-xdai, splits-bsc, splits-holesky,
 *                    splits-optimism-sepolia, splits-base-sepolia, splits-sepolia,
 *                    splits-blast, splits-zora-sepolia
 *   - beta: Same subgraphs as prod but generates beta.json and publicgoods-beta.json
 */

import { execSync } from 'child_process'
import { writeFileSync } from 'fs'
import { join } from 'path'
import { CHAINS, PUBLICGOODS_CHAINS, getGoldskyAuthToken } from '../utils'

interface Deployment {
  id: string
  _comment: string
}

interface Config {
  deployments: Deployment[]
  secretName: string
}

/**
 * Convert chain name to subgraph name
 */
function getSubgraphName(chain: string): string {
  return `splits-${chain}`
}

/**
 * Trim version for goldsky (remove .0 patch version)
 */
function trimVersionForGoldsky(version: string): string {
  // If version ends with .0, remove it
  if (version.endsWith('.0')) {
    return version.slice(0, -2)
  }
  return version
}

/**
 * Get subgraph lists for a given environment
 */
function getSubgraphMapping(env: string): {
  main: string[]
  publicgoods: string[]
} {
  const mainSubgraphs = CHAINS.map(getSubgraphName)
  const publicgoodsSubgraphs = PUBLICGOODS_CHAINS.map(getSubgraphName)

  return {
    main: mainSubgraphs,
    publicgoods: publicgoodsSubgraphs,
  }
}

/**
 * Extract chain name from subgraph name
 */
function getChainFromSubgraph(subgraphName: string): string {
  // Remove 'splits-' prefix to get the chain name
  return subgraphName.replace('splits-', '')
}

/**
 * Execute goldsky CLI command to get subgraph info
 */
function getSubgraphInfo(subgraphName: string, version: string): string {
  try {
    const chain = getChainFromSubgraph(subgraphName)
    const authToken = getGoldskyAuthToken(chain)
    const goldskyVersion = trimVersionForGoldsky(version)

    const command = `goldsky subgraph list ${subgraphName}/${goldskyVersion} --token ${authToken}`
    console.log(`Executing: ${command}`)
    const output = execSync(command, { encoding: 'utf8' })
    return output
  } catch (error) {
    console.error(
      `Error getting subgraph info for ${subgraphName}/${version}:`,
      error,
    )
    throw error
  }
}

/**
 * Extract GraphQL API URL from goldsky output
 */
function extractGraphQLUrl(goldskyOutput: string): string {
  const lines = goldskyOutput.split('\n')
  for (const line of lines) {
    if (line.trim().startsWith('GraphQL API:')) {
      const url = line.split('GraphQL API:')[1].trim()
      return url
    }
  }
  throw new Error('GraphQL API URL not found in goldsky output')
}

/**
 * Get deployment ID from GraphQL API
 */
function getDeploymentId(graphqlUrl: string): string {
  try {
    const curlCommand = `curl -X POST -H "Content-Type: application/json" --data '{"query": "query {_meta { deployment }}"}' ${graphqlUrl}`
    console.log(`Executing: ${curlCommand}`)
    const output = execSync(curlCommand, { encoding: 'utf8' })

    // Parse JSON response
    const response = JSON.parse(output)
    const deploymentId = response.data._meta.deployment

    if (!deploymentId) {
      throw new Error('Deployment ID not found in GraphQL response')
    }

    return deploymentId
  } catch (error) {
    console.error(`Error getting deployment ID from ${graphqlUrl}:`, error)
    throw error
  }
}

/**
 * Process a single subgraph to get its deployment info
 */
async function processSubgraph(
  subgraphName: string,
  version: string,
): Promise<Deployment> {
  console.log(`Processing ${subgraphName}/${version}...`)

  // Get subgraph info from goldsky
  const goldskyOutput = getSubgraphInfo(subgraphName, version)

  // Extract GraphQL API URL
  const graphqlUrl = extractGraphQLUrl(goldskyOutput)
  console.log(`GraphQL API: ${graphqlUrl}`)

  // Get deployment ID
  const chain = getChainFromSubgraph(subgraphName)
  const deploymentId = getDeploymentId(graphqlUrl)
  console.log(`Deployment ID: ${deploymentId}`)

  return {
    id: deploymentId,
    _comment: `${subgraphName}/${version}`,
  }
}

/**
 * Generate config for a specific environment and config type
 */
async function generateConfig(
  env: string,
  version: string,
  configType: 'main' | 'publicgoods',
): Promise<Config> {
  const envConfig = getSubgraphMapping(env)

  if (!envConfig) {
    throw new Error(
      `Unknown environment: ${env}. Available environments: prod, beta`,
    )
  }

  const subgraphs = envConfig[configType]
  const configName = configType === 'main' ? env : `publicgoods-${env}`

  console.log(`Generating config for ${configName} with version ${version}`)
  console.log(`Subgraphs to process: ${subgraphs.join(', ')}`)

  const deployments: Deployment[] = []

  // Process each subgraph
  for (const subgraph of subgraphs) {
    try {
      const deployment = await processSubgraph(subgraph, version)
      deployments.push(deployment)
    } catch (error) {
      console.error(`Failed to process ${subgraph}:`, error)
      throw error
    }
  }

  // Generate secret name
  const secretName = `SPLITS_SUBGRAPH_${env
    .toUpperCase()
    .replace(/-/g, '_')}_${version.replace(/\./g, '_')}`

  return {
    deployments,
    secretName,
  }
}

/**
 * Save config to file
 */
function saveConfig(config: Config, env: string): void {
  const configPath = join(
    __dirname,
    '..',
    '..',
    'src',
    'pipelines',
    'config',
    `${env}.json`,
  )
  const configJson = JSON.stringify(config, null, 2)

  writeFileSync(configPath, configJson)
  console.log(`Config saved to: ${configPath}`)
}

/**
 * Main function
 */
async function main() {
  const args = process.argv.slice(2)

  if (args.length < 2) {
    console.error('Usage: ts-node createConfig.ts <version> <env>')
    console.error('Example: ts-node createConfig.ts 2.6.0 prod')
    console.error('Example: ts-node createConfig.ts 2.6.0 beta')
    console.error(`Available environments: prod, beta`)
    process.exit(1)
  }

  const [version, env] = args

  try {
    console.log(`Starting config generation for ${env} with version ${version}`)

    // Generate main config (e.g., prod.json)
    console.log(`\n=== Generating main config (${env}.json) ===`)
    const mainConfig = await generateConfig(env, version, 'main')
    saveConfig(mainConfig, env)

    // Generate publicgoods config (e.g., publicgoods-prod.json)
    console.log(
      `\n=== Generating publicgoods config (publicgoods-${env}.json) ===`,
    )
    const publicgoodsConfig = await generateConfig(env, version, 'publicgoods')
    saveConfig(publicgoodsConfig, `publicgoods-${env}`)

    console.log('\n=== Config generation completed successfully! ===')
    console.log(`Generated configs for ${env} environment:`)
    console.log(`- ${env}.json`)
    console.log(`- publicgoods-${env}.json`)
  } catch (error) {
    console.error('Error generating config:', error)
    process.exit(1)
  }
}

// Run the script
if (require.main === module) {
  main()
}
