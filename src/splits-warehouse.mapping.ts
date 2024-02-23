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
  WarehouseTokenBalance,
  WarehouseDeposit,
  WarehouseWithdraw,
  WarehouseReward,
  WarehouseWithdrawEvent,
} from '../generated/schema'
import {
  ZERO_ADDRESS,
  addContractEarnings,
  createAccount,
  createAndUpdateAccount,
  createJointId,
  saveToken,
  updateWithdrawalAmount,
} from './helpers'

const WITHDRAW_CONFIG_UPDATE_EVENT_PREFIX = 'wwce'
const NONCE_INVALIDATION_EVENT_PREFIX = 'wne'
const WAREHOUSE_OPERATOR_SET_EVENT_PREFIX = 'woe'
const WAREHOUSE_APPROVAL_SET_EVENT_PREFIX = 'wae'
const WAREHOUSE_TRANSFER_EVENT_PREFIX = 'wte'
const WAREHOUSE_WITHDRAW_EVENT_PREFIX = 'wwe'
const WAREHOUSE_DEPOSIT_PREFIX = 'wd'
const WAREHOUSE_WITHDRAW_PREFIX = 'ww'
const WAREHOUSE_REWARD_PREFIX = 'wr'
const WAREHOUSE_TOKEN_BALANCE_PREFIX = 'wtb'

export function handleWithdrawConfigUpdated(
  event: WithdrawConfigUpdated,
): void {
  let owner = event.params.owner.toHexString()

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

  withdrawConfigUpdateEvent.save()
}

export function handleNonceInvalidation(event: NonceInvalidation): void {
  let owner = event.params.owner.toHexString()
  let nonce = event.params.nonce

  let txHash = event.transaction.hash.toHexString()
  let logIdx = event.logIndex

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

  nonceInvalidationEvent.save()
}

export function handleOperatorSet(event: OperatorSet): void {
  let owner = event.params.owner.toHexString()
  let operator = event.params.spender.toHexString()
  let approved = event.params.approved

  let ownerAccount = createAndUpdateAccount(
    owner,
    event.block.number.toI32(),
    event.block.timestamp,
  )

  let operatorAccount = createAndUpdateAccount(
    operator,
    event.block.number.toI32(),
    event.block.timestamp,
  )

  let eventId = createJointId([
    WAREHOUSE_OPERATOR_SET_EVENT_PREFIX,
    event.transaction.hash.toHexString(),
    event.logIndex.toString(),
  ])

  let operatorSetEvent = new WarehouseOperatorSetEvent(eventId)

  operatorSetEvent.owner = ownerAccount.id
  operatorSetEvent.operator = operatorAccount.id
  operatorSetEvent.approved = approved

  operatorSetEvent.save()
}

export function handleApproval(event: Approval): void {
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

  approvalSetEvent.owner = ownerAccount.id
  approvalSetEvent.spender = spenderAccount.id
  approvalSetEvent.amount = amount

  approvalSetEvent.save()
}

export function handleTransfer(event: Transfer): void {
  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp

  let caller = event.params.caller.toHexString()
  let callerAccount = createAndUpdateAccount(caller, blockNumber, timestamp)

  let sender = event.params.sender.toHexString()
  let senderAccount = createAndUpdateAccount(sender, blockNumber, timestamp)

  let receiver = event.params.receiver.toHexString()
  let receiverAccount = createAndUpdateAccount(receiver, blockNumber, timestamp)

  let transferEventId = createJointId([
    WAREHOUSE_TRANSFER_EVENT_PREFIX,
    event.transaction.hash.toHexString(),
    event.logIndex.toString(),
  ])

  let token = convertIdToToken(event.params.id)

  saveToken(token.toHexString())

  let transferEvent = new WarehouseTransferEvent(transferEventId)

  transferEvent.timestamp = timestamp
  transferEvent.logIndex = event.logIndex
  transferEvent.caller = callerAccount.id
  transferEvent.sender = senderAccount.id
  transferEvent.receiver = receiverAccount.id
  transferEvent.token = token.toHexString()
  transferEvent.amount = event.params.amount

  transferEvent.save()

  updateWarehouseTokenBalance(
    sender,
    token.toHexString(),
    event.params.amount.times(BigInt.fromI32(-1)),
    event.params.id,
  )

  updateWarehouseTokenBalance(
    receiver,
    token.toHexString(),
    event.params.amount,
    event.params.id,
  )

  updateWarehouseDeposit(
    caller,
    sender,
    receiver,
    token.toHexString(),
    event.params.amount,
    event.params.id,
  )

  updateWarehouseWithdraw(
    sender,
    token.toHexString(),
    event.params.amount,
    event.params.id,
  )
}

export function handleWithdraw(event: Withdraw): void {
  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp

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

  withdrawalEvent.withdrawer = withdrawerAccount.id
  withdrawalEvent.owner = ownerAccount.id
  withdrawalEvent.token = event.params.token.toHexString()
  withdrawalEvent.amount = event.params.amount
  withdrawalEvent.reward = event.params.reward

  updateWarehouseReward(
    withdrawer,
    event.params.token.toHexString(),
    event.params.reward,
    covertTokenToId(event.params.token.toHexString()),
  )

  withdrawalEvent.save()
}

function updateWarehouseTokenBalance(
  user: string,
  token: string,
  amount: BigInt,
  tokenId: BigInt,
): void {
  let userBalanceID = createJointId([
    WAREHOUSE_TOKEN_BALANCE_PREFIX,
    user,
    token,
  ])

  let userBalance = WarehouseTokenBalance.load(userBalanceID)

  if (!userBalance) {
    userBalance = new WarehouseTokenBalance(userBalanceID)
    userBalance.tokenId = tokenId
    userBalance.token = token
    userBalance.amount = BigInt.fromI32(0)
  }

  userBalance.amount.plus(amount)

  userBalance.save()
}

function updateWarehouseDeposit(
  caller: string,
  sender: string,
  receiver: string,
  token: string,
  amount: BigInt,
  tokenId: BigInt,
): void {
  let receiverDepositID = createJointId([
    WAREHOUSE_DEPOSIT_PREFIX,
    receiver,
    token,
  ])

  let receiverDeposit = WarehouseDeposit.load(receiverDepositID)

  if (!receiverDeposit) {
    receiverDeposit = new WarehouseDeposit(receiverDepositID)
    receiverDeposit.tokenId = tokenId
    receiverDeposit.token = token
    receiverDeposit.amount = BigInt.fromI32(0)
  }

  receiverDeposit.amount.plus(amount)

  receiverDeposit.save()

  if (sender != ZERO_ADDRESS) {
    // transfer flow
    addContractEarnings(sender, receiver, token, amount)
  } else if (caller != receiver) {
    // batch deposit and deposit flow
    addContractEarnings(caller, receiver, token, amount)
  }
}

function updateWarehouseWithdraw(
  user: string,
  token: string,
  amount: BigInt,
  tokenId: BigInt,
): void {
  let userWithdrawID = createJointId([WAREHOUSE_WITHDRAW_PREFIX, user, token])

  let userWithdraw = WarehouseWithdraw.load(userWithdrawID)

  if (!userWithdraw) {
    userWithdraw = new WarehouseWithdraw(userWithdrawID)
    userWithdraw.tokenId = tokenId
    userWithdraw.token = token
    userWithdraw.amount = BigInt.fromI32(0)
  }

  userWithdraw.amount.plus(amount)

  userWithdraw.save()

  updateWithdrawalAmount(null, user, token, amount)
}

function updateWarehouseReward(
  user: string,
  token: string,
  amount: BigInt,
  tokenId: BigInt,
): void {
  let userRewardID = createJointId([WAREHOUSE_REWARD_PREFIX, user, token])

  let userReward = WarehouseReward.load(userRewardID)

  if (!userReward) {
    userReward = new WarehouseReward(userRewardID)
    userReward.tokenId = tokenId
    userReward.token = token
    userReward.amount = BigInt.fromI32(0)
  }

  userReward.amount.plus(amount)

  userReward.save()
}

function convertIdToToken(id: BigInt): Address {
  return Address.fromString(id.toHexString())
}

function covertTokenToId(token: string): BigInt {
  return BigInt.fromByteArray(ByteArray.fromHexString(token))
}
