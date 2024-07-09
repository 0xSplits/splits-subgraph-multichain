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
  AccountEventActualType,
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
  encodeDataJSON,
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

  let withdrawConfigUpdateEvent = new AccountEventActualType(eventID)
  withdrawConfigUpdateEvent.eventType = 'warehouseWithdrawConfigUpdateEvent'
  withdrawConfigUpdateEvent.accountType = 'user'
  withdrawConfigUpdateEvent.timestamp = event.block.timestamp
  withdrawConfigUpdateEvent.transaction = transaction.id
  withdrawConfigUpdateEvent.account = account.id
  withdrawConfigUpdateEvent.logIndex = event.logIndex

  let data = new Map<string, string>()
  data.set('incentive', config.incentive.toString())
  data.set('paused', config.paused.toString())
  withdrawConfigUpdateEvent.data = encodeDataJSON(data)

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

  let nonceInvalidationEvent = new AccountEventActualType(eventID)
  nonceInvalidationEvent.eventType = 'warehouseNonceInvalidationEvent'
  nonceInvalidationEvent.accountType = 'user'
  nonceInvalidationEvent.timestamp = event.block.timestamp
  nonceInvalidationEvent.transaction = transaction.id
  nonceInvalidationEvent.account = account.id
  nonceInvalidationEvent.logIndex = logIdx

  let data = new Map<string, string>()
  data.set('nonce', nonce.toString())
  nonceInvalidationEvent.data = encodeDataJSON(data)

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

  let operatorSetEvent = new AccountEventActualType(eventId)
  operatorSetEvent.eventType = 'warehouseOperatorSetEvent'
  operatorSetEvent.accountType = 'user'
  operatorSetEvent.timestamp = timestamp
  operatorSetEvent.transaction = transaction.id
  operatorSetEvent.logIndex = logIdx
  operatorSetEvent.account = ownerAccount.id

  let data = new Map<string, string>()
  data.set('owner', ownerAccount.id)
  data.set('operator', operatorAccount.id)
  data.set('approved', approved.toString())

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

  let approvalSetEvent = new AccountEventActualType(eventId)
  approvalSetEvent.eventType = 'warehouseApprovalEvent'
  approvalSetEvent.accountType = 'user'
  approvalSetEvent.timestamp = timestamp
  approvalSetEvent.transaction = transaction.id
  approvalSetEvent.logIndex = logIdx
  approvalSetEvent.account = ownerAccount.id

  let data = new Map<string, string>()
  data.set('owner', ownerAccount.id)
  data.set('spender', spenderAccount.id)
  data.set('amount', amount.toString())
  approvalSetEvent.data = encodeDataJSON(data)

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

  let transferEvent = new AccountEventActualType(transferEventId)
  transferEvent.eventType = 'warehouseTransferEvent'
  transferEvent.accountType = 'user'
  transferEvent.timestamp = timestamp
  transferEvent.transaction = transaction.id
  transferEvent.logIndex = logIdx
  transferEvent.account = senderAccount.id

  let data = new Map<string, string>()
  data.set('caller', callerAccount.id)
  data.set('sender', senderAccount.id)
  data.set('receiver', receiverAccount.id)
  data.set('token', token)
  data.set('amount', event.params.amount.toString())
  transferEvent.data = encodeDataJSON(data)

  transferEvent.save()

  // save transfer event for sender
  let sentTransferEventId = createJointId([
    WAREHOUSE_SENT_TRANSFER_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])

  let sentTransferEvent = new AccountEventActualType(sentTransferEventId)
  sentTransferEvent.eventType = 'warehouseSentTransferEvent'
  sentTransferEvent.accountType = 'user'
  sentTransferEvent.timestamp = timestamp
  sentTransferEvent.logIndex = logIdx
  sentTransferEvent.account = senderAccount.id
  sentTransferEvent.upstreamEventId = transferEventId
  sentTransferEvent.data = ''

  // save transfer event for receiver
  let receivedTransferEventId = createJointId([
    WAREHOUSE_RECEIVED_TRANSFER_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])

  let receivedTransferEvent = new AccountEventActualType(
    receivedTransferEventId,
  )
  receivedTransferEvent.eventType = 'warehouseReceivedTransferEvent'
  receivedTransferEvent.accountType = 'user'
  receivedTransferEvent.timestamp = timestamp
  receivedTransferEvent.logIndex = logIdx
  receivedTransferEvent.account = receiverAccount.id
  receivedTransferEvent.upstreamEventId = transferEventId
  receivedTransferEvent.data = ''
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
    addContractEarnings(sender, receiver, token, event.params.amount)
  } else if (caller != receiver) {
    // batch deposit and deposit flow
    addContractEarnings(caller, receiver, token, event.params.amount)
    addContractDeposits(warehouse.id, receiver, token, event.params.amount)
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

  let withdrawalEvent = new AccountEventActualType(withdrawEventId)
  withdrawalEvent.eventType = 'warehouseWithdrawEvent'
  withdrawalEvent.accountType = 'user'
  withdrawalEvent.timestamp = timestamp
  withdrawalEvent.transaction = transaction.id
  withdrawalEvent.logIndex = event.logIndex
  withdrawalEvent.account = ownerAccount.id

  let data = new Map<string, string>()
  data.set('withdrawer', withdrawerAccount.id)
  data.set('owner', ownerAccount.id)
  data.set('token', event.params.token.toHexString())
  data.set('amount', event.params.amount.toString())
  data.set('reward', event.params.reward.toString())
  withdrawalEvent.data = encodeDataJSON(data)

  withdrawalEvent.save()

  addContractWithdrawals(
    warehouse.id,
    owner,
    event.params.token.toString(),
    event.params.amount,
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
