import { Address, BigInt, Bytes } from '@graphprotocol/graph-ts'
import { SplitCreated } from '../generated/PullSplitFactory/SplitFactoryV2'
import { Split, SplitRecipient } from '../generated/schema'
import {
  AccountType,
  ZERO_ADDRESS,
  createAccount,
  createAndUpdateAccount,
  createJointId,
  saveSetSplitEvent,
  saveSplitRecipientAddedEvent,
} from './helpers'
import { SplitWalletV2 } from '../generated/templates'

export function handlePullSplitCreated(
  // event: SplitCreated | SplitCreatedV2o1,
  event: SplitCreated,
): void {
  handleSplitCreated(event, false)
}

export function handlePushSplitCreated(event: SplitCreated): void {
  handleSplitCreated(event, true)
}

function handleSplitCreated(
  event: SplitCreated,
  distributeByPush: boolean,
): void {
  let splitAddress = event.params.split
  let splitOwner = event.params.owner
  let splitCreator = event.params.owner
  let timestamp = event.block.timestamp
  let blockNumber = event.block.number.toI32()
  let splitParams = event.params.splitParams

  _handleSplitCreated({
    splitAddress,
    splitOwner,
    splitCreator,
    timestamp,
    hash: event.transaction.hash,
    logIndex: event.logIndex,
    blockNumber,
    splitParams: {
      distributionIncentive: splitParams.distributionIncentive,
      allocations: splitParams.allocations,
      recipients: splitParams.recipients,
      totalAllocation: splitParams.totalAllocation,
    },
    splitType: AccountType.splitV2,
    distributeByPush,
    salt: null,
  })
}

class SplitCreatedParams {
  timestamp: BigInt
  splitOwner: Address
  splitCreator: Address
  splitAddress: Address
  distributeByPush: boolean
  hash: Bytes
  logIndex: BigInt
  blockNumber: i32
  splitParams: SplitParams
  splitType: AccountType
  salt: string | null
}

class SplitParams {
  distributionIncentive: i32
  recipients: Address[]
  allocations: BigInt[]
  totalAllocation: BigInt
}

export function _handleSplitCreated(params: SplitCreatedParams): void {
  let splitAddress = params.splitAddress.toHexString()
  let splitOwner = params.splitOwner.toHexString()
  let splitCreator = params.splitCreator.toHexString()
  let txHash = params.hash.toHexString()
  let logIdx = params.logIndex

  createAccount(
    splitAddress,
    params.splitType,
    params.blockNumber,
    params.timestamp,
  )

  let split = new Split(splitAddress)

  split.account = splitAddress
  split.controller = splitOwner
  split.distributorFee = BigInt.fromI32(
    params.splitParams.distributionIncentive,
  )
  split.distributionsPaused = false
  split.newPotentialController = ZERO_ADDRESS
  split.salt = params.salt

  split.distributeDirection = params.distributeByPush ? 'push' : 'pull'

  split.creator = splitCreator

  createAndUpdateAccount(split.controller, params.blockNumber, params.timestamp)
  createAndUpdateAccount(split.creator, params.blockNumber, params.timestamp)

  saveSetSplitEvent(params.timestamp, txHash, logIdx, splitAddress, 'create')

  for (let i = 0; i < params.splitParams.recipients.length; i++) {
    let userId = params.splitParams.recipients[i].toHexString()
    createAndUpdateAccount(userId, params.blockNumber, params.timestamp)

    let recipientId = createJointId([splitAddress, userId, i.toString()])
    let recipient = new SplitRecipient(recipientId)
    recipient.split = splitAddress
    recipient.account = userId
    recipient.idx = BigInt.fromI32(i)
    recipient.ownership = params.splitParams.allocations[i]
    recipient.save()

    saveSplitRecipientAddedEvent(
      params.timestamp,
      txHash,
      logIdx,
      split.id,
      recipient.account,
      recipient.idx,
      recipient.ownership,
      params.splitParams.totalAllocation,
    )
  }

  SplitWalletV2.create(params.splitAddress)
  split.save()
}
