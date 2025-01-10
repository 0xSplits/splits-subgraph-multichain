import {
  SplitCreated,
  SplitCreated1,
} from '../generated/PullSplitFactoryV2o1/SplitFactoryV2o1'
import { AccountType } from './helpers'
import { _handleSplitCreated } from './split-factory-v2.mapping'

export function handlePullSplitCreatedWithSalt(event: SplitCreated): void {
  handleSplitCreatedWithSalt(event, false)
}

export function handlePushSplitCreatedWithSalt(event: SplitCreated): void {
  handleSplitCreatedWithSalt(event, true)
}

function handleSplitCreatedWithSalt(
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
    splitType: AccountType.splitV2o1,
    distributeByPush,
    salt: event.params.salt.toHexString(),
  })
}

export function handlePullSplitCreated(event: SplitCreated1): void {
  handleSplitCreated(event, false)
}

export function handlePushSplitCreated(event: SplitCreated1): void {
  handleSplitCreated(event, true)
}

function handleSplitCreated(
  event: SplitCreated1,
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
    splitType: AccountType.splitV2o1,
    distributeByPush,
    salt: null,
  })
}
