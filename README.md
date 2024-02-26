# 0xSplits Subgraph


### Install

```bash
pnpm install
```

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


For DB and Pipeline setup, see instructions [here](/src/pipelines/README.md)

### Deploy

There is a deploy script at scripts/deploy.ts. When calling it you pass it a network and a version number. It will handle both building the subgraph files & deploying to goldsky. Example call:

`pnpm ts-node scripts/subgraph/deploy.ts --network=polygon --version=0.0.3`

To deploy to all chains use the deployAll script, which just requires a version:

`pnpm ts-node scripts/subgraph/deployAll.ts --version=0.0.3`

### Goldsky Auth
In the Goldsky UI, make sure you are on the Splits project and go to the Settings tab. Create a new API key and save it in `.env` in this repo (you cannot access that key again from the UI). Then switch to the splits-publicgoods project in the Goldsky UI. Do the same thing, go to Settings and create a new API key. Also save that key in `.env` (the names matter, use the names in `.env.sample`).

If you are going to manually run goldsky commands, you can run `goldsky login` and then paste in the API key depending on which project you want to interact with. If you just use the scripts you don't need to do that.
