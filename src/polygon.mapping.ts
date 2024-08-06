import { Address, store, BigInt } from '@graphprotocol/graph-ts'
import {
  CancelControlTransfer,
  ControlTransfer,
  CreateSplit,
  DistributeERC20,
  DistributeETH,
  InitiateControlTransfer,
  UpdateSplit,
  Withdrawal,
} from '../generated/SplitMain/SplitMain'
import { LiquidSplit, Split, SplitRecipient } from '../generated/schema'
import {
  createJointId,
  saveWithdrawalEvent,
  saveDistributeEvent,
  distributeSplit,
  handleTokenWithdrawal,
  saveControlTransferEvents,
  saveSetSplitEvent,
  saveSplitRecipientAddedEvent,
  saveSplitRecipientRemovedEvent,
  getSplit,
  getAccountIdForSplitEvents,
  ZERO_ADDRESS,
  handleTokenWithdrawalEvent,
  createAccount,
  updateAccount,
  AccountType,
  getBasicContract,
  PERCENTAGE_SCALE,
} from './helpers'

export function handleCancelControlTransfer(
  event: CancelControlTransfer,
): void {
  let splitId = event.params.split.toHexString()
  let split = getSplit(splitId)

  let oldPotentialController = split.newPotentialController
  split.newPotentialController = Address.zero().toHexString()
  split.save()

  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  let logIdx = event.logIndex

  saveControlTransferEvents(
    timestamp,
    txHash,
    logIdx,
    split.id,
    'cancel',
    split.controller,
    oldPotentialController,
  )
}

export function handleControlTransfer(event: ControlTransfer): void {
  let splitId = event.params.split.toHexString()
  let split = getSplit(splitId)

  let oldController = split.controller
  split.controller = event.params.newController.toHexString()
  split.newPotentialController = Address.zero().toHexString()
  split.save()

  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  let logIdx = event.logIndex

  saveControlTransferEvents(
    timestamp,
    txHash,
    logIdx,
    split.id,
    'transfer',
    oldController,
    split.controller,
  )
}

export function handleCreateSplit(event: CreateSplit): void {
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  let logIdx = event.logIndex
  let splitId = event.params.split.toHexString()
  let blockNumber = event.block.number.toI32()
  let accounts = event.params.accounts
  let percentAllocations = event.params.percentAllocations
  let controllerId = event.params.controller.toHexString()

  saveSetSplitEvent(timestamp, txHash, logIdx, splitId, 'create')

  createAccount(controllerId, AccountType.user, blockNumber, timestamp)

  createAccount(splitId, AccountType.split, blockNumber, timestamp)
  let split = new Split(splitId)
  split.account = splitId
  split.controller = event.params.controller.toHexString()
  split.newPotentialController = Address.zero().toHexString()
  split.distributorFee = event.params.distributorFee
  split.distributeDirection = 'pull'
  split.distributionsPaused = false
  split.creator = ZERO_ADDRESS

  for (let i: i32 = 0; i < accounts.length; i++) {
    let accountId = accounts[i].toHexString()
    createAccount(accountId, AccountType.user, blockNumber, timestamp)

    let recipientId = createJointId([splitId, accountId, i.toString()])
    let recipient = new SplitRecipient(recipientId)
    recipient.split = splitId
    recipient.account = accountId
    recipient.idx = BigInt.fromI32(i)
    recipient.ownership = percentAllocations[i]
    recipient.save()

    saveSplitRecipientAddedEvent(
      timestamp,
      txHash,
      logIdx,
      splitId,
      accountId,
      recipient.idx,
      percentAllocations[i],
      PERCENTAGE_SCALE,
    )
  }

  let liquidSplitController = LiquidSplit.load(controllerId)
  if (liquidSplitController) {
    split.parentEntityType = 'liquidSplit'
  }

  split.save()
}

export function handleDistributeERC20(event: DistributeERC20): void {
  // TODO: explore cleaning this up w union type
  let timestamp = event.block.timestamp
  let blockNumber = event.block.number.toI32()
  let txHash = event.transaction.hash.toHexString()
  let logIdx = event.logIndex
  let splitId = event.params.split.toHexString()
  let tokenId = event.params.token.toHexString()
  let amount = event.params.amount
  let distributorAddress = event.params.distributorAddress
  saveDistributeEvent(
    timestamp,
    txHash,
    logIdx,
    splitId,
    tokenId,
    amount,
    distributorAddress.toHexString(),
  )

  let splitMain = getBasicContract(
    event.address.toHexString(),
    blockNumber,
    timestamp,
  )

  distributeSplit(
    splitMain.id,
    timestamp,
    txHash,
    logIdx,
    splitId,
    tokenId,
    amount,
    distributorAddress,
    blockNumber,
  )
}

export function handleDistributeETH(event: DistributeETH): void {
  // TODO: explore cleaning this up w union type
  let timestamp = event.block.timestamp
  let blockNumber = event.block.number.toI32()
  let txHash = event.transaction.hash.toHexString()
  let logIdx = event.logIndex
  let splitId = event.params.split.toHexString()
  let tokenId = Address.zero().toHexString()
  let amount = event.params.amount
  let distributorAddress = event.params.distributorAddress
  saveDistributeEvent(
    timestamp,
    txHash,
    logIdx,
    splitId,
    tokenId,
    amount,
    distributorAddress.toHexString(),
  )

  let splitMain = getBasicContract(
    event.address.toHexString(),
    blockNumber,
    timestamp,
  )

  distributeSplit(
    splitMain.id,
    timestamp,
    txHash,
    logIdx,
    splitId,
    tokenId,
    amount,
    distributorAddress,
    blockNumber,
  )
}

export function handleInitiateControlTransfer(
  event: InitiateControlTransfer,
): void {
  let splitId = event.params.split.toHexString()
  let split = getSplit(splitId)

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp

  let newPotentialController = event.params.newPotentialController.toHexString()
  createAccount(
    newPotentialController,
    AccountType.user,
    blockNumber,
    timestamp,
  )

  split.newPotentialController = newPotentialController
  split.save()

  let txHash = event.transaction.hash.toHexString()
  let logIdx = event.logIndex

  saveControlTransferEvents(
    timestamp,
    txHash,
    logIdx,
    split.id,
    'initiate',
    split.controller,
    split.newPotentialController,
  )
}

export function handleUpdateSplit(event: UpdateSplit): void {
  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  let logIdx = event.logIndex
  let splitId = event.params.split.toHexString()

  saveSetSplitEvent(timestamp, txHash, logIdx, splitId, 'update')

  // use new object for partial updates when existing values not needed
  let split = getSplit(splitId)

  let eventsAccountId = getAccountIdForSplitEvents(splitId)
  let shouldSaveRecipientEvents = eventsAccountId == splitId

  updateAccount(splitId, blockNumber, timestamp)
  split.distributorFee = event.params.distributorFee
  let oldRecipients = split.recipients.load()
  let oldRecipientIds = oldRecipients.map<string>((recipient) => recipient.id)
  let newRecipientIdSet = new Set<string>()

  let accounts = event.params.accounts
  let percentAllocations = event.params.percentAllocations
  for (let i: i32 = 0; i < accounts.length; i++) {
    let accountId = accounts[i].toHexString()
    createAccount(accountId, AccountType.user, blockNumber, timestamp)

    let recipientId = createJointId([splitId, accountId, i.toString()])
    newRecipientIdSet.add(recipientId)
    let recipient = new SplitRecipient(recipientId)
    recipient.account = accountId
    recipient.split = splitId
    recipient.idx = BigInt.fromI32(i)
    recipient.ownership = percentAllocations[i]
    recipient.save()

    if (shouldSaveRecipientEvents && !oldRecipientIds.includes(recipientId)) {
      saveSplitRecipientAddedEvent(
        timestamp,
        txHash,
        logIdx,
        splitId,
        accountId,
        recipient.idx,
        percentAllocations[i],
        PERCENTAGE_SCALE,
      )
    }
  }

  // delete existing recipients not in updated split
  for (let i: i32 = 0; i < oldRecipientIds.length; i++) {
    let recipient = oldRecipients[i]
    // remove recipients no longer in split
    if (!newRecipientIdSet.has(recipient.id)) {
      if (shouldSaveRecipientEvents)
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

  split.save()
}

export function handleWithdrawal(event: Withdrawal): void {
  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  let logIdx = event.logIndex
  let account = event.params.account.toHexString()
  let ethAmount = event.params.ethAmount
  let tokens = event.params.tokens
  let tokenAmounts = event.params.tokenAmounts

  let splitMain = getBasicContract(
    event.address.toHexString(),
    blockNumber,
    timestamp,
  )

  let withdrawalEventId = saveWithdrawalEvent(
    timestamp,
    txHash,
    logIdx,
    account,
  )

  if (ethAmount) {
    handleTokenWithdrawal(
      splitMain.id,
      account,
      ZERO_ADDRESS,
      ethAmount,
      blockNumber,
      timestamp,
    )
    handleTokenWithdrawalEvent(
      withdrawalEventId,
      ZERO_ADDRESS,
      ethAmount,
      timestamp,
      txHash,
      logIdx,
      account,
    )
  }

  for (let i: i32 = 0; i < tokens.length; i++) {
    handleTokenWithdrawal(
      splitMain.id,
      account,
      tokens[i].toHexString(),
      tokenAmounts[i],
      blockNumber,
      timestamp,
    )
    handleTokenWithdrawalEvent(
      withdrawalEventId,
      tokens[i].toHexString(),
      tokenAmounts[i],
      timestamp,
      txHash,
      logIdx,
      account,
    )
  }
}
