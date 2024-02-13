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

### Deploy

