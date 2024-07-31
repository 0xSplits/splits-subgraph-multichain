import { BigInt } from '@graphprotocol/graph-ts'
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

export function handlePullSplitCreated(event: SplitCreated): void {
  handleSplitCreated(event, false)
}

export function handlePushSplitCreated(event: SplitCreated): void {
  handleSplitCreated(event, true)
}

function handleSplitCreated(event: SplitCreated, distributeByPush: bool): void {
  let splitAddress = event.params.split.toHexString()
  let splitOwner = event.params.owner.toHexString()
  let splitCreator = event.params.owner.toHexString()
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  let logIdx = event.logIndex
  let blockNumber = event.block.number.toI32()
  let splitParams = event.params.splitParams

  createAccount(splitAddress, AccountType.splitV2, blockNumber, timestamp)

  let split = new Split(splitAddress)

  split.account = splitAddress
  split.controller = splitOwner
  split.distributorFee = BigInt.fromI32(
    event.params.splitParams.distributionIncentive,
  )
  split.distributionsPaused = false
  split.newPotentialController = ZERO_ADDRESS

  split.distributeDirection = distributeByPush ? 'push' : 'pull'

  split.creator = splitCreator

  createAndUpdateAccount(split.controller, blockNumber, timestamp)
  createAndUpdateAccount(split.creator, blockNumber, timestamp)

  saveSetSplitEvent(timestamp, txHash, logIdx, splitAddress, 'create')

  for (let i = 0; i < splitParams.recipients.length; i++) {
    let userId = splitParams.recipients[i].toHexString()
    createAndUpdateAccount(userId, blockNumber, timestamp)

    let recipientId = createJointId([splitAddress, userId, i.toString()])
    let recipient = new SplitRecipient(recipientId)
    recipient.split = splitAddress
    recipient.account = userId
    recipient.idx = BigInt.fromI32(i)
    recipient.ownership = splitParams.allocations[i]
    recipient.save()

    saveSplitRecipientAddedEvent(
      timestamp,
      txHash,
      logIdx,
      split.id,
      recipient.account,
      recipient.idx,
      recipient.ownership,
      splitParams.totalAllocation,
    )
  }

  SplitWalletV2.create(event.params.split)
  split.save()
}
