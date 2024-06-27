import { CancelRotateSecretCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager'
import { CreateDBClusterCommand, CreateDBInstanceCommand, RDSClient, waitUntilDBClusterAvailable, waitUntilDBInstanceAvailable } from '@aws-sdk/client-rds'

const rdsClient = new RDSClient({
  region: 'us-west-2',
})
const secretsManagerClient = new SecretsManagerClient({
  region: 'us-west-2',
})

const createRdsCluster = async (clusterName: string) => {
  const clusterParams = {
    DatabaseName: 'splits',
    DBClusterIdentifier: clusterName,
    Engine: 'aurora-postgresql',
    MasterUsername: 'postgres',
    ManageMasterUserPassword: true,
    EngineMode: 'provisioned',
    ServerlessV2ScalingConfiguration: {
      MinCapacity: 0.5,
      MaxCapacity: 16,
    },
    EnableHttpEndpoint: true,
    DBSubnetGroupName: 'default-vpc-0241fce3cf540a08a',
    VpcSecurityGroupIds: ['sg-0dbffeb3245cbb082'],
    BackupRetentionPeriod: 1,
    StorageEncrypted: true,
    EnableCloudwatchLogsExports: ['postgresql'],
    DeletionProtection: true,
    AutoMinorVersionUpgrade: true,
    CopyTagsToSnapshot: true,
    PreferredMaintenanceWindow: 'Sat:03:00-Sat:05:00',
    EngineLifecycleSupport: 'open-source-rds-extended-support-disabled',
  }
  const command = new CreateDBClusterCommand(clusterParams)

  const cluster = await rdsClient.send(command)

  return cluster
}

const waitForClusterAvailable = async (clusterIdentifier: string) => {
  try {
    await waitUntilDBClusterAvailable({
      client: rdsClient,
      maxWaitTime: 60 * 10, // wait up to 10 minutes
      maxDelay: 30, // poll every 30 seconds
      minDelay: 30 // minimum delay between polls
    }, {
      DBClusterIdentifier: clusterIdentifier
    });
  } catch (e) {
    console.log('Error waiting for cluster available')
    throw e
  }
}

const waitForInstanceAvailable = async (instanceIdentifier: string) => {
  try {
    await waitUntilDBInstanceAvailable({
      client: rdsClient,
      maxWaitTime: 60 * 20, // wait up to 20 minutes
      maxDelay: 30, // poll every 30 seconds
      minDelay: 30 // minimum delay between polls
    }, {
      DBInstanceIdentifier: instanceIdentifier
    });
  } catch (e) {
    console.log('Error waiting for instance available')
    throw e
  }
}

const createRdsInstance = async (instanceName: string, clusterId: string, availabilityZone: 'a' | 'b' | 'c') => {
  const instanceParams = {
    DBInstanceIdentifier: instanceName,
    DBClusterIdentifier: clusterId,
    Engine: 'aurora-postgresql',
    DBInstanceClass: 'db.serverless',
    PubliclyAccessible: true,
    EnablePerformanceInsights: true,
    PromotionTier: 2,
    AvailabilityZone: `us-west-2${availabilityZone}`,
  }
  const command = new CreateDBInstanceCommand(instanceParams)
  const instance = await rdsClient.send(command)

  return instance;
}

const disableSecretRotation = async (secretArn: string) => {
  const params = {
    SecretId: secretArn,
  }
  const command = new CancelRotateSecretCommand(params)
  const result = await secretsManagerClient.send(command)
  return result
}

const main = async () => {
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

  try {
    const formattedVersion = parsedArgs.version.replaceAll('.', '-')
    const clusterName = `splits-${parsedArgs.env}-${formattedVersion}`
    const cluster = await createRdsCluster(clusterName)
    if (!cluster.DBCluster?.DBClusterIdentifier) throw new Error('No cluster!')
    console.log('RDS cluster created:', cluster.DBCluster.DBClusterIdentifier)

    const instanceName = `${clusterName}-instance-1`
    const instance = await createRdsInstance(instanceName, cluster.DBCluster.DBClusterIdentifier, 'c')
    console.log('RDS instance created:', instance.DBInstance?.DBInstanceIdentifier)
    
    const readerInstanceName = `${clusterName}-instance-2-reader`
    const readerInstance = await createRdsInstance(readerInstanceName, cluster.DBCluster.DBClusterIdentifier, 'b')
    console.log('RDS instance created:', readerInstance.DBInstance?.DBInstanceIdentifier)

    console.log('Polling for cluster availability, this could take several minutes. DO NOT EXIT OUT')
    await waitForClusterAvailable(cluster.DBCluster.DBClusterIdentifier)
    console.log('Cluster is available')
    console.log('Polling for instance availability, this could take several minutes. DO NOT EXIT OUT')
    await waitForInstanceAvailable(instance.DBInstance.DBInstanceIdentifier)
    console.log('Instance is available')

    const secretArn = cluster.DBCluster.MasterUserSecret.SecretArn
    const result = await disableSecretRotation(secretArn)
    console.log('Secret rotation disabled:', result.Name)
  } catch (error) {
    console.error('Error creating RDS resources:', error);
  }
}

main()
