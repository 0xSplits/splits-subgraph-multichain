import { BigInt, Bytes, ethereum, store } from '@graphprotocol/graph-ts'
import { CreateSwapper } from '../generated/SwapperFactory/SwapperFactory'
import {
  SetBeneficiary,
  SetTokenToBeneficiary,
  SetOracle,
  SetPaused,
  OwnershipTransferred,
  ExecCalls,
  Flash,
  SetDefaultScaledOfferFactor,
  SetPairScaledOfferFactors,
} from '../generated/templates/Swapper/Swapper'
import { Swapper as SwapperTemplate } from '../generated/templates'
import {
  Swapper,
  SwapBalance,
  SwapperPairOverride,
  UnknownOracle,
  UniswapV3TWAPOracle,
  ChainlinkOracle,
  AccountEventActualType,
} from '../generated/schema'
import {
  createJointId,
  createTransactionIfMissing,
  getSwapper,
  ADDED_PREFIX,
  REMOVED_PREFIX,
  RECEIVE_PREFIX,
  ZERO,
  ZERO_ADDRESS,
  TRANSFER_EVENT_TOPIC,
  WETH_WITHDRAWAL_EVENT_TOPIC,
  getAddressHexFromBytes32,
  WETH_DEPOSIT_EVENT_TOPIC,
  updateDistributionAmount,
  saveToken,
  createAccount,
  updateAccount,
  AccountType,
  addContractEarnings,
  addContractWithdrawals,
  encodeDataJSON,
  parseDataJSON,
} from './helpers'

const CREATE_SWAPPER_EVENT_PREFIX = 'cswe'
const UPDATE_SWAPPER_BENEFICIARY_EVENT_PREFIX = 'usbe'
const UPDATE_SWAPPER_TOKEN_EVENT_PREFIX = 'uste'
const UPDATE_SWAPPER_ORACLE_EVENT_PREFIX = 'usoe'
const UPDATE_SWAPPER_DEFAULT_SCALED_OFFER_FACTOR_EVENT_PREFIX = 'usdsofe'
const UPDATE_SWAPPER_SCALED_OFFER_FACTOR_OVERRIDES_EVENT_PREFIX = 'ussofoe'
const SWAP_FUNDS_EVENT_PREFIX = 'sfe'

export function handleCreateSwapper(event: CreateSwapper): void {
  let swapperId = event.params.swapper.toHexString()

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  createTransactionIfMissing(txHash)
  let logIdx = event.logIndex

  createAccount(swapperId, AccountType.swapper, blockNumber, timestamp)
  let swapper = new Swapper(swapperId)
  swapper.account = swapperId

  let owner = event.params.params.owner.toHexString()
  let paused = event.params.params.paused
  let beneficiary = event.params.params.beneficiary.toHexString()
  let tokenToBeneficiary = event.params.params.tokenToBeneficiary.toHexString()
  let oracleId = event.params.params.oracle.toHexString()
  let defaultScaledOfferFactor = event.params.params.defaultScaledOfferFactor
  let scaledOfferFactorPairOverrides =
    event.params.params.pairScaledOfferFactors

  createAccount(owner, AccountType.user, blockNumber, timestamp)
  createAccount(beneficiary, AccountType.user, blockNumber, timestamp)
  createOracleIfMissing(oracleId)
  saveToken(tokenToBeneficiary)

  swapper.owner = owner
  swapper.paused = paused
  swapper.beneficiary = beneficiary
  swapper.tokenToBeneficiary = tokenToBeneficiary
  swapper.oracle = oracleId
  swapper.defaultScaledOfferFactor = defaultScaledOfferFactor

  for (let i: i32 = 0; i < scaledOfferFactorPairOverrides.length; i++) {
    let quotePair = scaledOfferFactorPairOverrides[i].quotePair

    let base = quotePair.base.toHexString()
    let quote = quotePair.quote.toHexString()
    saveToken(base)
    saveToken(quote)

    let scaledOfferFactor = scaledOfferFactorPairOverrides[i].scaledOfferFactor

    updatePairOverride(swapperId, base, quote, scaledOfferFactor)
  }

  swapper.save()
  SwapperTemplate.create(event.params.swapper)

  // Save events
  let createSwapperEventId = createJointId([
    CREATE_SWAPPER_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let createSwapperEvent = new AccountEventActualType(createSwapperEventId)
  createSwapperEvent.eventType = 'createSwapperEvent'
  createSwapperEvent.accountType = 'swapper'
  createSwapperEvent.timestamp = timestamp
  createSwapperEvent.transaction = txHash
  createSwapperEvent.logIndex = logIdx
  createSwapperEvent.account = swapperId

  let data = new Map<string, string>()
  data.set('token', tokenToBeneficiary)
  createSwapperEvent.data = encodeDataJSON(data)

  createSwapperEvent.save()

  let beneficiaryAddedEventId = createJointId([
    ADDED_PREFIX,
    createSwapperEventId,
  ])
  let beneficiaryAddedEvent = new AccountEventActualType(
    beneficiaryAddedEventId,
  )
  beneficiaryAddedEvent.eventType = 'swapperBeneficiaryAddedEvent'
  beneficiaryAddedEvent.accountType = 'user'
  beneficiaryAddedEvent.timestamp = timestamp
  beneficiaryAddedEvent.transaction = txHash
  beneficiaryAddedEvent.logIndex = logIdx
  beneficiaryAddedEvent.account = beneficiary
  beneficiaryAddedEvent.upstreamAccount = swapperId
  beneficiaryAddedEvent.upstreamEventId = createSwapperEventId
  beneficiaryAddedEvent.data = ''
  beneficiaryAddedEvent.save()
}

export function handleSetBeneficiary(event: SetBeneficiary): void {
  let swapperId = event.address.toHexString()

  let swapper = getSwapper(swapperId)

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  createTransactionIfMissing(txHash)
  let logIdx = event.logIndex

  updateAccount(swapperId, blockNumber, timestamp)

  let newBeneficiary = event.params.beneficiary.toHexString()
  createAccount(newBeneficiary, AccountType.user, blockNumber, timestamp)

  let oldBeneficiary = swapper.beneficiary
  swapper.beneficiary = newBeneficiary
  swapper.save()

  // Save events
  let updateBeneficiaryEventId = createJointId([
    UPDATE_SWAPPER_BENEFICIARY_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let updateBeneficiaryEvent = new AccountEventActualType(
    updateBeneficiaryEventId,
  )
  updateBeneficiaryEvent.eventType = 'updateSwapperBeneficiaryEvent'
  updateBeneficiaryEvent.accountType = 'swapper'
  updateBeneficiaryEvent.timestamp = timestamp
  updateBeneficiaryEvent.transaction = txHash
  updateBeneficiaryEvent.logIndex = logIdx
  updateBeneficiaryEvent.account = swapperId
  updateBeneficiaryEvent.data = ''
  updateBeneficiaryEvent.save()

  let beneficiaryAddedEventId = createJointId([
    ADDED_PREFIX,
    updateBeneficiaryEventId,
  ])
  let beneficiaryAddedEvent = new AccountEventActualType(
    beneficiaryAddedEventId,
  )
  beneficiaryAddedEvent.eventType = 'swapperBeneficiaryAddedEvent'
  beneficiaryAddedEvent.accountType = 'user'
  beneficiaryAddedEvent.timestamp = timestamp
  beneficiaryAddedEvent.transaction = txHash
  beneficiaryAddedEvent.logIndex = logIdx
  beneficiaryAddedEvent.account = newBeneficiary
  beneficiaryAddedEvent.upstreamAccount = swapperId
  beneficiaryAddedEvent.upstreamEventId = updateBeneficiaryEventId
  beneficiaryAddedEvent.data = ''
  beneficiaryAddedEvent.save()

  let beneficiaryRemovedEventId = createJointId([
    REMOVED_PREFIX,
    updateBeneficiaryEventId,
  ])
  let beneficiaryRemovedEvent = new AccountEventActualType(
    beneficiaryRemovedEventId,
  )
  beneficiaryRemovedEvent.eventType = 'swapperBeneficiaryRemovedEvent'
  beneficiaryRemovedEvent.accountType = 'user'
  beneficiaryRemovedEvent.timestamp = timestamp
  beneficiaryRemovedEvent.transaction = txHash
  beneficiaryRemovedEvent.logIndex = logIdx
  beneficiaryRemovedEvent.account = oldBeneficiary
  beneficiaryRemovedEvent.upstreamAccount = swapperId
  beneficiaryRemovedEvent.upstreamEventId = updateBeneficiaryEventId
  beneficiaryRemovedEvent.data = ''
  beneficiaryRemovedEvent.save()
}

export function handleSetTokenToBeneficiary(
  event: SetTokenToBeneficiary,
): void {
  let swapperId = event.address.toHexString()

  let swapper = getSwapper(swapperId)

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  createTransactionIfMissing(txHash)
  let logIdx = event.logIndex

  updateAccount(swapperId, blockNumber, timestamp)

  let newToken = event.params.tokenToBeneficiary.toHexString()
  saveToken(newToken)

  let oldToken = swapper.tokenToBeneficiary
  swapper.tokenToBeneficiary = newToken
  swapper.save()

  // Save events
  let updateTokenEventId = createJointId([
    UPDATE_SWAPPER_TOKEN_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let updateTokenEvent = new AccountEventActualType(updateTokenEventId)
  updateTokenEvent.eventType = 'updateSwapperTokenEvent'
  updateTokenEvent.accountType = 'swapper'
  updateTokenEvent.timestamp = timestamp
  updateTokenEvent.transaction = txHash
  updateTokenEvent.logIndex = logIdx
  updateTokenEvent.account = swapperId

  let data = new Map<string, string>()
  data.set('newToken', newToken)
  data.set('oldToken', oldToken)
  updateTokenEvent.data = encodeDataJSON(data)

  updateTokenEvent.save()
}

export function handleSetOracle(event: SetOracle): void {
  let swapperId = event.address.toHexString()

  let swapper = getSwapper(swapperId)

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  createTransactionIfMissing(txHash)
  let logIdx = event.logIndex

  updateAccount(swapperId, blockNumber, timestamp)

  let oracleId = event.params.oracle.toHexString()
  createOracleIfMissing(oracleId)

  let oldOracleId = swapper.oracle
  swapper.oracle = oracleId
  swapper.save()

  // Save events
  let updateOracleEventId = createJointId([
    UPDATE_SWAPPER_ORACLE_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let updateOracleEvent = new AccountEventActualType(updateOracleEventId)
  updateOracleEvent.eventType = 'updateSwapperOracleEvent'
  updateOracleEvent.accountType = 'swapper'
  updateOracleEvent.timestamp = timestamp
  updateOracleEvent.transaction = txHash
  updateOracleEvent.logIndex = logIdx
  updateOracleEvent.account = swapperId

  let data = new Map<string, string>()
  data.set('newOracle', oracleId)
  data.set('oldOracle', oldOracleId)
  updateOracleEvent.data = encodeDataJSON(data)

  updateOracleEvent.save()
}

export function handleSetDefaultScaledOfferFactor(
  event: SetDefaultScaledOfferFactor,
): void {
  let swapperId = event.address.toHexString()

  let swapper = getSwapper(swapperId)

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  createTransactionIfMissing(txHash)
  let logIdx = event.logIndex

  updateAccount(swapperId, blockNumber, timestamp)

  let defaultScaledOfferFactor = event.params.defaultScaledOfferFactor

  let oldScaledOfferFactor = swapper.defaultScaledOfferFactor
  swapper.defaultScaledOfferFactor = defaultScaledOfferFactor
  swapper.save()

  // Save events
  let updateDefaultScaledOfferFactorEventId = createJointId([
    UPDATE_SWAPPER_DEFAULT_SCALED_OFFER_FACTOR_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let updateDefaultScaledOfferFactorEvent = new AccountEventActualType(
    updateDefaultScaledOfferFactorEventId,
  )
  updateDefaultScaledOfferFactorEvent.eventType =
    'updateDefaultScaledOfferFactorEvent'
  updateDefaultScaledOfferFactorEvent.accountType = 'swapper'
  updateDefaultScaledOfferFactorEvent.timestamp = timestamp
  updateDefaultScaledOfferFactorEvent.transaction = txHash
  updateDefaultScaledOfferFactorEvent.logIndex = logIdx
  updateDefaultScaledOfferFactorEvent.account = swapperId

  let data = new Map<string, string>()
  data.set('newScaledOfferFactor', defaultScaledOfferFactor.toString())
  data.set('oldScaledOfferFactor', oldScaledOfferFactor.toString())
  updateDefaultScaledOfferFactorEvent.data = encodeDataJSON(data)

  updateDefaultScaledOfferFactorEvent.save()
}

export function handleSetPairScaledOfferFactors(
  event: SetPairScaledOfferFactors,
): void {
  let swapperId = event.address.toHexString()

  let swapper = getSwapper(swapperId)

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  createTransactionIfMissing(txHash)
  let logIdx = event.logIndex

  updateAccount(swapperId, blockNumber, timestamp)

  let scaledOfferFactorPairOverrides = event.params.params

  for (let i: i32 = 0; i < scaledOfferFactorPairOverrides.length; i++) {
    let quotePair = scaledOfferFactorPairOverrides[i].quotePair

    let base = quotePair.base.toHexString()
    let quote = quotePair.quote.toHexString()
    saveToken(base)
    saveToken(quote)

    let scaledOfferFactor = scaledOfferFactorPairOverrides[i].scaledOfferFactor

    updatePairOverride(swapperId, base, quote, scaledOfferFactor)
  }

  swapper.save()

  // Save events
  let updateScaledOfferFactorOverridesEventId = createJointId([
    UPDATE_SWAPPER_SCALED_OFFER_FACTOR_OVERRIDES_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let updateScaledOfferFactorOverridesEvent = new AccountEventActualType(
    updateScaledOfferFactorOverridesEventId,
  )
  updateScaledOfferFactorOverridesEvent.eventType =
    'updateScaledOfferFactorOverridesEvent'
  updateScaledOfferFactorOverridesEvent.accountType = 'swapper'
  updateScaledOfferFactorOverridesEvent.timestamp = timestamp
  updateScaledOfferFactorOverridesEvent.transaction = txHash
  updateScaledOfferFactorOverridesEvent.logIndex = logIdx
  updateScaledOfferFactorOverridesEvent.account = swapperId
  updateScaledOfferFactorOverridesEvent.data = ''
  updateScaledOfferFactorOverridesEvent.save()
}

export function handleSetPaused(event: SetPaused): void {
  let swapperId = event.address.toHexString()

  let swapper = getSwapper(swapperId)

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp

  updateAccount(swapperId, blockNumber, timestamp)

  swapper.paused = event.params.paused
  swapper.save()

  // TODO: Save event
}

export function handleOwnershipTransferred(event: OwnershipTransferred): void {
  let swapperId = event.address.toHexString()

  let swapper = getSwapper(swapperId)

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp

  updateAccount(swapperId, blockNumber, timestamp)

  let newOwner = event.params.newOwner.toHexString()
  createAccount(newOwner, AccountType.user, blockNumber, timestamp)

  swapper.owner = newOwner
  swapper.save()

  // TODO: Save event
}

export function handleExecCalls(event: ExecCalls): void {
  let swapperId = event.address.toHexString()

  let swapper = getSwapper(swapperId)

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp

  updateAccount(swapperId, blockNumber, timestamp)

  handleOwnerSwap(swapper, event)

  swapper.save()
}

export function handleFlash(event: Flash): void {
  let swapperId = event.address.toHexString()

  let swapper = getSwapper(swapperId)

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  createTransactionIfMissing(txHash)
  let logIdx = event.logIndex

  updateAccount(swapperId, blockNumber, timestamp)

  let tokenToBeneficiary = event.params.tokenToBeneficiary.toHexString()
  let amountsToBeneificiary = event.params.amountsToBeneficiary
  let excessToBeneficiary = event.params.excessToBeneficiary
  let quoteParams = event.params.quoteParams

  for (let i: i32 = 0; i < quoteParams.length; i++) {
    let inputAmount = quoteParams[i].baseAmount
    let outputAmount = amountsToBeneificiary[i]
    let inputTokenId = quoteParams[i].quotePair.base.toHexString()
    saveToken(inputTokenId)

    updateSwapBalance(
      swapperId,
      swapper.beneficiary,
      inputTokenId,
      inputAmount,
      tokenToBeneficiary,
      outputAmount,
      timestamp,
      txHash,
      logIdx,
    )
  }

  if (excessToBeneficiary.gt(ZERO)) {
    // The excess amount was "swapped" for itself
    updateSwapBalance(
      swapperId,
      swapper.beneficiary,
      tokenToBeneficiary,
      excessToBeneficiary,
      tokenToBeneficiary,
      excessToBeneficiary,
      timestamp,
      txHash,
      logIdx,
    )
  }

  swapper.save()
}

class SwapBalanceData {
  inputAmount: BigInt
  outputs: Map<string, BigInt>
}

function updateSwapBalanceData(
  swapBalanceData: Map<string, SwapBalanceData>,
  inputToken: string,
  outputToken: string,
  inputAmount: BigInt,
  outputAmount: BigInt,
): void {
  if (!swapBalanceData.has(inputToken)) {
    let newData: SwapBalanceData = {
      inputAmount: ZERO,
      outputs: new Map(),
    }
    newData.outputs.set(outputToken, ZERO)
    swapBalanceData.set(inputToken, newData)
  }

  let swapData = swapBalanceData.get(inputToken)
  swapData.inputAmount += inputAmount

  let currentOutputAmount = swapData.outputs.get(outputToken)
  swapData.outputs.set(outputToken, currentOutputAmount + outputAmount)
}

function handleOwnerSwap(swapper: Swapper, event: ExecCalls): void {
  let swapperId = swapper.id

  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  createTransactionIfMissing(txHash)
  let logIdx = event.logIndex

  let swapBalanceData = new Map<string, SwapBalanceData>()

  let calls = event.params.calls
  for (let callsIndex: i32 = 0; callsIndex < calls.length; callsIndex++) {
    let toAddress = calls[callsIndex].to.toHexString()
    if (toAddress == swapper.beneficiary) {
      // Handle direct eth transfer to beneficiary. It's possible we accidentally
      // count a weth --> eth swap here, will handle subtracting that amount
      // in the weth withdrawal event.
      let value = calls[callsIndex].value

      updateSwapBalanceData(
        swapBalanceData,
        ZERO_ADDRESS,
        ZERO_ADDRESS,
        value,
        value,
      )
    }
  }

  let receipt = event.receipt as ethereum.TransactionReceipt
  if (receipt) {
    let receiptLogs = receipt.logs
    let pendingInputToken = ''
    let pendingInputAmount = ZERO
    let pendingOutputToken = ''
    let pendingOutputAmount = ZERO

    for (let logsIndex: i32 = 0; logsIndex < receiptLogs.length; logsIndex++) {
      let receiptLog = receiptLogs[logsIndex]
      let topic0 = receiptLog.topics[0].toHexString()

      if (topic0 == TRANSFER_EVENT_TOPIC) {
        let token = receiptLog.address.toHexString()
        let fromAddress = getAddressHexFromBytes32(
          receiptLog.topics[1].toHexString(),
        )
        let toAddress = getAddressHexFromBytes32(
          receiptLog.topics[2].toHexString(),
        )
        let amount = BigInt.fromUnsignedBytes(
          Bytes.fromUint8Array(receiptLog.data.reverse()),
        )

        if (fromAddress == swapperId) {
          pendingInputToken = token
          pendingInputAmount = amount

          // Handle direct transfer from swapper to beneficiary
          if (toAddress == swapper.beneficiary) {
            updateSwapBalanceData(swapBalanceData, token, token, amount, amount)
          } else if (pendingOutputToken != '') {
            // Output transfer was processed first. Update swap balances now
            // that we have input data
            updateSwapBalanceData(
              swapBalanceData,
              token,
              pendingOutputToken,
              amount,
              pendingOutputAmount,
            )

            pendingOutputToken = ''
            pendingOutputAmount = ZERO
          }
        } else if (toAddress == swapperId) {
          updateSwapBalanceData(
            swapBalanceData,
            pendingInputToken,
            token,
            pendingInputAmount,
            amount,
          )
        } else if (toAddress == swapper.beneficiary) {
          // We got the output data before the input data
          pendingOutputToken = token
          pendingOutputAmount = amount
        }
      } else if (topic0 == WETH_DEPOSIT_EVENT_TOPIC) {
        let token = receiptLog.address.toHexString()
        let depositor = getAddressHexFromBytes32(
          receiptLog.topics[1].toHexString(),
        )
        let amount = BigInt.fromUnsignedBytes(
          Bytes.fromUint8Array(receiptLog.data.reverse()),
        )

        if (depositor == swapperId) {
          // It's a eth --> weth trade. Got double counted in the transfer event handler
          // though as weth --> weth.

          updateSwapBalanceData(
            swapBalanceData,
            ZERO_ADDRESS,
            token,
            amount,
            amount,
          )
          updateSwapBalanceData(
            swapBalanceData,
            token,
            token,
            amount.neg(),
            amount.neg(),
          )
        } else if (pendingOutputToken != '') {
          // Output transfer was processed first. Update swap balances now
          // that we have input data
          updateSwapBalanceData(
            swapBalanceData,
            ZERO_ADDRESS,
            pendingOutputToken,
            amount,
            pendingOutputAmount,
          )

          pendingOutputToken = ''
          pendingOutputAmount = ZERO
        }
      } else if (topic0 == WETH_WITHDRAWAL_EVENT_TOPIC) {
        let token = receiptLog.address.toHexString()
        let recipient = getAddressHexFromBytes32(
          receiptLog.topics[1].toHexString(),
        )
        let amount = BigInt.fromUnsignedBytes(
          Bytes.fromUint8Array(receiptLog.data.reverse()),
        )

        if (recipient == swapperId) {
          // We counted this as eth --> eth up above instead of weth --> eth. Add the correct
          // swap balance, and also subtract from eth --> eth
          updateSwapBalanceData(
            swapBalanceData,
            token,
            ZERO_ADDRESS,
            amount,
            amount,
          )
          updateSwapBalanceData(
            swapBalanceData,
            ZERO_ADDRESS,
            ZERO_ADDRESS,
            amount.neg(),
            amount.neg(),
          )
        } else {
          updateSwapBalanceData(
            swapBalanceData,
            pendingInputToken,
            ZERO_ADDRESS,
            pendingInputAmount,
            amount,
          )
        }
      }
    }
  }

  const inputTokens = swapBalanceData.keys()
  for (
    let inputTokensIndex: i32 = 0;
    inputTokensIndex < inputTokens.length;
    inputTokensIndex++
  ) {
    let inputToken = inputTokens[inputTokensIndex]
    let swapData = swapBalanceData.get(inputToken)

    saveToken(inputToken)

    let outputTokens = swapData.outputs.keys()
    for (
      let outputTokensIndex: i32 = 0;
      outputTokensIndex < outputTokens.length;
      outputTokensIndex++
    ) {
      let outputToken = outputTokens[outputTokensIndex]
      let outputAmount = swapData.outputs.get(outputToken)

      updateSwapBalance(
        swapperId,
        swapper.beneficiary,
        inputToken,
        swapData.inputAmount,
        outputToken,
        outputAmount,
        timestamp,
        txHash,
        logIdx,
      )
    }
  }
}

function updateSwapBalance(
  swapperId: string,
  beneficiary: string,
  inputTokenId: string,
  inputAmount: BigInt,
  outputTokenId: string,
  outputAmount: BigInt,
  timestamp: BigInt,
  txHash: string,
  logIdx: BigInt,
): void {
  let swapBalanceId = createJointId([swapperId, inputTokenId, outputTokenId])
  let swapBalance = SwapBalance.load(swapBalanceId)
  if (!swapBalance) {
    swapBalance = new SwapBalance(swapBalanceId)
    swapBalance.swapper = swapperId
    swapBalance.inputToken = inputTokenId
    swapBalance.outputToken = outputTokenId
    swapBalance.inputAmount = ZERO
    swapBalance.outputAmount = ZERO
  }
  swapBalance.inputAmount += inputAmount
  swapBalance.outputAmount += outputAmount

  swapBalance.save()

  updateDistributionAmount(swapperId, inputTokenId, inputAmount)

  // It's a direct transfer, so treat it as a "withdrawal" for the beneficiary
  addContractEarnings(swapperId, beneficiary, outputTokenId, outputAmount)
  addContractWithdrawals(swapperId, beneficiary, outputTokenId, outputAmount)

  // Save events
  let swapFundsEventId = createJointId([
    SWAP_FUNDS_EVENT_PREFIX,
    inputTokenId,
    txHash,
    logIdx.toString(),
  ])
  let swapFundsEvent = AccountEventActualType.load(swapFundsEventId)
  if (!swapFundsEvent) {
    swapFundsEvent = new AccountEventActualType(swapFundsEventId)
    swapFundsEvent.eventType = 'swapFundsEvent'
    swapFundsEvent.accountType = 'swapper'
    swapFundsEvent.timestamp = timestamp
    swapFundsEvent.transaction = txHash
    swapFundsEvent.logIndex = logIdx
    swapFundsEvent.account = swapperId

    let data = new Map<string, string>()
    data.set('inputToken', inputTokenId)
    data.set('outputToken', outputTokenId)
    data.set('inputAmount', ZERO.toString())
    data.set('outputAmount', ZERO.toString())
  }

  let data = parseDataJSON(swapFundsEvent.data)
  let inputAmountData = data.getInteger('inputAmount')
  let outputAmountData = data.getInteger('outputAmount')
  if (!inputAmountData) {
    throw new Error('inputAmount not found in swapFundsEvent data')
  }
  if (!outputAmountData) {
    throw new Error('outputAmount not found in swapFundsEvent data')
  }
  let newinputAmount = BigInt.fromI64(inputAmountData._num).plus(inputAmount)
  let newOutputAmount = BigInt.fromI64(inputAmountData._num).plus(outputAmount)

  let dataMap = new Map<string, string>()
  dataMap.set('inputToken', inputTokenId)
  dataMap.set('outputToken', outputTokenId)
  dataMap.set('inputAmount', newinputAmount.toString())
  dataMap.set('outputAmount', newOutputAmount.toString())

  swapFundsEvent.data = encodeDataJSON(dataMap)
  swapFundsEvent.save()

  let receiveSwappedFundsEventId = createJointId([
    RECEIVE_PREFIX,
    SWAP_FUNDS_EVENT_PREFIX,
    inputTokenId,
    txHash,
    logIdx.toString(),
  ])
  let receiveSwappedFundsEvent = new AccountEventActualType(
    receiveSwappedFundsEventId,
  )
  receiveSwappedFundsEvent.eventType = 'receiveSwappedFundsEvent'
  receiveSwappedFundsEvent.accountType = 'user'
  receiveSwappedFundsEvent.timestamp = timestamp
  receiveSwappedFundsEvent.transaction = txHash
  receiveSwappedFundsEvent.logIndex = logIdx
  receiveSwappedFundsEvent.account = beneficiary
  receiveSwappedFundsEvent.upstreamAccount = swapperId
  receiveSwappedFundsEvent.upstreamEventId = swapFundsEventId
  receiveSwappedFundsEvent.data = ''
  receiveSwappedFundsEvent.save()
}

function createOracleIfMissing(oracleId: string): void {
  let uniswapOracle = UniswapV3TWAPOracle.load(oracleId)
  let chainlinkOracle = ChainlinkOracle.load(oracleId)
  let unknownOracle = UnknownOracle.load(oracleId)
  if (!uniswapOracle && !chainlinkOracle && !unknownOracle) {
    let oracle = new UnknownOracle(oracleId)
    oracle.type = 'unknown'
    oracle.save()
  }
}

function updatePairOverride(
  swapperId: string,
  baseToken: string,
  quoteToken: string,
  scaledOfferFactor: BigInt,
): void {
  let pairOverrideId = createJointId([swapperId, baseToken, quoteToken])
  let pairOverride = SwapperPairOverride.load(pairOverrideId)
  if (!pairOverride) {
    pairOverride = new SwapperPairOverride(pairOverrideId)
    pairOverride.swapper = swapperId
    pairOverride.base = baseToken
    pairOverride.quote = quoteToken
  }
  pairOverride.scaledOfferFactor = scaledOfferFactor

  if (scaledOfferFactor == ZERO) {
    store.remove('SwapperPairOverride', pairOverrideId)
  } else {
    pairOverride.save()
  }
}
