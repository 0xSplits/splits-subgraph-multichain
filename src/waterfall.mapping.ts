import { BigInt } from '@graphprotocol/graph-ts'
import { CreateWaterfallModule } from '../generated/WaterfallModuleFactory/WaterfallModuleFactory'
import {
  WaterfallFunds,
  RecoverNonWaterfallFunds,
} from '../generated/templates/WaterfallModule/WaterfallModule'
import { WaterfallModule as WaterfallModuleTemplate } from '../generated/templates'
import {
  WaterfallModule,
  WaterfallTranche,
  AccountEventActualType,
} from '../generated/schema'
import {
  ADDED_PREFIX,
  createJointId,
  createTransactionIfMissing,
  getWaterfallModule,
  RECEIVE_PREFIX,
  updateDistributionAmount,
  saveToken,
  createAccount,
  updateAccount,
  AccountType,
  addContractEarnings,
  addContractWithdrawals,
  encodeDataJSON,
} from './helpers'

export const ZERO = BigInt.fromI32(0)

const CREATE_WATERFALL_MODULE_EVENT_PREFIX = 'cwme'
const WATERFALL_FUNDS_EVENT_PREFIX = 'wfe'
const RECOVER_NON_WATERFALL_FUNDS_EVENT_PREFIX = 'rnwfe'

export function handleCreateWaterfallModule(
  event: CreateWaterfallModule,
): void {
  // Save module
  let waterfallModuleId = event.params.waterfallModule.toHexString()

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  createTransactionIfMissing(txHash)
  let logIdx = event.logIndex

  createAccount(
    waterfallModuleId,
    AccountType.waterfall,
    blockNumber,
    timestamp,
  )
  let waterfallModule = new WaterfallModule(waterfallModuleId)
  waterfallModule.account = waterfallModuleId

  let tokenId = event.params.token.toHexString()
  saveToken(tokenId)

  let nonWaterfallRecipientAccountId =
    event.params.nonWaterfallRecipient.toHexString()
  createAccount(
    nonWaterfallRecipientAccountId,
    AccountType.user,
    blockNumber,
    timestamp,
  )

  waterfallModule.token = tokenId
  waterfallModule.nonWaterfallRecipient = nonWaterfallRecipientAccountId
  waterfallModule.totalClaimedAmount = ZERO

  let waterfallTrancheRecipients = event.params.recipients
  let waterfallTrancheThresholds = event.params.thresholds

  let previousThreshold = ZERO
  let i: i32 = 0
  for (; i < waterfallTrancheThresholds.length; i++) {
    let currentTrancheAmount = waterfallTrancheThresholds[i] - previousThreshold
    let accountId = waterfallTrancheRecipients[i].toHexString()
    createWaterfallTranche(
      waterfallModuleId,
      blockNumber,
      timestamp,
      accountId,
      i.toString(),
      previousThreshold,
      currentTrancheAmount,
    )
    saveWaterfallRecipientAddedEvent(
      timestamp,
      txHash,
      logIdx,
      waterfallModuleId,
      accountId,
    )

    previousThreshold = waterfallTrancheThresholds[i]
  }

  // One more create call for the residual recipient
  let accountId = waterfallTrancheRecipients[i].toHexString()
  createWaterfallTranche(
    waterfallModuleId,
    blockNumber,
    timestamp,
    accountId,
    i.toString(),
    previousThreshold,
  )
  saveWaterfallRecipientAddedEvent(
    timestamp,
    txHash,
    logIdx,
    waterfallModuleId,
    accountId,
  )

  waterfallModule.save()
  WaterfallModuleTemplate.create(event.params.waterfallModule)

  // Save event
  let createWaterfallModuleEventId = createJointId([
    CREATE_WATERFALL_MODULE_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let createWaterfallModuleEvent = new AccountEventActualType(
    createWaterfallModuleEventId,
  )
  createWaterfallModuleEvent.eventType = 'createWaterfallModuleEvent'
  createWaterfallModuleEvent.accountType = 'waterfall'
  createWaterfallModuleEvent.timestamp = timestamp
  createWaterfallModuleEvent.transaction = txHash
  createWaterfallModuleEvent.logIndex = logIdx
  createWaterfallModuleEvent.account = waterfallModuleId
  createWaterfallModuleEvent.data = ''
  createWaterfallModuleEvent.save()
}

export function handleWaterfallFunds(event: WaterfallFunds): void {
  let waterfallModuleId = event.address.toHexString()

  let waterfallModule = getWaterfallModule(waterfallModuleId)

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  createTransactionIfMissing(txHash)
  let logIdx = event.logIndex

  updateAccount(waterfallModuleId, blockNumber, timestamp)

  let payoutAmounts = event.params.payouts
  let remainingPayout = ZERO
  for (let i: i32 = 0; i < payoutAmounts.length; i++) {
    remainingPayout += payoutAmounts[i]
  }
  let totalPayout = remainingPayout
  waterfallModule.totalClaimedAmount += remainingPayout

  let i: i32 = 0
  while (remainingPayout > ZERO) {
    let waterfallTrancheId = createJointId([waterfallModuleId, i.toString()])
    let waterfallTranche = WaterfallTranche.load(
      waterfallTrancheId,
    ) as WaterfallTranche
    i++

    let oldRemainingPayout = remainingPayout
    remainingPayout = updateWaterfallTrancheAmount(
      waterfallTranche,
      remainingPayout,
    )

    // Nothing to save if the remaining payout didn't change, just skipped a filled tranche
    if (!oldRemainingPayout.equals(remainingPayout)) {
      let recipientPayout = oldRemainingPayout.minus(remainingPayout)
      saveWaterfallRecipientReceivedFunds(
        timestamp,
        txHash,
        logIdx,
        waterfallModule.token,
        waterfallTranche.recipient,
        recipientPayout,
        waterfallModuleId,
      )
      waterfallTranche.save()
    }
  }

  waterfallModule.save()

  updateDistributionAmount(
    waterfallModuleId,
    waterfallModule.token,
    totalPayout,
  )

  // Save event
  let waterfallFundsEventId = createJointId([
    WATERFALL_FUNDS_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let waterfallFundsEvent = new AccountEventActualType(waterfallFundsEventId)
  waterfallFundsEvent.eventType = 'waterfallFundsEvent'
  waterfallFundsEvent.accountType = 'waterfall'
  waterfallFundsEvent.timestamp = timestamp
  waterfallFundsEvent.transaction = txHash
  waterfallFundsEvent.logIndex = logIdx
  waterfallFundsEvent.account = waterfallModuleId

  let data = new Map<string, string>()
  data.set('amount', totalPayout.toString())
  waterfallFundsEvent.data = encodeDataJSON(data)

  waterfallFundsEvent.save()
}

export function handleRecoverNonWaterfallFunds(
  event: RecoverNonWaterfallFunds,
): void {
  let waterfallModuleId = event.address.toHexString()
  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp

  // Update latest block
  updateAccount(waterfallModuleId, blockNumber, timestamp)

  // Save events
  let txHash = event.transaction.hash.toHexString()
  createTransactionIfMissing(txHash)
  let logIdx = event.logIndex

  let tokenId = event.params.nonWaterfallToken.toHexString()
  saveToken(tokenId)

  let amount = event.params.amount

  updateDistributionAmount(waterfallModuleId, tokenId, amount)

  // Save events
  let recoverNonWaterfallFundsEventId = createJointId([
    RECOVER_NON_WATERFALL_FUNDS_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let recoverNonWaterfallFundsEvent = new AccountEventActualType(
    recoverNonWaterfallFundsEventId,
  )
  recoverNonWaterfallFundsEvent.eventType = 'recoverNonWaterfallFundsEvent'
  recoverNonWaterfallFundsEvent.accountType = 'waterfall'
  recoverNonWaterfallFundsEvent.timestamp = timestamp
  recoverNonWaterfallFundsEvent.transaction = txHash
  recoverNonWaterfallFundsEvent.logIndex = logIdx
  recoverNonWaterfallFundsEvent.account = waterfallModuleId

  let data = new Map<string, string>()
  data.set('amount', amount.toString())
  data.set('nonWaterfallToken', tokenId)
  recoverNonWaterfallFundsEvent.data = encodeDataJSON(data)

  recoverNonWaterfallFundsEvent.save()

  let accountId = event.params.recipient.toHexString()
  let receiveNonWaterfallFundsEventId = createJointId([
    RECEIVE_PREFIX,
    recoverNonWaterfallFundsEventId,
    accountId,
  ])
  let receiveNonWaterfallFundsEvent = new AccountEventActualType(
    receiveNonWaterfallFundsEventId,
  )
  receiveNonWaterfallFundsEvent.eventType = 'receiveNonWaterfallFundsEvent'
  receiveNonWaterfallFundsEvent.accountType = 'user'
  receiveNonWaterfallFundsEvent.timestamp = timestamp
  receiveNonWaterfallFundsEvent.transaction = txHash
  receiveNonWaterfallFundsEvent.logIndex = logIdx
  receiveNonWaterfallFundsEvent.account = accountId
  receiveNonWaterfallFundsEvent.upstreamAccount = waterfallModuleId
  receiveNonWaterfallFundsEvent.upstreamEventId =
    recoverNonWaterfallFundsEventId
  receiveNonWaterfallFundsEvent.data = ''
  receiveNonWaterfallFundsEvent.save()

  // It's a direct transfer, so treat it as a "withdrawal" for the user
  addContractEarnings(waterfallModuleId, accountId, tokenId, amount)
  addContractWithdrawals(waterfallModuleId, accountId, tokenId, amount)
}

function createWaterfallTranche(
  waterfallModuleId: string,
  blockNumber: i32,
  timestamp: BigInt,
  recipientAddress: string,
  tranchePosition: string,
  trancheStart: BigInt,
  trancheSize: BigInt | null = null,
): void {
  let waterfallTrancheId = createJointId([waterfallModuleId, tranchePosition])
  let waterfallTranche = new WaterfallTranche(waterfallTrancheId)

  waterfallTranche.account = waterfallModuleId
  waterfallTranche.startAmount = trancheStart
  if (trancheSize) {
    waterfallTranche.size = trancheSize
  }
  waterfallTranche.claimedAmount = ZERO

  createAccount(recipientAddress, AccountType.user, blockNumber, timestamp)
  waterfallTranche.recipient = recipientAddress

  waterfallTranche.save()
}

// returns the new remaining payout
function updateWaterfallTrancheAmount(
  waterfallTranche: WaterfallTranche,
  remainingPayout: BigInt,
): BigInt {
  if (!waterfallTranche.size) {
    // It's the residual
    waterfallTranche.claimedAmount += remainingPayout
    return ZERO
  }

  // Need to cast to avoid compilation error with graph-ts.
  let trancheSize = waterfallTranche.size as BigInt

  if (trancheSize === waterfallTranche.claimedAmount) {
    // Tranche is already filled
    return remainingPayout
  }

  let trancheFundsRemaining = trancheSize - waterfallTranche.claimedAmount
  if (trancheFundsRemaining >= remainingPayout) {
    // The current tranche can take the rest of the payout
    waterfallTranche.claimedAmount += remainingPayout
    return ZERO
  }

  // Fill the current tranche and continue to the next one
  waterfallTranche.claimedAmount += trancheFundsRemaining
  return remainingPayout - trancheFundsRemaining
}

function saveWaterfallRecipientAddedEvent(
  timestamp: BigInt,
  txHash: string,
  logIdx: BigInt,
  waterfallModuleId: string,
  accountId: string,
): void {
  let createWaterfallModuleEventId = createJointId([
    CREATE_WATERFALL_MODULE_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])

  let recipientAddedEventId = createJointId([
    ADDED_PREFIX,
    createWaterfallModuleEventId,
    accountId,
  ])
  let recipientAddedEvent = new AccountEventActualType(recipientAddedEventId)
  recipientAddedEvent.eventType = 'waterfallRecipientAddedEvent'
  recipientAddedEvent.accountType = 'user'
  recipientAddedEvent.timestamp = timestamp
  recipientAddedEvent.transaction = txHash
  recipientAddedEvent.logIndex = logIdx
  recipientAddedEvent.account = accountId
  recipientAddedEvent.upstreamAccount = waterfallModuleId
  recipientAddedEvent.upstreamEventId = createWaterfallModuleEventId
  recipientAddedEvent.data = ''
  recipientAddedEvent.save()
}

function saveWaterfallRecipientReceivedFunds(
  timestamp: BigInt,
  txHash: string,
  logIdx: BigInt,
  tokenId: string,
  accountId: string,
  amount: BigInt,
  waterfallModuleId: string,
): void {
  // It's a direct transfer, so treat it as a "withdrawal" for the user
  addContractEarnings(waterfallModuleId, accountId, tokenId, amount)
  addContractWithdrawals(waterfallModuleId, accountId, tokenId, amount)

  // Save event
  let waterfallFundsEventId = createJointId([
    WATERFALL_FUNDS_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let receiveWaterfallFundsEventId = createJointId([
    RECEIVE_PREFIX,
    waterfallFundsEventId,
    accountId,
  ])
  let receiveWaterfallFundsEvent = new AccountEventActualType(
    receiveWaterfallFundsEventId,
  )
  receiveWaterfallFundsEvent.eventType = 'receiveWaterfallFundsEvent'
  receiveWaterfallFundsEvent.accountType = 'user'
  receiveWaterfallFundsEvent.timestamp = timestamp
  receiveWaterfallFundsEvent.transaction = txHash
  receiveWaterfallFundsEvent.logIndex = logIdx
  receiveWaterfallFundsEvent.account = accountId
  receiveWaterfallFundsEvent.upstreamAccount = waterfallModuleId
  receiveWaterfallFundsEvent.upstreamEventId = waterfallFundsEventId

  let data = new Map<string, string>()
  data.set('token', tokenId)
  data.set('amount', amount.toString())
  receiveWaterfallFundsEvent.data = encodeDataJSON(data)

  receiveWaterfallFundsEvent.save()
}
