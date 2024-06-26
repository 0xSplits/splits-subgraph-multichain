# 0xSplits Subgraph

## Install

```bash
pnpm install
```

## Subgraphs

### Prepare

```bash
pnpm subgraph:prepare:${NETWORK} (mainnet, polygon)
```

- [ handle ethereum vs polygon ABI, mappings ]
- Compiles subgraph.yaml from subgraph.template.yaml
- Generates types from schema.graphql
- Runs graph codegen

```bash
pnpm build
```

- Runs graph build

### Deploy

There is a deploy script at scripts/deploy.ts. When calling it you pass it a network and a version number. It will handle both building the subgraph files & deploying to goldsky. Example call:

`pnpm ts-node scripts/subgraph/deploy.ts --network=polygon --version=0.0.3`

To deploy to all chains use the deployAll script, which just requires a version:

`pnpm ts-node scripts/subgraph/deployAll.ts --version=0.0.3`

## Pipelines & DB

### DB Setup Instructions

TODO: automate this (with aws cli?)

Follow these instructions to setup a new Graphql DB through the AWS Console.

- Go to [AWS RDS](https://us-west-2.console.aws.amazon.com/rds/home?region=us-west-2#) and click Create Database
- Select Standard create and Aurora PostgreSQL. Use default engine version
- If creating a new production database, select Production template. Otherwise Dev/Test template.
- Name the cluster
- Check box to manage credentials in AWS Secrets Manager
- Use Aurora Standard for the cluster configuration
- Select Serverless V2 for the instance class. Set minimum capacity to minimum (0.5), and max to 16
- If creating a new production database, create a replica/reader in a different AZ. Otherwise don't create a replica
- Don't connect to EC2 instance and use IPV4
- Select the subgraph vpc, use the default subnet, set public access to Yes, and use the default security group
- Use the default certificate authority
- Enable the RDS Data API
- If you are creating a production database, make sure performance insights and enhanced monitoring are enabled
- Additional config:
  - set database name to `splits`
  - If you are creating a production database, set the failover priority to tier-2
  - make sure backup retention period is set to 1 day
  - make sure encryption is enabled
  - If you are creating a production database, enable log exports.
  - Set the upgrade window to Saturday, 3 UTC for 1 hour.
  - Make sure deletion protection is enabled.
- Click Create
- IMPORTANT: After creating the DB, once it is live go to its configuration --> follow link to secrets manager --> rotation tab. Disable automatic rotations.

### Readonly User for DB

We need to create a new user in the DB with read only access. Once the DB instances are created (can take several minutes) follow these steps:

- Use the following command to connect to the database: `psql -h [host] -U [username] -d [database_name]`. Enter the master user's password when prompted.
- Grab the credentials for the api user from your `.env` file (should be in the SUBGRAPH_DATABASE_URL). NOTE: You may need to uri decode the password before using it directly in a sql command. Can open a new tab in your terminal, start `node`, and run `decodeURIComponent(password)`. It's possible that function doesn't change the password at all, depends on the characters in it.
- Run: `CREATE ROLE api WITH LOGIN PASSWORD '[password]';`
- Run: `GRANT CONNECT ON DATABASE splits TO api;`
- Run: `GRANT USAGE ON SCHEMA public TO api;`
- Run: `GRANT SELECT ON ALL TABLES IN SCHEMA public TO api;`
- Run: `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO api;`

Connect to the database using the new user you created. Ensure you can run read operations.

### Pipeline Setup Instructions

- Create new secrets with goldsky. First update the `.env` file with the data for the new database (make sure to use the 'writer' endpoint). Then Run the `createSecrets.ts` script:

`pnpm ts-node scripts/pipeline/createSecrets.ts --version=0.0.5 --env=prod`

- Go to the config files and update the secret name (THIS IS IMPORTANT SO WE DON'T ACCIDENTALLY WRITE TO THE WRONG DB). TODO: how can we protect against this?
- Make sure a new version of each subgraph has been deployed for each network (if changes were made). Gather the deployment ID for each new version (the ID changes with each version that gets deployed).
- In the pipeline config file, update the deployment ID's. TODO: automate creation of config file
- If there are new entities from your subgraph updates, you'll need to add those in `pipeline.third.template.yaml` (in both the sources and sinks section). If any entities were removed, you should remove those (it shouldn't break if you forget to remove them, just nice to keep things clean).
- To create new pipelines, use the deploy script and pass in the version and environment (prod or beta):

`pnpm ts-node scripts/pipeline/deploy.ts --version=0.0.5 --env=prod`

This will create 3 pipeline in each project (splits and splits-publicgoods). We need to split up into multiple pipelines due to limitations in Goldsky on the number of entities supported in a single pipeline.

### DB Migrations

Once data has synced to the DB, you'll want to run some migrations to make our queries more efficient.

There is a migration script at scripts/migrations.ts. Before calling it you need to make sure you've set all the environment variables for the database in `.env`. Make sure to use the master credentials since you will be modifying the database. To run the script:

`pnpm ts-node scripts/migrations.ts`

TODO: look into optimizing event queries

### Old Subgraph/Pipeline Cleanup

Once we are fully switched over to a new subgraph and pipeline, we can delete the old one. This is important so we don't continue to pay for Subgraphs and Pipelines that are no longer in use. Pipelines have to be manually deleted in the goldsky UI. You should delete both pipelines (one in Splits project and one in Splits publicgood project). Be very careful deleting pipelines, be absolutely certain we are not actively using it anymore in production.

Once an old pipeline has been deleted, you can delete the subgraphs that are pointing to it. If you have not deleted all pipelines associated with these subgraphs, the delete request will fail. There is a script you can run to delete all subgraphs on a specific version:

`pnpm ts-node scripts/subgraph/deleteAll.ts --version=0.0.3`

### Goldsky Auth

In the Goldsky UI, make sure you are on the Splits project and go to the Settings tab. Create a new API key and save it in `.env` in this repo (you cannot access that key again from the UI). Then switch to the splits-publicgoods project in the Goldsky UI. Do the same thing, go to Settings and create a new API key. Also save that key in `.env` (the names matter, use the names in `.env.sample`).

If you are going to manually run goldsky commands, you can run `goldsky login` and then paste in the API key depending on which project you want to interact with. If you just use the scripts you don't need to do that.
