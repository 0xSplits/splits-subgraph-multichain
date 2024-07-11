import { store, BigInt, Address } from '@graphprotocol/graph-ts'
import {
  CancelControlTransfer,
  ControlTransfer,
  CreateSplit,
  CreateSplitCall,
  DistributeERC20,
  DistributeERC20Call,
  DistributeETH,
  DistributeETHCall,
  InitiateControlTransfer,
  UpdateSplit,
  UpdateSplitCall,
  UpdateAndDistributeETHCall,
  UpdateAndDistributeERC20Call,
  Withdrawal,
  WithdrawCall,
} from '../generated/SplitMain/SplitMain'
import {
  Split,
  LiquidSplit,
  SplitRecipient,
  Transaction,
  SetSplitEvent,
  AccountEventActualType,
} from '../generated/schema'
import {
  createJointId,
  saveDistributeEvent,
  distributeSplit,
  handleTokenWithdrawal,
  saveSetSplitEvent,
  saveSplitRecipientAddedEvent,
  saveSplitRecipientRemovedEvent,
  saveControlTransferEvents,
  saveWithdrawalEvent,
  getSplit,
  getAccountIdForSplitEvents,
  handleTokenWithdrawalEvent,
  TOKEN_PREFIX,
  ZERO_ADDRESS,
  ZERO,
  createAccount,
  updateAccount,
  AccountType,
  getBasicContract,
  parseDataJSON,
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

  saveSetSplitEvent(timestamp, txHash, logIdx, splitId, 'create')
}

export function handleCreateSplitCall(call: CreateSplitCall): void {
  let splitId = call.outputs.split.toHexString()
  let blockNumber = call.block.number.toI32()
  let timestamp = call.block.timestamp

  let controllerId = call.inputs.controller.toHexString()
  createAccount(controllerId, AccountType.user, blockNumber, timestamp)

  createAccount(splitId, AccountType.split, blockNumber, timestamp)
  let split = new Split(splitId)
  split.account = splitId
  split.controller = controllerId
  split.newPotentialController = Address.zero().toHexString()
  split.distributorFee = call.inputs.distributorFee
  split.distributeDirection = 'pull'
  split.distributionsPaused = false
  split.creator = ZERO_ADDRESS

  let accounts = call.inputs.accounts
  let percentAllocations = call.inputs.percentAllocations

  let txHash = call.transaction.hash.toHexString()

  let setSplitEvent = _getSetSplitEvent(txHash, splitId) as SetSplitEvent
  let logIdx = setSplitEvent.logIndex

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
  let txHash = event.transaction.hash.toHexString()
  let logIdx = event.logIndex
  let splitId = event.params.split.toHexString()
  let tokenId = event.params.token.toHexString()
  let amount = event.params.amount
  saveDistributeEvent(
    timestamp,
    txHash,
    logIdx,
    splitId,
    tokenId,
    amount,
    event.transaction.from.toHexString(),
  )
}

export function handleDistributeETH(event: DistributeETH): void {
  // TODO: explore cleaning this up w union type
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  let logIdx = event.logIndex
  let splitId = event.params.split.toHexString()
  let tokenId = Address.zero().toHexString()
  let amount = event.params.amount
  saveDistributeEvent(
    timestamp,
    txHash,
    logIdx,
    splitId,
    tokenId,
    amount,
    event.transaction.from.toHexString(),
  )
}

export function handleDistributeERC20Call(call: DistributeERC20Call): void {
  let timestamp = call.block.timestamp
  let blockNumber = call.block.number.toI32()
  let txHash = call.transaction.hash.toHexString()
  let splitId = call.inputs.split.toHexString()
  let tokenId = call.inputs.token.toHexString()
  let distributorAddress =
    call.inputs.distributorAddress != Address.zero()
      ? call.inputs.distributorAddress
      : call.from

  let splitMain = getBasicContract(
    call.to.toHexString(),
    blockNumber,
    timestamp,
  )

  let distributionEvent = _getDistributionEvent(
    txHash,
    splitId,
    tokenId,
  ) as AccountEventActualType
  let data = parseDataJSON(distributionEvent.data)
  if (data == null) {
    throw new Error('data is null for distribution event')
  }
  let amount = data.getInteger('amount')
  if (amount == null) {
    throw new Error('amount is null')
  }
  let amountBigInt = BigInt.fromI64(amount._num)
  let logIdx = distributionEvent.logIndex
  distributeSplit(
    splitMain.id,
    timestamp,
    txHash,
    logIdx,
    splitId,
    tokenId,
    amountBigInt,
    distributorAddress,
    blockNumber,
  )
}

export function handleDistributeETHCall(call: DistributeETHCall): void {
  // TODO: explore cleaning this up w union type
  let timestamp = call.block.timestamp
  let blockNumber = call.block.number.toI32()
  let txHash = call.transaction.hash.toHexString()
  let splitId = call.inputs.split.toHexString()
  let tokenId = Address.zero().toHexString()
  let distributorAddress =
    call.inputs.distributorAddress != Address.zero()
      ? call.inputs.distributorAddress
      : call.from

  let splitMain = getBasicContract(
    call.to.toHexString(),
    blockNumber,
    timestamp,
  )

  let distributionEvent = _getDistributionEvent(
    txHash,
    splitId,
    tokenId,
  ) as AccountEventActualType
  let data = parseDataJSON(distributionEvent.data)
  if (data == null) {
    throw new Error('data is null for distribution event')
  }
  let amount = data.getInteger('amount')
  if (amount == null) {
    throw new Error('amount is null')
  }
  let amountBigInt = BigInt.fromI64(amount._num)
  let logIdx = distributionEvent.logIndex
  distributeSplit(
    splitMain.id,
    timestamp,
    txHash,
    logIdx,
    splitId,
    tokenId,
    amountBigInt,
    distributorAddress,
    blockNumber,
  )
}

function _getDistributionEvent(
  txHash: string,
  splitId: string,
  tokenId: string,
): AccountEventActualType | null {
  let accountId = getAccountIdForSplitEvents(splitId)
  // must exist (event handlers fire before call handlers)
  let tx = Transaction.load(txHash) as Transaction
  // must exist (event handlers fire before call handlers)
  let distEvents = tx.distributionEvents as Array<string>
  for (let i = 0; i < distEvents.length; i++) {
    let distEvent = AccountEventActualType.load(
      distEvents[i],
    ) as AccountEventActualType
    // take the earliest event that exists matching the split & token
    // note: if we want to support txns that distribute the same token for the
    // same split twice, will need to add some kind of 'processed' boolean to
    // event
    let data = parseDataJSON(distEvent.data)
    if (data == null) {
      throw new Error('data is null for distribution event')
    }
    let token = data.getString('token')

    if (
      distEvent.account == accountId &&
      token &&
      token.toString() == tokenId
    ) {
      return distEvent
    }
  }
  return null
}

function _getSetSplitEvent(
  txHash: string,
  splitId: string,
): SetSplitEvent | null {
  // must exist (event handlers fire before call handlers)
  let tx = Transaction.load(txHash) as Transaction
  // must exist (event handlers fire before call handlers)
  let setSplitEvents = tx.setSplitEvents as Array<string>

  for (let i = 0; i < setSplitEvents.length; i++) {
    let setEvent = SetSplitEvent.load(setSplitEvents[i]) as SetSplitEvent
    // take the earliest event that exists matching the split
    // note: if we want to support txns that set the same split twice,
    // will need to add some kind of 'processed' boolean to
    // event
    if (setEvent.account == splitId) {
      return setEvent
    }
  }
  return null
}

function _getWithdrawEvent(
  txHash: string,
  accountId: string,
): AccountEventActualType | null {
  let tx = Transaction.load(txHash) as Transaction
  let withdrawEvents = tx.withdrawEvents as Array<string>

  for (let i = 0; i < withdrawEvents.length; i++) {
    let withdrawEvent = AccountEventActualType.load(
      withdrawEvents[i],
    ) as AccountEventActualType
    if (withdrawEvent.account == accountId) {
      return withdrawEvent
    }
  }

  return null
}

export function handleInitiateControlTransfer(
  event: InitiateControlTransfer,
): void {
  let splitId = event.params.split.toHexString()
  let split = getSplit(splitId)

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp
  createAccount(
    event.params.newPotentialController.toHexString(),
    AccountType.user,
    blockNumber,
    timestamp,
  )

  split.newPotentialController =
    event.params.newPotentialController.toHexString()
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
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  let logIdx = event.logIndex
  let splitId = event.params.split.toHexString()

  saveSetSplitEvent(timestamp, txHash, logIdx, splitId, 'update')
}

export function handleUpdateSplitCall(call: UpdateSplitCall): void {
  let txHash = call.transaction.hash.toHexString()
  let timestamp = call.block.timestamp
  let splitId = call.inputs.split.toHexString()
  let accounts = call.inputs.accounts.map<string>((acc) => acc.toHexString())
  let percentAllocations = call.inputs.percentAllocations
  let distributorFee = call.inputs.distributorFee
  _updateSplit(
    txHash,
    timestamp,
    splitId,
    call.block.number.toI32(),
    accounts,
    percentAllocations,
    distributorFee,
  )
}

export function handleUpdateAndDistributeETHCall(
  call: UpdateAndDistributeETHCall,
): void {
  let timestamp = call.block.timestamp
  let blockNumber = call.block.number.toI32()
  let txHash = call.transaction.hash.toHexString()
  let splitId = call.inputs.split.toHexString()
  let tokenId = Address.zero().toHexString()
  let accounts = call.inputs.accounts.map<string>((acc) => acc.toHexString())
  let percentAllocations = call.inputs.percentAllocations
  let distributorFee = call.inputs.distributorFee
  let distributorAddress =
    call.inputs.distributorAddress != Address.zero()
      ? call.inputs.distributorAddress
      : call.from

  let splitMain = getBasicContract(
    call.to.toHexString(),
    blockNumber,
    timestamp,
  )

  _updateSplit(
    txHash,
    timestamp,
    splitId,
    blockNumber,
    accounts,
    percentAllocations,
    distributorFee,
  )

  let distributionEvent = _getDistributionEvent(
    txHash,
    splitId,
    tokenId,
  ) as AccountEventActualType
  let data = parseDataJSON(distributionEvent.data)
  if (data == null) {
    throw new Error('data is null for distribution event')
  }
  let amount = data.getInteger('amount')
  if (amount == null) {
    throw new Error('amount is null')
  }
  let amountBigInt = BigInt.fromI64(amount._num)
  let logIdx = distributionEvent.logIndex
  distributeSplit(
    splitMain.id,
    timestamp,
    txHash,
    logIdx,
    splitId,
    tokenId,
    amountBigInt,
    distributorAddress,
    blockNumber,
  )
}

export function handleUpdateAndDistributeERC20Call(
  call: UpdateAndDistributeERC20Call,
): void {
  let timestamp = call.block.timestamp
  let blockNumber = call.block.number.toI32()
  let txHash = call.transaction.hash.toHexString()
  let splitId = call.inputs.split.toHexString()
  let tokenId = call.inputs.token.toHexString()
  let accounts = call.inputs.accounts.map<string>((acc) => acc.toHexString())
  let percentAllocations = call.inputs.percentAllocations
  let distributorFee = call.inputs.distributorFee
  let distributorAddress =
    call.inputs.distributorAddress != Address.zero()
      ? call.inputs.distributorAddress
      : call.from

  let splitMain = getBasicContract(
    call.to.toHexString(),
    blockNumber,
    timestamp,
  )

  _updateSplit(
    txHash,
    timestamp,
    splitId,
    blockNumber,
    accounts,
    percentAllocations,
    distributorFee,
  )

  let distributionEvent = _getDistributionEvent(
    txHash,
    splitId,
    tokenId,
  ) as AccountEventActualType
  let data = parseDataJSON(distributionEvent.data)
  if (data == null) {
    throw new Error('data is null for distribution event')
  }
  let amount = data.getInteger('amount')
  if (amount == null) {
    throw new Error('amount is null')
  }
  let amountBigInt = BigInt.fromI64(amount._num)
  let logIdx = distributionEvent.logIndex
  distributeSplit(
    splitMain.id,
    timestamp,
    txHash,
    logIdx,
    splitId,
    tokenId,
    amountBigInt,
    distributorAddress,
    blockNumber,
  )
}

export function handleWithdrawal(event: Withdrawal): void {
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  let logIdx = event.logIndex
  let accountId = event.params.account.toHexString()
  let ethAmount = event.params.ethAmount
  let tokens = event.params.tokens
  let tokenAmounts = event.params.tokenAmounts

  let withdrawalEventId = saveWithdrawalEvent(
    timestamp,
    txHash,
    logIdx,
    accountId,
  )

  if (ethAmount) {
    handleTokenWithdrawalEvent(
      withdrawalEventId,
      ZERO_ADDRESS,
      ethAmount,
      timestamp,
      txHash,
      logIdx,
      accountId,
    )
  }

  for (let i: i32 = 0; i < tokens.length; i++) {
    handleTokenWithdrawalEvent(
      withdrawalEventId,
      tokens[i].toHexString(),
      tokenAmounts[i],
      timestamp,
      txHash,
      logIdx,
      accountId,
    )
  }
}

export function handleWithdrawCall(call: WithdrawCall): void {
  let blockNumber = call.block.number.toI32()
  let timestamp = call.block.timestamp
  let txHash = call.transaction.hash.toHexString()
  let accountId = call.inputs.account.toHexString()
  let withdrawEth = call.inputs.withdrawETH
  let tokens = call.inputs.tokens

  let splitMain = getBasicContract(
    call.to.toHexString(),
    blockNumber,
    timestamp,
  )

  let withdrawEvent = _getWithdrawEvent(
    txHash,
    accountId,
  ) as AccountEventActualType

  if (withdrawEth != ZERO) {
    let tokenWithdrawalEventId = createJointId([
      TOKEN_PREFIX,
      withdrawEvent.id,
      ZERO_ADDRESS,
    ])
    let tokenWithdrawalEvent = AccountEventActualType.load(
      tokenWithdrawalEventId,
    ) as AccountEventActualType

    let data = parseDataJSON(tokenWithdrawalEvent.data)
    if (data == null) {
      throw new Error('data is null for tokenWithdrawalEvent')
    }
    let amount = data.getInteger('amount')
    if (amount == null) {
      throw new Error('amount is null')
    }

    handleTokenWithdrawal(
      splitMain.id,
      accountId,
      ZERO_ADDRESS,
      BigInt.fromI64(amount._num),
      blockNumber,
      timestamp,
    )
  }

  for (let i = 0; i < tokens.length; i++) {
    let tokenId = tokens[i].toHexString()
    let tokenWithdrawalEventId = createJointId([
      TOKEN_PREFIX,
      withdrawEvent.id,
      tokenId,
    ])
    let tokenWithdrawalEvent = AccountEventActualType.load(
      tokenWithdrawalEventId,
    ) as AccountEventActualType

    let data = parseDataJSON(tokenWithdrawalEvent.data)
    if (data == null) {
      throw new Error('data is null for tokenWithdrawalEvent')
    }
    let amount = data.getInteger('amount')
    if (amount == null) {
      throw new Error('amount is null')
    }

    handleTokenWithdrawal(
      splitMain.id,
      accountId,
      tokenId,
      BigInt.fromI64(amount._num),
      blockNumber,
      timestamp,
    )
  }
}

function _updateSplit(
  txHash: string,
  timestamp: BigInt,
  splitId: string,
  blockNumber: i32,
  accounts: string[],
  percentAllocations: BigInt[],
  distributorFee: BigInt,
): void {
  updateAccount(splitId, blockNumber, timestamp)

  let split = getSplit(splitId)
  split.distributorFee = distributorFee
  split.save()

  let oldRecipients = split.recipients.load()
  let oldRecipientIds = oldRecipients.map<string>((recipient) => recipient.id)

  let setSplitEvent = _getSetSplitEvent(txHash, splitId) as SetSplitEvent
  let logIdx = setSplitEvent.logIndex

  let eventsAccountId = getAccountIdForSplitEvents(splitId)
  let shouldSaveRecipientEvents = eventsAccountId == splitId

  let newRecipientIdSet = new Set<string>()
  for (let i: i32 = 0; i < accounts.length; i++) {
    let accountId = accounts[i]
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
      )
    }
  }

  // delete existing recipients not in updated split
  for (let i: i32 = 0; i < oldRecipients.length; i++) {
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
}
