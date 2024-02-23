# 0xSplits Subgraph


### Install

```bash
pnpm install
```

### Prepare

```bash
pnpm prepare:${NETWORK} (mainnet, polygon)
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

`pnpm ts-node scripts/deploy.ts --network=polygon --version=0.0.3`
