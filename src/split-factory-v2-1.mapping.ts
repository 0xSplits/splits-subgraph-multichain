import {
  SplitCreated as SplitCreatedWithSalt,
  SplitCreated1 as SplitCreatedWithoutSalt,
} from '../generated/PullSplitFactoryV2o1/SplitFactoryV2o1'
import { AccountType } from './helpers'
import { _handleSplitCreated } from './split-factory-v2.mapping'

export function handlePullSplitCreatedWithSalt(
  event: SplitCreatedWithSalt,
): void {
  handleSplitCreatedWithSalt(event, false)
}

export function handlePushSplitCreatedWithSalt(
  event: SplitCreatedWithSalt,
): void {
  handleSplitCreatedWithSalt(event, true)
}

function handleSplitCreatedWithSalt(
  event: SplitCreatedWithSalt,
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

export function handlePullSplitCreatedWithNonce(
  event: SplitCreatedWithoutSalt,
): void {
  handleSplitCreated(event, false)
}

export function handlePushSplitCreatedWithNonce(
  event: SplitCreatedWithoutSalt,
): void {
  handleSplitCreated(event, true)
}

function handleSplitCreated(
  event: SplitCreatedWithoutSalt,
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
