import {
  SplitCreated as SplitCreatedWithSalt,
  SplitCreated1 as SplitCreatedWithNonce,
} from '../generated/PullSplitFactoryV2o2/SplitFactoryV2o2'
import { AccountType } from './helpers'
import { _handleSplitCreated } from './split-factory-v2.mapping'

/**
 * @dev This function is used to handle the event when a split is created with a salt.
 * @param event The event object.
 */
export function handlePullSplitCreatedWithSalt(
  event: SplitCreatedWithSalt,
): void {
  handleSplitCreatedWithSalt(event, false)
}

/**
 * @dev This function is used to handle the event when a split is created with a salt.
 * @param event The event object.
 */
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
    splitType: AccountType.splitV2o2,
    distributeByPush,
    salt: event.params.salt.toHexString(),
  })
}

/**
 * @dev This function is used to handle the event when a split is created with a nonce.
 * @dev nonce is the number of times the exact split has been created.
 * @param event The event object.
 */
export function handlePullSplitCreatedWithNonce(
  event: SplitCreatedWithNonce,
): void {
  handleSplitCreated(event, false)
}

/**
 * @dev This function is used to handle the event when a split is created with a nonce.
 * @dev nonce is the number of times the exact split has been created.
 * @param event The event object.
 */
export function handlePushSplitCreatedWithNonce(
  event: SplitCreatedWithNonce,
): void {
  handleSplitCreated(event, true)
}

function handleSplitCreated(
  event: SplitCreatedWithNonce,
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
    splitType: AccountType.splitV2o2,
    distributeByPush,
    salt: null,
  })
}
