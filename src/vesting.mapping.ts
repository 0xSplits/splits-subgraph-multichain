import { BigInt } from '@graphprotocol/graph-ts'
import { CreateVestingModule } from '../generated/VestingModuleFactory/VestingModuleFactory'
import {
  CreateVestingStream,
  ReleaseFromVestingStream,
} from '../generated/templates/VestingModule/VestingModule'
import { VestingModule as VestingModuleTemplate } from '../generated/templates'
import {
  VestingModule,
  VestingStream,
  AccountEventActualType,
} from '../generated/schema'
import {
  createJointId,
  createTransactionIfMissing,
  getVestingModule,
  saveToken,
  RECEIVE_PREFIX,
  createAccount,
  updateAccount,
  AccountType,
  encodeDataJSON,
} from './helpers'

export const ZERO = BigInt.fromI32(0)

export const CREATE_VESTING_MODULE_EVENT_PREFIX = 'cvme'
export const CREATE_VESTING_STREAM_EVENT_PREFIX = 'cvse'
export const RELEASE_VESTING_FUNDS_EVENT_PREFIX = 'rvfe'

export function handleCreateVestingModule(event: CreateVestingModule): void {
  // Save module
  let vestingModuleId = event.params.vestingModule.toHexString()
  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp

  let beneficiary = event.params.beneficiary.toHexString()
  createAccount(beneficiary, AccountType.user, blockNumber, timestamp)

  createAccount(vestingModuleId, AccountType.vesting, blockNumber, timestamp)
  let vestingModule = new VestingModule(vestingModuleId)
  vestingModule.account = vestingModuleId
  vestingModule.vestingPeriod = event.params.vestingPeriod
  vestingModule.beneficiary = beneficiary
  vestingModule.save()
  VestingModuleTemplate.create(event.params.vestingModule)

  // Save event
  let txHash = event.transaction.hash.toHexString()
  createTransactionIfMissing(txHash)
  let logIdx = event.logIndex

  let createVestingModuleEventId = createJointId([
    CREATE_VESTING_MODULE_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let createVestingModuleEvent = new AccountEventActualType(
    createVestingModuleEventId,
  )
  createVestingModuleEvent.eventType = 'createVestingModuleEvent'
  createVestingModuleEvent.accountType = 'vesting'
  createVestingModuleEvent.timestamp = timestamp
  createVestingModuleEvent.transaction = txHash
  createVestingModuleEvent.logIndex = logIdx
  createVestingModuleEvent.account = vestingModuleId
  createVestingModuleEvent.data = ''
  createVestingModuleEvent.save()
}

export function handleCreateVestingStream(event: CreateVestingStream): void {
  // Save stream
  let vestingModuleId = event.address.toHexString()
  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp

  updateAccount(vestingModuleId, blockNumber, timestamp)

  let streamId = event.params.id
  let tokenId = event.params.token.toHexString()
  let startTime = event.block.timestamp
  let totalAmount = event.params.amount

  saveToken(tokenId)

  let vestingStreamId = createJointId([vestingModuleId, streamId.toString()])
  let vestingStream = new VestingStream(vestingStreamId)
  vestingStream.streamId = streamId
  vestingStream.token = tokenId
  vestingStream.totalAmount = totalAmount
  vestingStream.startTime = startTime
  vestingStream.account = vestingModuleId
  vestingStream.claimedAmount = ZERO
  vestingStream.save()

  // Save event
  let txHash = event.transaction.hash.toHexString()
  createTransactionIfMissing(txHash)
  let logIdx = event.logIndex

  let createVestingStreamEventId = createJointId([
    CREATE_VESTING_STREAM_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])

  let createVestingStreamEvent = new AccountEventActualType(
    createVestingStreamEventId,
  )
  createVestingStreamEvent.eventType = 'createVestingStreamEvent'
  createVestingStreamEvent.accountType = 'vesting'
  createVestingStreamEvent.timestamp = timestamp
  createVestingStreamEvent.transaction = txHash
  createVestingStreamEvent.logIndex = logIdx
  createVestingStreamEvent.account = vestingModuleId

  let data = new Map<string, string>()
  data.set('token', tokenId)
  data.set('amount', totalAmount.toString())
  createVestingStreamEvent.data = encodeDataJSON(data)

  createVestingStreamEvent.save()
}

export function handleReleaseFromVestingStream(
  event: ReleaseFromVestingStream,
): void {
  // Update stream
  let vestingModuleId = event.address.toHexString()
  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp

  let vestingModule = getVestingModule(vestingModuleId)

  updateAccount(vestingModuleId, blockNumber, timestamp)

  let streamId = event.params.id.toString()
  let transferAmount = event.params.amount

  let vestingStreamId = createJointId([vestingModuleId, streamId])
  // must exist
  let vestingStream = VestingStream.load(vestingStreamId) as VestingStream
  vestingStream.claimedAmount = vestingStream.claimedAmount.plus(transferAmount)
  vestingStream.save()

  // Save event
  let txHash = event.transaction.hash.toHexString()
  createTransactionIfMissing(txHash)
  let logIdx = event.logIndex

  let releaseVestingFundsEventId = createJointId([
    RELEASE_VESTING_FUNDS_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let releaseVestingFundsEvent = new AccountEventActualType(
    releaseVestingFundsEventId,
  )
  releaseVestingFundsEvent.eventType = 'releaseVestingFundsEvent'
  releaseVestingFundsEvent.accountType = 'vesting'
  releaseVestingFundsEvent.timestamp = timestamp
  releaseVestingFundsEvent.transaction = txHash
  releaseVestingFundsEvent.logIndex = logIdx
  releaseVestingFundsEvent.account = vestingModuleId

  let data = new Map<string, string>()
  data.set('token', vestingStream.token)
  data.set('amount', transferAmount.toString())
  releaseVestingFundsEvent.data = encodeDataJSON(data)

  releaseVestingFundsEvent.save()

  let receiveVestedFundsEventId = createJointId([
    RECEIVE_PREFIX,
    releaseVestingFundsEventId,
    vestingModule.beneficiary,
  ])

  let receiveVestedFundsEvent = new AccountEventActualType(
    receiveVestedFundsEventId,
  )
  receiveVestedFundsEvent.eventType = 'receiveVestedFundsEvent'
  receiveVestedFundsEvent.accountType = 'user'
  receiveVestedFundsEvent.timestamp = timestamp
  receiveVestedFundsEvent.transaction = txHash
  receiveVestedFundsEvent.logIndex = logIdx
  receiveVestedFundsEvent.account = vestingModule.beneficiary
  receiveVestedFundsEvent.upstreamAccount = vestingModuleId
  receiveVestedFundsEvent.upstreamEventId = releaseVestingFundsEventId
  receiveVestedFundsEvent.data = ''
  receiveVestedFundsEvent.save()
}
