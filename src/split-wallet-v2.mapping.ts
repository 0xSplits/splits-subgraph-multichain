import {
  ExecCalls,
  OwnershipTransferred,
  SetPaused,
  SplitDistributed,
  SplitUpdated,
} from '../generated/templates/SplitWalletV2/PullSplit'
import {
  WalletExecCallEvent,
  Call,
  OwnershipTransferredEvent,
  DistributionPausedEvent,
  Split,
  SplitRecipient,
  DistributeDistributionEvent,
  ReceiveDistributionEvent,
  AccountEventActualType,
} from '../generated/schema'
import {
  AccountType,
  DISTRIBUTE_PREFIX,
  DISTRIBUTION_EVENT_PREFIX,
  RECEIVE_PREFIX,
  ZERO,
  ZERO_ADDRESS,
  addContractEarnings,
  addContractWithdrawals,
  createAccount,
  createAndUpdateAccount,
  createJointId,
  createTransactionIfMissing,
  encodeDataJSON,
  getSplit,
  saveControlTransferEvents,
  saveDistributeEvent,
  saveSetSplitEvent,
  saveSplitRecipientAddedEvent,
  saveSplitRecipientRemovedEvent,
  saveToken,
  updateAccount,
  updateDistributionAmount,
} from './helpers'
import { BigInt, store } from '@graphprotocol/graph-ts'

const WALLET_EXEC_CALL_PREFIX = 'wece'
const OWNERSHIP_TRANSFERRED_PREFIX = 'ote'
const DISTRIBUTION_PAUSED_EVENT_PREFIX = 'dpe'
const DISTRIBUTE_FEE_UPDATED_EVENT_PREFIX = 'dfe'

export function handleExecCalls(event: ExecCalls): void {
  let txHash = event.transaction.hash.toHexString()
  let timestamp = event.block.timestamp
  let logIndex = event.logIndex

  let transaction = createTransactionIfMissing(txHash)

  let eventId = createJointId([
    WALLET_EXEC_CALL_PREFIX,
    txHash,
    logIndex.toString(),
  ])

  let execEvent = new WalletExecCallEvent(eventId)

  execEvent.timestamp = timestamp
  execEvent.account = event.address.toHexString()
  execEvent.logIndex = logIndex
  execEvent.upstreamAccount = event.address.toHexString()
  execEvent.transaction = transaction.id

  let calls = event.params.calls

  for (let i = 0; i < calls.length; i++) {
    let callId = createJointId([
      txHash,
      calls[i].to.toHexString(),
      i.toString(),
    ])

    let call = new Call(callId)

    call.data = calls[i].data
    call.value = calls[i].value
    call.to = calls[i].to
    call.event = eventId

    call.save()
  }

  execEvent.save()
}

export function handleOwnershipTransferred(event: OwnershipTransferred): void {
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  let logIndex = event.logIndex

  let transaction = createTransactionIfMissing(txHash)

  let eventId = createJointId([
    OWNERSHIP_TRANSFERRED_PREFIX,
    txHash,
    logIndex.toString(),
  ])

  let ownershipTransferredEvent = new OwnershipTransferredEvent(eventId)
  ownershipTransferredEvent.timestamp = timestamp
  ownershipTransferredEvent.account = event.address.toHexString()
  ownershipTransferredEvent.logIndex = logIndex
  ownershipTransferredEvent.oldOwner = event.params.oldOwner.toHexString()
  ownershipTransferredEvent.newOwner = event.params.newOwner.toHexString()
  ownershipTransferredEvent.upstreamAccount = event.address.toHexString()
  ownershipTransferredEvent.transaction = transaction.id

  createAndUpdateAccount(
    ownershipTransferredEvent.newOwner,
    event.block.number.toI32(),
    timestamp,
  )

  ownershipTransferredEvent.save()

  saveControlTransferEvents(
    timestamp,
    txHash,
    logIndex,
    event.address.toHexString(),
    'transfer',
    ownershipTransferredEvent.oldOwner,
    ownershipTransferredEvent.newOwner,
  )

  let split = getSplit(event.address.toHexString())
  split.controller = ownershipTransferredEvent.newOwner
  split.save()
}

export function handleSetPaused(event: SetPaused): void {
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  let logIndex = event.logIndex

  let transaction = createTransactionIfMissing(txHash)

  let eventId = createJointId([
    DISTRIBUTION_PAUSED_EVENT_PREFIX,
    txHash,
    logIndex.toString(),
  ])

  let distributionPausedEvent = new DistributionPausedEvent(eventId)
  distributionPausedEvent.timestamp = timestamp
  distributionPausedEvent.account = event.address.toHexString()
  distributionPausedEvent.logIndex = logIndex
  distributionPausedEvent.paused = event.params.paused
  distributionPausedEvent.upstreamAccount = event.address.toHexString()
  distributionPausedEvent.transaction = transaction.id
  distributionPausedEvent.save()

  let split = getSplit(distributionPausedEvent.account)

  split.distributionsPaused = distributionPausedEvent.paused
  split.save()
}

export function handleSplitUpdated(event: SplitUpdated): void {
  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  let logIdx = event.logIndex
  let splitId = event.address.toHexString()

  let transaction = createTransactionIfMissing(txHash)

  saveSetSplitEvent(timestamp, txHash, logIdx, splitId, 'update')

  let split = getSplit(splitId)
  if (!split) return

  updateAccount(splitId, blockNumber, timestamp)

  let accounts = event.params._split.recipients
  let allocations = event.params._split.allocations
  let distributeFee = BigInt.fromI32(event.params._split.distributionIncentive)

  let oldRecipients = split.recipients.load()
  let oldRecipientIds = oldRecipients.map<string>((recipient) => recipient.id)
  let newRecipientIdSet = new Set<string>()

  for (let i: i32 = 0; i < accounts.length; i++) {
    let accountId = accounts[i].toHexString()
    createAccount(accountId, AccountType.user, blockNumber, timestamp)

    let recipientId = createJointId([splitId, accountId, i.toString()])
    newRecipientIdSet.add(recipientId)

    let recipient = new SplitRecipient(recipientId)
    recipient.account = accountId
    recipient.split = splitId
    recipient.ownership = allocations[i]
    recipient.idx = BigInt.fromI32(i)

    recipient.save()

    if (!oldRecipientIds.includes(recipientId)) {
      saveSplitRecipientAddedEvent(
        timestamp,
        txHash,
        logIdx,
        splitId,
        accountId,
        recipient.idx,
        allocations[i],
      )
    }
  }

  for (let i: i32 = 0; i < oldRecipientIds.length; i++) {
    let recipient = oldRecipients[i]
    if (!newRecipientIdSet.has(recipient.id)) {
      saveSplitRecipientRemovedEvent(
        timestamp,
        txHash,
        logIdx,
        splitId,
        recipient.account,
        recipient.idx,
      )
      store.remove('SplitRecipient', recipient.id)
    }
  }

  if (split.distributorFee !== distributeFee) {
    let distributeFeeId = createJointId([
      DISTRIBUTE_FEE_UPDATED_EVENT_PREFIX,
      txHash,
      logIdx.toString(),
    ])
    let distributeFeeEvent = new AccountEventActualType(distributeFeeId)
    distributeFeeEvent.eventType = 'distributionFeeUpdatedEvent'
    distributeFeeEvent.accountType = 'split'
    distributeFeeEvent.timestamp = timestamp
    distributeFeeEvent.account = splitId
    distributeFeeEvent.logIndex = logIdx
    distributeFeeEvent.upstreamAccount = splitId
    distributeFeeEvent.transaction = transaction.id

    let data = new Map<string, string>()
    data.set('distributorFee', distributeFee.toString())
    distributeFeeEvent.data = encodeDataJSON(data)

    distributeFeeEvent.save()
  }

  split.distributorFee = distributeFee

  split.save()
}

export function handleSplitDistributed(event: SplitDistributed): void {
  let timestamp = event.block.timestamp
  let blockNumber = event.block.number.toI32()
  let txHash = event.transaction.hash.toHexString()
  let logIdx = event.logIndex
  let splitId = event.address.toHexString()
  let tokenId = event.params.token.toHexString()
  let amount = event.params.amount
  let distributorAddress = event.params.distributor.toHexString()

  saveDistributeEvent(
    timestamp,
    txHash,
    logIdx,
    splitId,
    tokenId,
    amount,
    distributorAddress,
  )

  let split = getSplit(splitId)

  let totalAllocation = getTotalAllocation(split)

  saveToken(tokenId)

  let distributionEventId = createJointId([
    DISTRIBUTION_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])

  updateDistributionAmount(splitId, tokenId, amount)

  updateAccount(splitId, blockNumber, timestamp)

  let distributorFee = split.distributorFee
  if (distributorFee != ZERO) {
    let distributorAmount = amount.times(distributorFee).div(totalAllocation)
    amount = amount.minus(distributorAmount)

    if (distributorAddress != ZERO_ADDRESS) {
      createAccount(
        distributorAddress,
        AccountType.user,
        blockNumber,
        timestamp,
      )

      let distributeDistributionEventId = createJointId([
        DISTRIBUTE_PREFIX,
        distributionEventId,
        distributorAddress,
      ])
      let distributeDistributionEvent = new DistributeDistributionEvent(
        distributeDistributionEventId,
      )
      distributeDistributionEvent.timestamp = timestamp
      distributeDistributionEvent.account = distributorAddress
      distributeDistributionEvent.logIndex = logIdx
      distributeDistributionEvent.token = tokenId
      distributeDistributionEvent.amount = distributorAmount
      distributeDistributionEvent.distributionEvent = distributionEventId
      distributeDistributionEvent.upstreamAccount = splitId
      distributeDistributionEvent.save()
    }
  }

  let recipients = split.recipients.load()
  for (let i: i32 = 0; i < recipients.length; i++) {
    let recipient = recipients[i]
    let ownership = recipient.ownership
    let recipientAmount = amount.times(ownership).div(totalAllocation)

    let receiveDistributionEventId = createJointId([
      RECEIVE_PREFIX,
      distributionEventId,
      recipient.account,
    ])
    let receiveDistributionEvent = new ReceiveDistributionEvent(
      receiveDistributionEventId,
    )
    receiveDistributionEvent.timestamp = timestamp
    receiveDistributionEvent.account = recipient.account
    receiveDistributionEvent.logIndex = logIdx
    receiveDistributionEvent.token = tokenId
    receiveDistributionEvent.amount = recipientAmount
    receiveDistributionEvent.distributionEvent = distributionEventId
    receiveDistributionEvent.upstreamAccount = splitId
    receiveDistributionEvent.save()

    if (split.distributeDirection == 'push') {
      addContractEarnings(splitId, recipient.id, tokenId, recipientAmount)
      addContractWithdrawals(splitId, recipient.id, tokenId, recipientAmount)
    }
    // In pull flow the contract earnings get updated during transfer event
  }
}

function getTotalAllocation(split: Split): BigInt {
  let totalAllocation = ZERO
  let recipients = split.recipients.load()
  for (let i = 0; i < recipients.length; i++) {
    totalAllocation = totalAllocation.plus(recipients[i].ownership)
  }

  return totalAllocation
}
