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

First install the Goldsky CLI, if you haven't already.

```bash
curl https://goldsky.com | sh
```

Then login to Goldsky. It will prompt you to enter your API key, which you can get from your `.env` file or from the Goldsky UI (see [Goldsky Auth](#goldsky-auth) for more details).

NOTE: it does not matter which project's API key you use, because the deploy script will handle providing the auth token for the appropriate project.

```bash
goldsky login
```

There is a deploy script at scripts/deploy.ts. When calling it you pass it a network and a version number. It will handle both building the subgraph files & deploying to goldsky. Example call:

`pnpm ts-node scripts/subgraph/deploy.ts --network=polygon --version=0.0.3`

To deploy to all chains use the deployAll script, which just requires a version:

`pnpm ts-node scripts/subgraph/deployAll.ts --version=0.0.3`

## Pipelines & DB

### DB Setup Instructions

To deploy a new Graphql DB, run the setupRds.ts script:

`pnpm ts-node scripts/db/setupRds.ts --env=beta --version=2.0.7`

It will create a new RDS cluster, create a writer instance and a second reader instance, wait for the cluster to become available, and disable rotation on the secret (need to disable rotation so that Goldsky doesn't lose write access)

You need to make sure you have an AWS IAM user with the proper access level, and you have setup credentials locally (using `aws configure`). Talk to Will or Mike to get access.

It can take a while (20+ minutes) for the cluster to go fully live, so feel free to kick it off and come back to it later. Just don't exit the script prematurely, it needs to disable secret rotation after everything is live.

### Readonly User for DB

We need to create a new user in the DB with read only access. Once the DB instances are created (can take several minutes) follow these steps:

- Use the following command to connect to the database: `psql -h [host] -U [username] -d [database_name]` (need to use the writer endpoint in RDS for the host). Enter the master user's password when prompted.
- Grab the credentials for the api user from your `.env` file (should be in the SUBGRAPH_DATABASE_URL). NOTE: You may need to uri decode the password before using it directly in a sql command. Can open a new tab in your terminal, start `node`, and run `decodeURIComponent(password)`. It's possible that function doesn't change the password at all, depends on the characters in it.
- Run: `CREATE ROLE api WITH LOGIN PASSWORD '[password]';`
- Run: `GRANT CONNECT ON DATABASE splits TO api;`
- Run: `GRANT USAGE ON SCHEMA public TO api;`
- Run: `GRANT SELECT ON ALL TABLES IN SCHEMA public TO api;`
- Run: `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO api;`

Connect to the database using the new user you created (need to use the reader endpoint). Ensure you can run read operations.

### Pipeline Setup Instructions

- Create new secrets with goldsky. First update the `.env` file with the data for the new database (make sure to use the 'writer' endpoint). You can get the password from secrets manager. Then run the `createSecrets.ts` script:

`pnpm ts-node scripts/pipeline/createSecrets.ts --version=0.0.5 --env=prod`

This will add the new secret to goldsky, and update the config files for the given environment.

- Make sure a new version of each subgraph has been deployed for each network (if changes were made).
- Generate updated pipeline config files with the new deployment IDs using the automated script:

`pnpm run config:generate 2.6.0 prod`

This will automatically fetch deployment IDs from goldsky and update both `prod.json` and `publicgoods-prod.json` config files. For beta environment, use:

`pnpm run config:generate 2.6.0 beta`

- If there are new entities from your subgraph updates, you'll need to add those in `pipeline.second.template.yaml` (in both the sources and sinks section). If any entities were removed, you should remove those (it shouldn't break if you forget to remove them, just nice to keep things clean).
- To create new pipelines, use the deploy script and pass in the version and environment (prod or beta):

`pnpm ts-node scripts/pipeline/deploy.ts --version=0.0.5 --env=prod`

This will create 2 pipelines in each project (splits and splits-publicgoods). We need to split up into multiple pipelines due to limitations in Goldsky on the number of entities supported in a single pipeline.

### DB Migrations

Once data has synced to the DB, you'll want to run some migrations to make our queries more efficient.

There is a migration script at scripts/migrations.ts. Before calling it you need to make sure you've set all the environment variables for the database in `.env`. Make sure to use the master credentials since you will be modifying the database. To run the script:

`pnpm ts-node scripts/migrations.ts`

### Updating ENV and Server

After running migrations, go ahead and update the secrets in:

1. production/app
2. beta/app
3. dev/app

Once that is done release the changes for the prod, master and test pipelines through codepipeline.

### Old Subgraph/Pipeline/DB Cleanup

Once we are fully switched over to a new subgraph and pipeline, we can delete the old one. This is important so we don't continue to pay for Subgraphs and Pipelines that are no longer in use. Pipelines have to be manually deleted in the goldsky UI. You should delete both pipelines (one in Splits project and one in Splits publicgood project). Be very careful deleting pipelines, be absolutely certain we are not actively using it anymore in production.

Once an old pipeline has been deleted, you can delete the subgraphs that are pointing to it. If you have not deleted all pipelines associated with these subgraphs, the delete request will fail. There is a script you can run to delete all subgraphs on a specific version:

`pnpm ts-node scripts/subgraph/deleteAll.ts --version=0.0.3`

After deleting all the subgraphs, modify the RDS instance using aws-console to remove delete protection and delete the old cluster (You will have to individually delete the reader and writer instances before deleting the entire cluster).

### Goldsky Auth

In the Goldsky UI, make sure you are on the Splits project and go to the Settings tab. Create a new API key and save it in `.env` in this repo (you cannot access that key again from the UI). Then switch to the splits-publicgoods project in the Goldsky UI. Do the same thing, go to Settings and create a new API key. Also save that key in `.env` (the names matter, use the names in `.env.sample`).

If you are going to manually run goldsky commands, you can run `goldsky login` and then paste in the API key depending on which project you want to interact with. If you just use the scripts you don't need to do that.

### Recovering failed subgraphs

The fastest way to recover a failed subgraph is to graft a new subgraph on top of the failed one. The idea here is to recover a failed subgraph and not to replace all the subgraphs. We should use the normal flow outlined above to replace all the subgraphs. Follow the steps outlined below to perform grafting:

1. Update the `subgraph.template.yaml`, by adding the following after `description`. If you are trying to recover more than one subgraph then you will have to update this separately for each chain.

   ```yaml
   features:
     - grafting # feature name
   graft:
     base: XXXX # failed subgraph id
     block: XXXX # block number to start grafting from, this should be a few blocks before the block that caused the failure.
   ```

2. Deploy the new subgraph(s) using the deploy script.

   ```bash
   pnpm ts-node scripts/subgraph/deploy.ts --network=$NetworkName --version=$VersionNumber
   ```

3. Update the pipeline config file for the environment you are deploying to. Update the id with the new subgraph id and update the comment with the new version. If you deployed multiple subgraphs in the previous step then add all of them to the config. For example when fixing a base subgraph your config will look like this:

   ```json
   {
     "deployments": [
       {
         "id": "QmcQua3LAZ3ehNigy6MKjrWxW3TQbW8tft5NSfzmYHC3tq",
         "_comment": "splits-base/2.5.1"
       }
     ],
     "secretName": "SPLITS_SUBGRAPH_PROD_2_5_0"
   }
   ```

4. Run a DB script to update all the rows for the Chain that failed. You can get the username and password for the splits database from the aws secrets manager. This will update the vid to 0 for all the rows associated with the chain. This marks all the data in the db as stale ensuring that the new pipeline replaces it with the data coming from the new subgraph. You will have to run this script once for each chain. Make sure to replace `$CHAIN_NAME` with the name of the chain.

   ```sql
   DO $$ DECLARE
       table_info RECORD;BEGIN
       FOR table_info IN    SELECT DISTINCT
           c.table_name    FROM information_schema.columns c
           JOIN information_schema.columns c2 ON c.table_name = c2.table_name        AND c2.column_name = '_gs_chain'
       WHERE        c.column_name = 'vid'
           AND c.table_schema = 'public' LOOP    EXECUTE format(
           'UPDATE %I SET vid = 0 WHERE _gs_chain = %L', table_info.table_name, $CHAIN_NAME    );END    LOOP;
   END$$;
   ```

You can run it with (MAKE SURE TO UPDATE THE CHAIN NAME in `vid_update.sql`): `pnpm ts-node scripts/sql/vid_update.ts`

5. Deploy the new pipeline.

   ```bash
   pnpm ts-node scripts/pipeline/deploy.ts --version=XXX --env=prod --project=(splits | publicgoods)
   ```
