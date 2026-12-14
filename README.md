# Splits Subgraph

The subgraph behind the Splits Explorer and the Splits GraphQL API. It indexes the Splits protocol contracts (v1 and v2 splits, waterfalls, swappers, pass-through wallets, vesting and liquid splits) on every chain Splits supported.

**This repository is no longer maintained.** Splits has stopped running the hosted indexer, Explorer and GraphQL API. The code stays here for reference and for anyone who wants to run it themselves.

- To use the Splits contracts directly, or to find the contracts an address is involved in, see [0xSplits/protocol](https://github.com/0xSplits/protocol).
- The indexer's final state is published as a [snapshot release](https://github.com/0xSplits/protocol/releases) in that repository.

## Build

```bash
pnpm install
pnpm subgraph:prepare:<network>   # mainnet, polygon, optimism, arbitrum, xdai, bsc, zora, base, sepolia, base-sepolia
pnpm build
```

`subgraph:prepare:<network>` fills `subgraph.template.yaml` and `schema.template.graphql` from `config/<network>.json`, picks the network's SplitMain ABI and mappings, and runs `graph codegen`. Ethereum mainnet uses its own SplitMain mappings, which rely on call handlers, so indexing it needs an archive node with tracing.

## Run it yourself

Deploy the built subgraph to your own [graph-node](https://github.com/graphprotocol/graph-node). With a local graph-node and IPFS running:

```bash
pnpm create-local
pnpm deploy-local
```

Splits ran it on Goldsky, which mirrored each chain's subgraph into one shared Postgres database. The Goldsky pipeline configs (`src/pipelines`) and the scripts in `scripts/` are what Splits used for that and are kept for reference.

## License

[Apache-2.0](LICENSE)
