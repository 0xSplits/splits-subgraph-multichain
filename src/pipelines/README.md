# 0xSplits Pipelines

### DB Setup Instructions
TODO: automate this (with aws cli?)

Follow these instructions to setup a new Graphql DB through the AWS Console.

- Go to [AWS RDS](https://us-west-2.console.aws.amazon.com/rds/home?region=us-west-2#) and click Create Database
- Select Standard create and Aurora PostgreSQL. Use default engine version
- If creating a new production database, select Production template. Otherwise Dev/Test template.
- Name the cluster
- Check box to manage credentials in AWS Secrets Manager
- Use Aurora Standard for the cluster configuation
- Select Serverless V2 for the instance class. Set minimum capacity to minimum (0.5), and max to 16
- If creating a new production database, create a replica/reader in a different AZ. Otherwise don't create a replica
- Don't connect to EC2 instance and use IPV4
- Select the subgraph vpc, use the default subnet, set public access to Yes, and use the default security group
- Use the default certificate authority
- Enable the RDS Data API
- Make sure performance insights, devops guru, and enhanced monitoring are all enabled
- Additional config: set database name to `splits`, make sure backups and encryption are enabled, and enable log exports. Set the upgrade window to Saturday, 3 UTC for 1 hour. Make sure deletion protection is enabled.
- Click Create
- After creating the DB, once it is live go to its configuration --> follow link to secrets manager --> rotation tab. Disable automatic rotations.

### Pipeline Setup Instructions
- Create a new secret with goldsky. Use `goldsky secret create` and follow the prompts. Use the credentials for the new DB you just created. NOTE: the password likely needs to be uri encoded. Can open a new tab in your terminal, start `node`, and run `encodeURIComponent(password)` and use the output when entering it into goldsky
- Make sure a new version of each subgraph has been deployed for each network (if changes were made). Gather the deployment ID for each new version (the ID changes with each version that gets deployed).
- In the pipeline yaml file, update the deployment ID's and the secret name.
- If there are new entities from your subgraph updates, you'll need to add those (in both the sources and sinks section).
- Either update an existing pipeline or create a new pipeline. Here are sample commands for each:

`goldsky pipeline update subgraph-beta --definition-path /src/pipelines/subgraph-beta.yaml`  
`goldsky pipeline create subgraph-beta --definition-path /src/pipelines/subgraph-beta.yaml`

### Goldsky Auth
In the Goldsky UI, make sure you are on the Splits project and go to the Settings tab. Create a new API key and save it in `.env` in this repo (you cannot access that key again from the UI).

Run `goldsky login`, then paste in that API key when prompted.