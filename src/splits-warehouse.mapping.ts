import { Address, BigInt, ByteArray } from '@graphprotocol/graph-ts'
import {
  WithdrawConfigUpdated,
  NonceInvalidation,
  OperatorSet,
  Approval,
  Transfer,
  Withdraw,
} from '../generated/SplitsWarehouse/SplitsWarehouse'
import {
  WarehouseWithdrawConfig,
  WarehouseWithdrawConfigUpdatedEvent,
  WarehouseNonceInvalidationEvent,
  WarehouseOperatorSetEvent,
  WarehouseApprovalEvent,
  WarehouseTransferEvent,
  WarehouseWithdrawEvent,
  WarehouseSentTransferEvent,
  WarehouseReceivedTransferEvent,
} from '../generated/schema'
import {
  MathOP,
  ZERO_ADDRESS,
  addContractDeposits,
  addContractEarnings,
  addContractWithdrawals,
  createAndUpdateAccount,
  createJointId,
  createTransactionIfMissing,
  getBasicContract,
  saveToken,
  updateContractTokenBalance,
} from './helpers'

const WITHDRAW_CONFIG_UPDATE_EVENT_PREFIX = 'wwce'
const NONCE_INVALIDATION_EVENT_PREFIX = 'wnie'
const WAREHOUSE_OPERATOR_SET_EVENT_PREFIX = 'wose'
const WAREHOUSE_APPROVAL_SET_EVENT_PREFIX = 'wae'
const WAREHOUSE_TRANSFER_EVENT_PREFIX = 'wte'
const WAREHOUSE_WITHDRAW_EVENT_PREFIX = 'wwe'
const WAREHOUSE_RECEIVED_TRANSFER_EVENT_PREFIX = 'wrte'
const WAREHOUSE_SENT_TRANSFER_EVENT_PREFIX = 'wste'

export function handleWithdrawConfigUpdated(
  event: WithdrawConfigUpdated,
): void {
  let owner = event.params.owner.toHexString()
  let txHash = event.transaction.hash.toHexString()

  let transaction = createTransactionIfMissing(txHash)

  // create account if it doesn't exist
  let account = createAndUpdateAccount(
    owner,
    event.block.number.toI32(),
    event.block.timestamp,
  )

  // create or update withdraw config
  let config = WarehouseWithdrawConfig.load(owner)

  if (!config) {
    config = new WarehouseWithdrawConfig(owner)
    config.account = account.id
    config.incentive = BigInt.fromI32(event.params.config.incentive)
    config.paused = event.params.config.paused
  } else {
    config.incentive = BigInt.fromI32(event.params.config.incentive)
    config.paused = event.params.config.paused
  }

  config.save()

  // create withdraw config update event
  let eventID = createJointId([
    WITHDRAW_CONFIG_UPDATE_EVENT_PREFIX,
    event.transaction.hash.toHexString(),
    event.logIndex.toString(),
  ])

  let withdrawConfigUpdateEvent = new WarehouseWithdrawConfigUpdatedEvent(
    eventID,
  )

  withdrawConfigUpdateEvent.timestamp = event.block.timestamp
  withdrawConfigUpdateEvent.account = account.id
  withdrawConfigUpdateEvent.logIndex = event.logIndex
  withdrawConfigUpdateEvent.incentive = config.incentive
  withdrawConfigUpdateEvent.paused = config.paused
  withdrawConfigUpdateEvent.transaction = transaction.id

  withdrawConfigUpdateEvent.save()
}

export function handleNonceInvalidation(event: NonceInvalidation): void {
  let owner = event.params.owner.toHexString()
  let nonce = event.params.nonce
  let txHash = event.transaction.hash.toHexString()
  let logIdx = event.logIndex

  let transaction = createTransactionIfMissing(txHash)

  let account = createAndUpdateAccount(
    owner,
    event.block.number.toI32(),
    event.block.timestamp,
  )

  let eventID = createJointId([
    NONCE_INVALIDATION_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])

  let nonceInvalidationEvent = new WarehouseNonceInvalidationEvent(eventID)
  nonceInvalidationEvent.timestamp = event.block.timestamp
  nonceInvalidationEvent.account = account.id
  nonceInvalidationEvent.logIndex = logIdx
  nonceInvalidationEvent.nonce = nonce
  nonceInvalidationEvent.transaction = transaction.id

  nonceInvalidationEvent.save()
}

export function handleOperatorSet(event: OperatorSet): void {
  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  let logIdx = event.logIndex

  let transaction = createTransactionIfMissing(txHash)

  let owner = event.params.owner.toHexString()
  let operator = event.params.spender.toHexString()
  let approved = event.params.approved

  let ownerAccount = createAndUpdateAccount(
    owner,
    blockNumber,
    event.block.timestamp,
  )

  let operatorAccount = createAndUpdateAccount(
    operator,
    blockNumber,
    event.block.timestamp,
  )

  let eventId = createJointId([
    WAREHOUSE_OPERATOR_SET_EVENT_PREFIX,
    txHash,
    event.logIndex.toString(),
  ])

  let operatorSetEvent = new WarehouseOperatorSetEvent(eventId)

  operatorSetEvent.timestamp = timestamp
  operatorSetEvent.logIndex = logIdx
  operatorSetEvent.account = ownerAccount.id

  operatorSetEvent.owner = ownerAccount.id
  operatorSetEvent.operator = operatorAccount.id
  operatorSetEvent.approved = approved
  operatorSetEvent.transaction = transaction.id

  operatorSetEvent.save()
}

export function handleApproval(event: Approval): void {
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  let logIdx = event.logIndex

  let transaction = createTransactionIfMissing(txHash)

  let owner = event.params.owner.toHexString()
  let spender = event.params.spender.toHexString()
  let amount = event.params.amount

  let ownerAccount = createAndUpdateAccount(
    owner,
    event.block.number.toI32(),
    event.block.timestamp,
  )

  let spenderAccount = createAndUpdateAccount(
    spender,
    event.block.number.toI32(),
    event.block.timestamp,
  )

  let eventId = createJointId([
    WAREHOUSE_APPROVAL_SET_EVENT_PREFIX,
    event.transaction.hash.toHexString(),
    event.logIndex.toString(),
  ])

  let approvalSetEvent = new WarehouseApprovalEvent(eventId)

  approvalSetEvent.timestamp = timestamp
  approvalSetEvent.logIndex = logIdx
  approvalSetEvent.account = ownerAccount.id

  approvalSetEvent.owner = ownerAccount.id
  approvalSetEvent.spender = spenderAccount.id
  approvalSetEvent.amount = amount
  approvalSetEvent.transaction = transaction.id

  approvalSetEvent.save()
}

export function handleTransfer(event: Transfer): void {
  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  let logIdx = event.logIndex

  let transaction = createTransactionIfMissing(txHash)

  let warehouse = getBasicContract(
    event.address.toHexString(),
    blockNumber,
    timestamp,
  )

  let caller = event.params.caller.toHexString()
  let callerAccount = createAndUpdateAccount(caller, blockNumber, timestamp)

  let sender = event.params.sender.toHexString()
  let senderAccount = createAndUpdateAccount(sender, blockNumber, timestamp)

  let receiver = event.params.receiver.toHexString()
  let receiverAccount = createAndUpdateAccount(receiver, blockNumber, timestamp)

  let transferEventId = createJointId([
    WAREHOUSE_TRANSFER_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])

  let token = convertIdToToken(event.params.id).toHexString()

  saveToken(token)

  let transferEvent = new WarehouseTransferEvent(transferEventId)

  transferEvent.timestamp = timestamp
  transferEvent.logIndex = event.logIndex
  transferEvent.caller = callerAccount.id
  transferEvent.sender = senderAccount.id
  transferEvent.receiver = receiverAccount.id
  transferEvent.token = token
  transferEvent.amount = event.params.amount
  transferEvent.transaction = transaction.id

  transferEvent.save()

  // save transfer event for sender
  let sentTransferEventId = createJointId([
    WAREHOUSE_SENT_TRANSFER_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])

  let sentTransferEvent = new WarehouseSentTransferEvent(sentTransferEventId)
  sentTransferEvent.timestamp = timestamp
  sentTransferEvent.logIndex = logIdx
  sentTransferEvent.account = senderAccount.id
  sentTransferEvent.warehouseTransferEvent = transferEventId
  sentTransferEvent.save()

  // save transfer event for receiver
  let receivedTransferEventId = createJointId([
    WAREHOUSE_RECEIVED_TRANSFER_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])

  let receivedTransferEvent = new WarehouseReceivedTransferEvent(
    receivedTransferEventId,
  )
  receivedTransferEvent.timestamp = timestamp
  receivedTransferEvent.logIndex = logIdx
  receivedTransferEvent.account = receiverAccount.id
  receivedTransferEvent.warehouseTransferEvent = transferEventId
  receivedTransferEvent.save()

  // update contract balances
  updateContractTokenBalance(
    warehouse.id,
    sender,
    token,
    event.params.amount,
    MathOP.SUB,
  )

  updateContractTokenBalance(
    warehouse.id,
    receiver,
    token,
    event.params.amount,
    MathOP.ADD,
  )

  if (sender != ZERO_ADDRESS) {
    // transfer flow
    addContractEarnings(sender, receiver, token, transferEvent.amount)
  } else if (caller != receiver) {
    // batch deposit and deposit flow
    addContractEarnings(caller, receiver, token, transferEvent.amount)
    addContractDeposits(warehouse.id, receiver, token, transferEvent.amount)
  }
}

export function handleWithdraw(event: Withdraw): void {
  let txHash = event.transaction.hash.toHexString()
  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp

  let transaction = createTransactionIfMissing(txHash)

  let warehouse = getBasicContract(
    event.address.toHexString(),
    blockNumber,
    timestamp,
  )

  let owner = event.params.owner.toHexString()
  let ownerAccount = createAndUpdateAccount(owner, blockNumber, timestamp)

  let withdrawer = event.params.withdrawer.toHexString()
  let withdrawerAccount = createAndUpdateAccount(
    withdrawer,
    blockNumber,
    timestamp,
  )

  let withdrawEventId = createJointId([
    WAREHOUSE_WITHDRAW_EVENT_PREFIX,
    event.transaction.hash.toHexString(),
    event.logIndex.toString(),
  ])

  saveToken(event.params.token.toHexString())

  let withdrawalEvent = new WarehouseWithdrawEvent(withdrawEventId)

  withdrawalEvent.timestamp = timestamp
  withdrawalEvent.logIndex = event.logIndex
  withdrawalEvent.account = ownerAccount.id

  withdrawalEvent.withdrawer = withdrawerAccount.id
  withdrawalEvent.owner = ownerAccount.id
  withdrawalEvent.token = event.params.token.toHexString()
  withdrawalEvent.amount = event.params.amount
  withdrawalEvent.reward = event.params.reward
  withdrawalEvent.transaction = transaction.id

  withdrawalEvent.save()

  addContractWithdrawals(
    warehouse.id,
    owner,
    withdrawalEvent.token,
    withdrawalEvent.amount,
  )
}

function convertIdToToken(id: BigInt): Address {
  // Convert the BigInt to a hex string and remove the '0x' prefix
  let hexString = id.toHexString().slice(2)

  // Pad the hex string with leading zeroes to ensure it's 40 characters long
  hexString = hexString.padStart(40, '0')

  // Convert the padded hex string back to an Address object
  return Address.fromString('0x' + hexString)
}

function covertTokenToId(token: string): BigInt {
  return BigInt.fromByteArray(ByteArray.fromHexString(token))
}
