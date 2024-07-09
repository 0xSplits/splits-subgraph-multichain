import { Address, BigInt, store } from '@graphprotocol/graph-ts'
import { CreateLS1155Clone } from '../generated/LiquidSplitFactory/LiquidSplitFactory'
import {
  CreateLiquidSplit,
  TransferSingle,
  FullLiquidSplit as LiquidSplitContract,
  TransferBatch,
  Transfer,
} from '../generated/LiquidSplit/FullLiquidSplit'
import {
  ChaosSplit,
  Transfer as TransferChaos,
} from '../generated/Chaos/ChaosSplit'
import { LiquidSplit as LiquidSplitTemplate } from '../generated/templates'
import {
  LiquidSplit,
  Holder,
  Split,
  AccountEventActualType,
} from '../generated/schema'
import {
  AccountType,
  ADDED_PREFIX,
  createAccount,
  createJointId,
  createTransactionIfMissing,
  encodeDataJSON,
  getLiquidSplit,
  PERCENTAGE_SCALE,
  REMOVED_PREFIX,
  ZERO,
  ZERO_ADDRESS,
} from './helpers'

const FACTORY_GENERATED_TOTAL_SUPPLY = BigInt.fromI64(1e3 as i64)
const CHAOS_MULTIPLIER = BigInt.fromI64(1e6 as i64)
const CHAOS_TOTAL_SUPPLY = BigInt.fromI64(1e3 as i64)
const CREATE_LIQUID_SPLIT_EVENT_PREFIX = 'clse'
const TRANSFER_NFT_EVENT_PREFIX = 'tne'

export function handleCreateLiquidSplit(event: CreateLiquidSplit): void {
  // If the event has a payoutSplit arg and it's a valid split id, we're going to
  // assume it's a legit liquid split that is extending our abstract contract. If this
  // ever breaks, we'll need to update to verify that the contract has a valid
  // scaledPercentBalanceOf function.
  let txHash = event.transaction.hash.toHexString()

  let payoutSplitId = event.params.payoutSplit.toHexString()
  // Payout split already exists for these liquid splits, but not for the
  // CreateLS1155Clone event. Order of events determines processing order across
  // different data sources, and the clone event comes before the create split event
  // (but the CreateLiquidSplit event comes after).
  let payoutSplit = Split.load(payoutSplitId)
  if (!payoutSplit) return
  payoutSplit.parentEntityType = 'liquidSplit'
  payoutSplit.save()

  let isFactoryGenerated = false
  let isChaosSplit = false
  handleLiquidSplitCreation(
    event.address,
    isFactoryGenerated,
    event.block.timestamp,
    txHash,
    event.logIndex,
    event.block.number.toI32(),
    isChaosSplit,
  )
}

export function handleCreateLiquidSplitClone(event: CreateLS1155Clone): void {
  let isFactoryGenerated = true
  let isChaosSplit = false
  handleLiquidSplitCreation(
    event.params.ls,
    isFactoryGenerated,
    event.block.timestamp,
    event.transaction.hash.toHexString(),
    event.logIndex,
    event.block.number.toI32(),
    isChaosSplit,
  )
}

export function handleTransferSingle1155(event: TransferSingle): void {
  let liquidSplitId = event.address.toHexString()

  let liquidSplit = getLiquidSplit(liquidSplitId)

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp

  let fromAddressString = event.params.from.toHexString()
  let toAddressString = event.params.to.toHexString()
  if (liquidSplit.isFactoryGenerated) {
    if (fromAddressString != ZERO_ADDRESS) {
      let fromHolder = getHolder(
        fromAddressString,
        liquidSplitId,
        blockNumber,
        timestamp,
      )
      let newOwnership = fromHolder.ownership.minus(
        event.params.amount
          .times(PERCENTAGE_SCALE)
          .div(FACTORY_GENERATED_TOTAL_SUPPLY),
      )
      updateHolderOwnership(fromHolder, newOwnership)
    }
    if (toAddressString != ZERO_ADDRESS) {
      let toHolder = getHolder(
        toAddressString,
        liquidSplitId,
        blockNumber,
        timestamp,
      )
      let newOwnership = toHolder.ownership.plus(
        event.params.amount
          .times(PERCENTAGE_SCALE)
          .div(FACTORY_GENERATED_TOTAL_SUPPLY),
      )
      updateHolderOwnership(toHolder, newOwnership)
    }
  } else {
    updateHolderOwnershipNonFactoryLiquidSplit(
      event.address,
      event.params.from,
      event.params.to,
      blockNumber,
      timestamp,
    )
  }

  // Save event
  saveTransferEvents(
    liquidSplitId,
    fromAddressString,
    toAddressString,
    event.params.amount,
    event.block.timestamp,
    event.transaction.hash.toHexString(),
    event.logIndex,
  )
}

export function handleTransferBatch1155(event: TransferBatch): void {
  let liquidSplitId = event.address.toHexString()

  let liquidSplit = getLiquidSplit(liquidSplitId)

  let fromAddressString = event.params.from.toHexString()
  let toAddressString = event.params.to.toHexString()
  let totalAmount = BigInt.fromI64(0)
  for (let i: i32 = 0; i < event.params.amounts.length; i++) {
    totalAmount += event.params.amounts[i]
  }

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp
  if (liquidSplit.isFactoryGenerated) {
    if (fromAddressString != ZERO_ADDRESS) {
      let fromHolder = getHolder(
        fromAddressString,
        liquidSplitId,
        blockNumber,
        timestamp,
      )
      let newOwnership = fromHolder.ownership.minus(
        totalAmount.times(PERCENTAGE_SCALE).div(FACTORY_GENERATED_TOTAL_SUPPLY),
      )
      updateHolderOwnership(fromHolder, newOwnership)
    }
    if (toAddressString != ZERO_ADDRESS) {
      let toHolder = getHolder(
        toAddressString,
        liquidSplitId,
        blockNumber,
        timestamp,
      )
      let newOwnership = toHolder.ownership.plus(
        totalAmount.times(PERCENTAGE_SCALE).div(FACTORY_GENERATED_TOTAL_SUPPLY),
      )
      updateHolderOwnership(toHolder, newOwnership)
    }
  } else {
    updateHolderOwnershipNonFactoryLiquidSplit(
      event.address,
      event.params.from,
      event.params.to,
      blockNumber,
      timestamp,
    )
  }

  // Save event
  saveTransferEvents(
    liquidSplitId,
    fromAddressString,
    toAddressString,
    totalAmount,
    event.block.timestamp,
    event.transaction.hash.toHexString(),
    event.logIndex,
  )
}

export function handleTransferChaos721(event: TransferChaos): void {
  // Only the first 1000 tokens are part of the chaos liquid split
  let shouldSkip = event.params.tokenId > BigInt.fromI32(999)
  if (shouldSkip) return

  let liquidSplitId = event.address.toHexString()
  // Cant use getLiquidSplit because it will throw an error if it doesn't exist, which it won't
  // on the first execution of this.
  let liquidSplit = LiquidSplit.load(liquidSplitId)

  // Create liquid split if missing (only needed for first transfer event)
  if (!liquidSplit) {
    let isChaosSplit = true
    let isFactoryGenerated = false
    handleLiquidSplitCreation(
      event.address,
      isFactoryGenerated,
      event.block.timestamp,
      event.transaction.hash.toHexString(),
      event.logIndex,
      event.block.number.toI32(),
      isChaosSplit,
    )
  }

  // Handle transfer
  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp
  let chaosContract = ChaosSplit.bind(event.address)

  let fromAddressString = event.params.from.toHexString()
  if (fromAddressString != ZERO_ADDRESS) {
    let fromHolder = getHolder(
      fromAddressString,
      liquidSplitId,
      blockNumber,
      timestamp,
    )
    let ownership =
      (chaosContract.superchargeBalances(event.params.from) *
        CHAOS_MULTIPLIER) /
      CHAOS_TOTAL_SUPPLY
    updateHolderOwnership(fromHolder, ownership)
  }

  let toAddressString = event.params.to.toHexString()
  if (toAddressString != ZERO_ADDRESS) {
    let toHolder = getHolder(
      toAddressString,
      liquidSplitId,
      blockNumber,
      timestamp,
    )
    let ownership =
      (chaosContract.superchargeBalances(event.params.to) * CHAOS_MULTIPLIER) /
      CHAOS_TOTAL_SUPPLY
    updateHolderOwnership(toHolder, ownership)
  }

  // Save event
  saveTransferEvents(
    liquidSplitId,
    fromAddressString,
    toAddressString,
    BigInt.fromI64(1),
    event.block.timestamp,
    event.transaction.hash.toHexString(),
    event.logIndex,
  )
}

export function handleTransfer721(event: Transfer): void {
  let liquidSplitId = event.address.toHexString()

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp

  updateHolderOwnershipNonFactoryLiquidSplit(
    event.address,
    event.params.from,
    event.params.to,
    blockNumber,
    timestamp,
  )

  // Save event
  saveTransferEvents(
    liquidSplitId,
    event.params.from.toHexString(),
    event.params.to.toHexString(),
    BigInt.fromI64(1),
    event.block.timestamp,
    event.transaction.hash.toHexString(),
    event.logIndex,
  )
}

function handleLiquidSplitCreation(
  liquidSplitAddress: Address,
  isFactoryGenerated: boolean,
  timestamp: BigInt,
  txHash: string,
  logIdx: BigInt,
  blockNumber: i32,
  isChaosSplit: boolean,
): void {
  let liquidSplitId = liquidSplitAddress.toHexString()
  createTransactionIfMissing(txHash)

  createAccount(liquidSplitId, AccountType.liquidSplit, blockNumber, timestamp)
  let liquidSplit = new LiquidSplit(liquidSplitId)
  liquidSplit.account = liquidSplitId
  liquidSplit.isFactoryGenerated = isFactoryGenerated

  // Fetch distributor fee and payout split
  let liquidSplitContract = LiquidSplitContract.bind(liquidSplitAddress)
  liquidSplit.distributorFee = liquidSplitContract.distributorFee()
  liquidSplit.split = liquidSplitContract.payoutSplit().toHexString()

  liquidSplit.save()
  if (!isChaosSplit) {
    // Don't need to create a template for chaos, tracking it's events manually
    LiquidSplitTemplate.create(liquidSplitAddress)
  }

  // Save event
  let createLiquidSplitEventId = createJointId([
    CREATE_LIQUID_SPLIT_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let createLiquidSplitEvent = new AccountEventActualType(
    createLiquidSplitEventId,
  )
  createLiquidSplitEvent.eventType = 'createLiquidSplitEvent'
  createLiquidSplitEvent.accountType = 'liquidSplit'
  createLiquidSplitEvent.timestamp = timestamp
  createLiquidSplitEvent.transaction = txHash
  createLiquidSplitEvent.account = liquidSplitId
  createLiquidSplitEvent.logIndex = logIdx
  createLiquidSplitEvent.data = ''
  createLiquidSplitEvent.save()
}

function getHolder(
  accountId: string,
  liquidSplitId: string,
  blockNumber: i32,
  timestamp: BigInt,
): Holder {
  let holderId = createJointId([liquidSplitId, accountId])
  let holder = Holder.load(holderId)
  if (!holder) {
    createAccount(accountId, AccountType.user, blockNumber, timestamp)
    holder = new Holder(holderId)
    holder.liquidSplit = liquidSplitId
    holder.account = accountId
    holder.ownership = ZERO
  }

  return holder
}

function updateHolderOwnershipNonFactoryLiquidSplit(
  liquidSplitAddress: Address,
  fromAddress: Address,
  toAddress: Address,
  blockNumber: i32,
  timestamp: BigInt,
): void {
  let liquidSplitContract = LiquidSplitContract.bind(liquidSplitAddress)
  let liquidSplitId = liquidSplitAddress.toHexString()

  let fromAddressString = fromAddress.toHexString()
  let toAddressString = toAddress.toHexString()

  if (fromAddressString == ZERO_ADDRESS || toAddressString == ZERO_ADDRESS) {
    // If it's a mint or burn, need to update all holders ownership
    if (fromAddressString != ZERO_ADDRESS) {
      let fromHolder = getHolder(
        fromAddressString,
        liquidSplitId,
        blockNumber,
        timestamp,
      )
      let ownership = liquidSplitContract.scaledPercentBalanceOf(fromAddress)
      updateHolderOwnership(fromHolder, ownership)
    }

    if (toAddressString != ZERO_ADDRESS) {
      let toHolder = getHolder(
        toAddressString,
        liquidSplitId,
        blockNumber,
        timestamp,
      )
      let ownership = liquidSplitContract.scaledPercentBalanceOf(toAddress)
      updateHolderOwnership(toHolder, ownership)
    }

    let liquidSplit = LiquidSplit.load(liquidSplitId) as LiquidSplit
    let holders = liquidSplit.holders.load()
    for (let i = 0; i < holders.length; i++) {
      let holder = holders[i]
      // Only update if it's not the from/to address (i.e. we haven't already updated it)
      if (
        holder.account != fromAddressString &&
        holder.account != toAddressString
      ) {
        holder.ownership = liquidSplitContract.scaledPercentBalanceOf(
          Address.fromString(holder.account),
        )
        holder.save()
      }
    }
  } else {
    // if it's a transfer, just update the from/to ownership
    let fromHolder = getHolder(
      fromAddressString,
      liquidSplitId,
      blockNumber,
      timestamp,
    )
    let fromOwnership = liquidSplitContract.scaledPercentBalanceOf(fromAddress)
    updateHolderOwnership(fromHolder, fromOwnership)

    let toHolder = getHolder(
      toAddressString,
      liquidSplitId,
      blockNumber,
      timestamp,
    )
    let toOwnership = liquidSplitContract.scaledPercentBalanceOf(toAddress)
    updateHolderOwnership(toHolder, toOwnership)
  }
}

function saveTransferEvents(
  liquidSplitId: string,
  fromAddress: string,
  toAddress: string,
  amount: BigInt | null,
  timestamp: BigInt,
  txHash: string,
  logIdx: BigInt,
): void {
  createTransactionIfMissing(txHash)

  let nftTransferEventId = createJointId([
    TRANSFER_NFT_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let nftTransferEvent = new AccountEventActualType(nftTransferEventId)
  nftTransferEvent.eventType = 'nftTransferEvent'
  nftTransferEvent.accountType = 'liquidSplit'
  nftTransferEvent.timestamp = timestamp
  nftTransferEvent.transaction = txHash
  nftTransferEvent.account = liquidSplitId
  nftTransferEvent.logIndex = logIdx

  let data = new Map<string, string>()
  data.set('transferType', getTransferType(fromAddress, toAddress))
  if (amount) {
    data.set('amount', amount.toString())
  }
  nftTransferEvent.data = encodeDataJSON(data)

  nftTransferEvent.save()

  if (toAddress != ZERO_ADDRESS) {
    let nftAddedEventId = createJointId([ADDED_PREFIX, nftTransferEventId])
    let nftAddedEvent = new AccountEventActualType(nftAddedEventId)
    nftAddedEvent.eventType = 'nftAddedEvent'
    nftAddedEvent.accountType = 'user'
    nftAddedEvent.timestamp = timestamp
    nftAddedEvent.transaction = txHash
    nftAddedEvent.account = toAddress
    nftAddedEvent.logIndex = logIdx
    nftAddedEvent.upstreamAccount = liquidSplitId
    nftAddedEvent.upstreamEventId = nftTransferEventId
    nftAddedEvent.data = ''
    nftAddedEvent.save()
  }

  if (fromAddress != ZERO_ADDRESS) {
    let nftRemovedEventId = createJointId([REMOVED_PREFIX, nftTransferEventId])
    let nftRemovedEvent = new AccountEventActualType(nftRemovedEventId)
    nftRemovedEvent.eventType = 'nftRemovedEvent'
    nftRemovedEvent.accountType = 'user'
    nftRemovedEvent.timestamp = timestamp
    nftRemovedEvent.transaction = txHash
    nftRemovedEvent.account = fromAddress
    nftRemovedEvent.logIndex = logIdx
    nftRemovedEvent.upstreamAccount = liquidSplitId
    nftRemovedEvent.upstreamEventId = nftTransferEventId
    nftRemovedEvent.data = ''
    nftRemovedEvent.save()
  }
}

function getTransferType(fromAddress: string, toAddress: string): string {
  if (fromAddress == ZERO_ADDRESS) {
    return 'mint'
  }
  if (toAddress === ZERO_ADDRESS) {
    return 'burn'
  }

  return 'transfer'
}

function updateHolderOwnership(holder: Holder, newOwnership: BigInt): void {
  if (newOwnership == ZERO) {
    store.remove('Holder', holder.id)
  } else {
    holder.ownership = newOwnership
    holder.save()
  }
}
