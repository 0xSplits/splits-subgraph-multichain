import { BigInt, Bytes } from '@graphprotocol/graph-ts'
import { CreatePassThroughWallet } from '../generated/PassThroughWalletFactory/PassThroughWalletFactory'
import {
  ExecCalls,
  OwnershipTransferred,
  PassThrough,
  SetPassThrough,
  SetPaused,
} from '../generated/templates/PassThroughWallet/PassThroughWallet'
import { PassThroughWallet as PassThroughWalletTemplate } from '../generated/templates'
import {
  PassThroughWallet,
  Swapper,
  PassThroughFundsBalance,
  Split,
  PassThroughWalletSwapBalance,
  PassThroughWalletSwapBalanceOutput,
  SwapDiversifierFundsBalance,
  AccountEventActualType,
} from '../generated/schema'
import {
  createJointId,
  createTransactionIfMissing,
  getAddressHexFromBytes32,
  getPassThroughWallet,
  getSplit,
  saveToken,
  RECEIVE_PREFIX,
  TRANSFER_EVENT_TOPIC,
  updateDistributionAmount,
  WETH_DEPOSIT_EVENT_TOPIC,
  WETH_WITHDRAWAL_EVENT_TOPIC,
  ZERO,
  ZERO_ADDRESS,
  createAccount,
  updateAccount,
  AccountType,
  addContractWithdrawals,
  addContractEarnings,
  encodeDataJSON,
} from './helpers'

const CREATE_PASS_THROUGH_WALLET_EVENT_PREFIX = 'cptwe'
const UPDATE_PASS_THROUGH_ACCOUNT_EVENT_PREFIX = 'uptae'
const PASS_THROUGH_FUNDS_EVENT_PREFIX = 'ptfe'
const OWNER_SWAP_DIVERSIFIER_FUNDS_EVENT_PREFIX = 'osdfe'

const DIVERSIFIER_FACTORY_ADDRESS = '0x78791997483f25217F4C3FE2a568Fe3eFaf77884'

export function handleCreatePassThroughWallet(
  event: CreatePassThroughWallet,
): void {
  let passThroughWalletId = event.params.passThroughWallet.toHexString()

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  createTransactionIfMissing(txHash)
  let logIdx = event.logIndex

  createAccount(
    passThroughWalletId,
    AccountType.passThroughWallet,
    blockNumber,
    timestamp,
  )
  let passThroughWallet = new PassThroughWallet(passThroughWalletId)
  passThroughWallet.account = passThroughWalletId

  let owner = event.params.params[0].toAddress().toHexString()
  let paused = event.params.params[1].toBoolean()
  let passThroughAccount = event.params.params[2].toAddress().toHexString()

  createAccount(owner, AccountType.user, blockNumber, timestamp)
  createAccount(passThroughAccount, AccountType.user, blockNumber, timestamp)

  passThroughWallet.owner = owner
  passThroughWallet.paused = paused
  passThroughWallet.passThroughAccount = passThroughAccount

  passThroughWallet.save()
  PassThroughWalletTemplate.create(event.params.passThroughWallet)

  // Save event
  let createPassThroughWalletEventId = createJointId([
    CREATE_PASS_THROUGH_WALLET_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let createPassThroughWalletEvent = new AccountEventActualType(
    createPassThroughWalletEventId,
  )
  createPassThroughWalletEvent.eventType = 'createPassThroughWalletEvent'
  createPassThroughWalletEvent.accountType = 'passThroughWallet'
  createPassThroughWalletEvent.timestamp = timestamp
  createPassThroughWalletEvent.transaction = txHash
  createPassThroughWalletEvent.logIndex = logIdx
  createPassThroughWalletEvent.account = passThroughWalletId

  let data = new Map<string, string>()
  data.set('passThroughAccount', passThroughAccount)
  createPassThroughWalletEvent.data = encodeDataJSON(data)

  createPassThroughWalletEvent.save()
}

export function handleSetPassThrough(event: SetPassThrough): void {
  let passThroughWalletId = event.address.toHexString()

  let passThroughWallet = getPassThroughWallet(passThroughWalletId)

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  createTransactionIfMissing(txHash)
  let logIdx = event.logIndex

  updateAccount(passThroughWalletId, blockNumber, timestamp)

  let newPassThrough = event.params.passThrough.toHexString()
  createAccount(newPassThrough, AccountType.user, blockNumber, timestamp)

  let oldPassThrough = passThroughWallet.passThroughAccount
  passThroughWallet.passThroughAccount = newPassThrough
  passThroughWallet.save()

  // Need to update parentEntityTypes for downstream if this is
  // the diversifier factory updating the pass through.
  if (
    passThroughWallet.owner.toLowerCase() ==
      DIVERSIFIER_FACTORY_ADDRESS.toLowerCase() &&
    oldPassThrough == ZERO_ADDRESS
  ) {
    let split = getSplit(passThroughWallet.passThroughAccount)

    split.parentEntityType = 'diversifier'
    split.save()

    let recipients = split.recipients.load()
    for (let i: i32 = 0; i < recipients.length; i++) {
      let recipient = recipients[i]
      let swapper = Swapper.load(recipient.account) // TODO: check for other account types?
      if (swapper) {
        swapper.parentEntityType = 'diversifier'
        swapper.save()
      }
    }
  }

  // Save event
  let updatePassThroughAccountEventId = createJointId([
    UPDATE_PASS_THROUGH_ACCOUNT_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let updatePassThroughAccountEvent = new AccountEventActualType(
    updatePassThroughAccountEventId,
  )
  updatePassThroughAccountEvent.eventType = 'updatePassThroughAccountEvent'
  updatePassThroughAccountEvent.accountType = 'passThroughWallet'
  updatePassThroughAccountEvent.timestamp = timestamp
  updatePassThroughAccountEvent.transaction = txHash
  updatePassThroughAccountEvent.logIndex = logIdx
  updatePassThroughAccountEvent.account = passThroughWalletId

  let data = new Map<string, string>()
  data.set('oldPassThroughAccount', oldPassThrough)
  data.set('newPassThroughAccount', newPassThrough)
  updatePassThroughAccountEvent.data = encodeDataJSON(data)

  updatePassThroughAccountEvent.save()
}

export function handleSetPaused(event: SetPaused): void {
  let passThroughWalletId = event.address.toHexString()

  let passThroughWallet = getPassThroughWallet(passThroughWalletId)

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp
  // let txHash = event.transaction.hash.toHexString();
  // createTransactionIfMissing(txHash);
  // let logIdx = event.logIndex;

  updateAccount(passThroughWalletId, blockNumber, timestamp)

  passThroughWallet.paused = event.params.paused
  passThroughWallet.save()

  // Save event?
}

export function handleOwnershipTransferred(event: OwnershipTransferred): void {
  let passThroughWalletId = event.address.toHexString()

  let passThroughWallet = getPassThroughWallet(passThroughWalletId)

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp
  // let txHash = event.transaction.hash.toHexString();
  // createTransactionIfMissing(txHash);
  // let logIdx = event.logIndex;

  updateAccount(passThroughWalletId, blockNumber, timestamp)

  let newOwner = event.params.newOwner.toHexString()
  createAccount(newOwner, AccountType.user, blockNumber, timestamp)
  passThroughWallet.owner = newOwner
  passThroughWallet.save()

  // Save event?
}

export function handleExecCalls(event: ExecCalls): void {
  let passThroughWalletId = event.address.toHexString()

  let passThroughWallet = getPassThroughWallet(passThroughWalletId)

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp

  updateAccount(passThroughWalletId, blockNumber, timestamp)

  handleOwnerSwap(passThroughWallet, event)

  passThroughWallet.save()
}

export function handlePassThrough(event: PassThrough): void {
  let passThroughWalletId = event.address.toHexString()

  let passThroughWallet = getPassThroughWallet(passThroughWalletId)

  let blockNumber = event.block.number.toI32()
  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  createTransactionIfMissing(txHash)
  let logIdx = event.logIndex

  updateAccount(passThroughWalletId, blockNumber, timestamp)

  let tokenIds = event.params.tokens
  let amounts = event.params.amounts
  for (let i: i32 = 0; i < tokenIds.length; i++) {
    let tokenId = tokenIds[i].toHexString()
    let amount = amounts[i]

    saveToken(tokenId)

    updateDistributionAmount(passThroughWalletId, tokenId, amount)
  }

  passThroughWallet.save()

  // Save event
  let passThroughFundsEventId = createJointId([
    PASS_THROUGH_FUNDS_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let passThroughFundsEvent = new AccountEventActualType(
    passThroughFundsEventId,
  )
  passThroughFundsEvent.eventType = 'passThroughFundsEvent'
  passThroughFundsEvent.accountType = 'passThroughWallet'
  passThroughFundsEvent.timestamp = timestamp
  passThroughFundsEvent.transaction = txHash
  passThroughFundsEvent.logIndex = logIdx
  passThroughFundsEvent.account = passThroughWalletId
  passThroughFundsEvent.data = ''
  passThroughFundsEvent.save()

  for (let i: i32 = 0; i < tokenIds.length; i++) {
    let tokenId = tokenIds[i].toHexString()
    let amount = amounts[i]
    let passThroughFundsBalanceId = createJointId([
      passThroughFundsEventId,
      tokenId,
    ])
    let passThroughFundsBalance = new PassThroughFundsBalance(
      passThroughFundsBalanceId,
    )
    passThroughFundsBalance.token = tokenId
    passThroughFundsBalance.amount = amount
    passThroughFundsBalance.passThroughFundsEvent = passThroughFundsEventId
    passThroughFundsBalance.save()
  }

  let receivePassThroughFundsEventId = createJointId([
    RECEIVE_PREFIX,
    PASS_THROUGH_FUNDS_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let receivePassThroughFundsEvent = new AccountEventActualType(
    receivePassThroughFundsEventId,
  )
  receivePassThroughFundsEvent.eventType = 'receivePassThroughFundsEvent'
  receivePassThroughFundsEvent.accountType = 'user'
  receivePassThroughFundsEvent.timestamp = timestamp
  receivePassThroughFundsEvent.transaction = txHash
  receivePassThroughFundsEvent.logIndex = logIdx
  receivePassThroughFundsEvent.account = passThroughWallet.passThroughAccount
  receivePassThroughFundsEvent.upstreamAccount = passThroughWalletId
  receivePassThroughFundsEvent.upstreamEventId = passThroughFundsEventId
  receivePassThroughFundsEvent.data = ''
  receivePassThroughFundsEvent.save()
}

class EthTransferData {
  amount: BigInt
  beneficiary: string
}

function handleOwnerSwap(
  passThroughWallet: PassThroughWallet,
  event: ExecCalls,
): void {
  if (passThroughWallet.parentEntityType != 'diversifier') return

  let split = Split.load(passThroughWallet.passThroughAccount)
  if (!split) return
  let splitRecipients = split.recipients.load()

  let timestamp = event.block.timestamp
  let txHash = event.transaction.hash.toHexString()
  createTransactionIfMissing(txHash)
  let logIdx = event.logIndex

  let ethTransfers: EthTransferData[] = []
  let swapperBeneficiaries: string[] = []
  for (
    let recipientIndex: i32 = 0;
    recipientIndex < splitRecipients.length;
    recipientIndex++
  ) {
    let recipient = splitRecipients[recipientIndex]
    let swapper = Swapper.load(recipient.account)
    if (swapper) {
      swapperBeneficiaries.push(swapper.beneficiary)
    }
  }

  let calls = event.params.calls
  for (let callIndex: i32 = 0; callIndex < calls.length; callIndex++) {
    let toAddress = calls[callIndex].to.toHexString()
    let value = calls[callIndex].value

    for (
      let recipientIndex: i32 = 0;
      recipientIndex < splitRecipients.length;
      recipientIndex++
    ) {
      let recipient = splitRecipients[recipientIndex]
      let beneficiary = recipient.account

      let swapper = Swapper.load(recipient.account)
      if (swapper) {
        beneficiary = swapper.beneficiary
      }

      if (toAddress == beneficiary) {
        // Store direct eth transfers to beneficiary, will update swap balances at the end
        ethTransfers.push({
          amount: value,
          beneficiary: toAddress,
        })
        break
      }
    }
  }

  let receipt = event.receipt
  if (receipt) {
    let receiptLogs = receipt.logs
    let pendingInputToken = ''
    let pendingInputAmount = ZERO
    let pendingSwapperBeneficiaryIndex = 0
    let pendingOutputToken = ''
    let pendingOutputAmount = ZERO
    let pendingOutputBeneficiary = ''
    let ethToWethAmount = ZERO
    let ethToWethToken = ''

    for (let logIndex: i32 = 0; logIndex < receiptLogs.length; logIndex++) {
      let receiptLog = receiptLogs[logIndex]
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

        if (fromAddress == passThroughWallet.id) {
          pendingInputToken = token
          pendingInputAmount = amount

          for (
            let recipientIndex: i32 = 0;
            recipientIndex < splitRecipients.length;
            recipientIndex++
          ) {
            let recipient = splitRecipients[recipientIndex]
            let beneficiary = recipient.account

            let swapper = Swapper.load(recipient.account)
            if (swapper) beneficiary = swapper.beneficiary

            // Handle direct transfer from pass through wallet to recipient
            if (toAddress == beneficiary) {
              if (token == ethToWethToken && amount == ethToWethAmount) {
                // It's actually an eth --> weth trade, not weth --> weth
                updateSwapBalance(
                  passThroughWallet.id,
                  beneficiary,
                  ZERO_ADDRESS,
                  amount,
                  token,
                  amount,
                  timestamp,
                  txHash,
                  logIdx,
                )
                ethToWethAmount = ZERO
                ethToWethToken = ''
                break
              } else {
                updateSwapBalance(
                  passThroughWallet.id,
                  beneficiary,
                  pendingInputToken,
                  pendingInputAmount,
                  token,
                  amount,
                  timestamp,
                  txHash,
                  logIdx,
                )
                pendingInputToken = ''
                pendingInputAmount = ZERO
                break
              }
            }
          }

          if (pendingInputToken != '' && pendingOutputToken != '') {
            // It was not a direct transfer, and we have output data, so process the swap
            // with the current data
            updateSwapBalance(
              passThroughWallet.id,
              pendingOutputBeneficiary,
              pendingInputToken,
              pendingInputAmount,
              pendingOutputToken,
              pendingOutputAmount,
              timestamp,
              txHash,
              logIdx,
            )

            pendingInputToken = ''
            pendingInputAmount = ZERO
            pendingOutputToken = ''
            pendingOutputAmount = ZERO
            pendingOutputBeneficiary = ''
          }
        } else {
          for (
            let recipientIndex: i32 = 0;
            recipientIndex < splitRecipients.length;
            recipientIndex++
          ) {
            let recipient = splitRecipients[recipientIndex]
            let beneficiary = recipient.account

            let swapper = Swapper.load(recipient.account)
            if (swapper) beneficiary = swapper.beneficiary

            if (toAddress == beneficiary) {
              // We got the output data before the input data
              pendingOutputToken = token
              pendingOutputAmount = amount
              pendingOutputBeneficiary = toAddress

              // If the input data is stored, add the swap. Otherwise we got the output
              // data before the input data so just store the output data
              if (pendingInputToken != '') {
                updateSwapBalance(
                  passThroughWallet.id,
                  pendingOutputBeneficiary,
                  pendingInputToken,
                  pendingInputAmount,
                  pendingOutputToken,
                  pendingOutputAmount,
                  timestamp,
                  txHash,
                  logIdx,
                )

                pendingInputToken = ''
                pendingInputAmount = ZERO
                pendingOutputToken = ''
                pendingOutputAmount = ZERO
                pendingOutputBeneficiary = ''
              }

              break
            }
          }
        }
      } else if (topic0 == WETH_WITHDRAWAL_EVENT_TOPIC) {
        let token = receiptLog.address.toHexString()
        let withdrawer = getAddressHexFromBytes32(
          receiptLog.topics[1].toHexString(),
        )
        let amount = BigInt.fromUnsignedBytes(
          Bytes.fromUint8Array(receiptLog.data.reverse()),
        )

        if (withdrawer == passThroughWallet.id) {
          // We counted this as eth --> eth up above instead of weth --> eth. Add the correct
          // swap balance, and also remove from eth --> eth array.

          let beneficiary = ''
          for (
            let transfersIndex: i32 = ethTransfers.length - 1;
            transfersIndex >= 0;
            transfersIndex--
          ) {
            let ethTransferData = ethTransfers[transfersIndex]
            if (ethTransferData.amount == amount) {
              beneficiary = ethTransferData.beneficiary
              ethTransfers.splice(transfersIndex, 1)
              break
            }
          }

          if (beneficiary) {
            updateSwapBalance(
              passThroughWallet.id,
              beneficiary,
              token,
              amount,
              ZERO_ADDRESS,
              amount,
              timestamp,
              txHash,
              logIdx,
            )
          }
        } else {
          // It was a swap with eth as the output. Need to assume the order of events
          // to guess the beneficiary.
          let beneficiary = swapperBeneficiaries[pendingSwapperBeneficiaryIndex]
          updateSwapBalance(
            passThroughWallet.id,
            beneficiary,
            pendingInputToken,
            pendingInputAmount,
            ZERO_ADDRESS,
            amount,
            timestamp,
            txHash,
            logIdx,
          )

          pendingInputToken = ''
          pendingInputAmount = ZERO

          pendingSwapperBeneficiaryIndex += 1
          if (pendingSwapperBeneficiaryIndex >= swapperBeneficiaries.length) {
            pendingSwapperBeneficiaryIndex = 0
          }
        }
      } else if (topic0 == WETH_DEPOSIT_EVENT_TOPIC) {
        let token = receiptLog.address.toHexString()
        let depositor = getAddressHexFromBytes32(
          receiptLog.topics[1].toHexString(),
        )
        let amount = BigInt.fromUnsignedBytes(
          Bytes.fromUint8Array(receiptLog.data.reverse()),
        )

        if (depositor == passThroughWallet.id) {
          // It's a eth --> weth trade. Will get processed in the transfer event handler
          // though as weth --> weth.
          ethToWethAmount = amount
          ethToWethToken = token
        } else if (pendingOutputToken != '') {
          updateSwapBalance(
            passThroughWallet.id,
            pendingOutputBeneficiary,
            ZERO_ADDRESS,
            amount,
            pendingOutputToken,
            pendingOutputAmount,
            timestamp,
            txHash,
            logIdx,
          )
          pendingOutputToken = ''
          pendingOutputAmount = ZERO
          pendingOutputBeneficiary = ''
        } else if (pendingInputToken == '') {
          // It's an eth --> ??? trade. Set the input data
          pendingInputToken = ZERO_ADDRESS
          pendingInputAmount = amount
        }
      }
    }
  }

  // Update swap balances for the eth --> eth transfers
  for (
    let transfersIndex: i32 = 0;
    transfersIndex < ethTransfers.length;
    transfersIndex++
  ) {
    let ethTransferData = ethTransfers[transfersIndex]
    updateSwapBalance(
      passThroughWallet.id,
      ethTransferData.beneficiary,
      ZERO_ADDRESS,
      ethTransferData.amount,
      ZERO_ADDRESS,
      ethTransferData.amount,
      timestamp,
      txHash,
      logIdx,
    )
  }
}

function updateSwapBalance(
  passThroughWalletId: string,
  recipient: string,
  inputTokenId: string,
  inputAmount: BigInt,
  outputTokenId: string,
  outputAmount: BigInt,
  timestamp: BigInt,
  txHash: string,
  logIdx: BigInt,
): void {
  let swapBalanceId = createJointId([passThroughWalletId, inputTokenId])
  let swapBalance = PassThroughWalletSwapBalance.load(swapBalanceId)
  if (!swapBalance) {
    swapBalance = new PassThroughWalletSwapBalance(swapBalanceId)
    swapBalance.passThroughWallet = passThroughWalletId
    swapBalance.inputToken = inputTokenId
    swapBalance.inputAmount = ZERO
  }
  swapBalance.inputAmount += inputAmount
  swapBalance.save()

  let swapBalanceOutputId = createJointId([swapBalanceId, outputTokenId])
  let swapBalanceOutput =
    PassThroughWalletSwapBalanceOutput.load(swapBalanceOutputId)
  if (!swapBalanceOutput) {
    swapBalanceOutput = new PassThroughWalletSwapBalanceOutput(
      swapBalanceOutputId,
    )
    swapBalanceOutput.passThroughWalletSwapBalance = swapBalanceId
    swapBalanceOutput.token = outputTokenId
    swapBalanceOutput.amount = ZERO
  }
  swapBalanceOutput.amount += outputAmount
  swapBalanceOutput.save()

  addContractWithdrawals(
    passThroughWalletId,
    recipient,
    outputTokenId,
    outputAmount,
  )

  addContractEarnings(
    passThroughWalletId,
    recipient,
    outputTokenId,
    outputAmount,
  )

  // Save events
  let ownerSwapDiversifierFundsEventId = createJointId([
    OWNER_SWAP_DIVERSIFIER_FUNDS_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let ownerSwapDiversifierFundsEvent = AccountEventActualType.load(
    ownerSwapDiversifierFundsEventId,
  )
  if (!ownerSwapDiversifierFundsEvent) {
    ownerSwapDiversifierFundsEvent = new AccountEventActualType(
      ownerSwapDiversifierFundsEventId,
    )
    ownerSwapDiversifierFundsEvent.eventType = 'ownerSwapDiversifierFundsEvent'
    ownerSwapDiversifierFundsEvent.accountType = 'passThroughWallet'
    ownerSwapDiversifierFundsEvent.timestamp = timestamp
    ownerSwapDiversifierFundsEvent.transaction = txHash
    ownerSwapDiversifierFundsEvent.logIndex = logIdx
    ownerSwapDiversifierFundsEvent.account = passThroughWalletId
    ownerSwapDiversifierFundsEvent.data = ''
    ownerSwapDiversifierFundsEvent.save()
  }

  let swapDiversifierFundsBalanceId = createJointId([
    ownerSwapDiversifierFundsEventId,
    recipient,
    inputTokenId,
    outputTokenId,
  ])
  let swapDiversifierFundsBalance = SwapDiversifierFundsBalance.load(
    swapDiversifierFundsBalanceId,
  )
  if (!swapDiversifierFundsBalance) {
    swapDiversifierFundsBalance = new SwapDiversifierFundsBalance(
      swapDiversifierFundsBalanceId,
    )
    swapDiversifierFundsBalance.inputToken = inputTokenId
    swapDiversifierFundsBalance.outputToken = outputTokenId
    swapDiversifierFundsBalance.inputAmount = ZERO
    swapDiversifierFundsBalance.outputAmount = ZERO
    swapDiversifierFundsBalance.ownerSwapDiversifierFundsEvent =
      ownerSwapDiversifierFundsEventId
  }
  swapDiversifierFundsBalance.inputAmount += inputAmount
  swapDiversifierFundsBalance.outputAmount += outputAmount
  swapDiversifierFundsBalance.save()

  let receiveOwnerSwappedDiversifierFundsEventId = createJointId([
    RECEIVE_PREFIX,
    swapDiversifierFundsBalanceId,
  ])
  let receiveOwnerSwappedDiversifierFundsEvent = AccountEventActualType.load(
    receiveOwnerSwappedDiversifierFundsEventId,
  )
  if (!receiveOwnerSwappedDiversifierFundsEvent) {
    receiveOwnerSwappedDiversifierFundsEvent = new AccountEventActualType(
      receiveOwnerSwappedDiversifierFundsEventId,
    )
    receiveOwnerSwappedDiversifierFundsEvent.eventType =
      'receiveOwnerSwappedDiversifierFundsEvent'
    receiveOwnerSwappedDiversifierFundsEvent.accountType = 'user'
    receiveOwnerSwappedDiversifierFundsEvent.timestamp = timestamp
    receiveOwnerSwappedDiversifierFundsEvent.logIndex = logIdx
    receiveOwnerSwappedDiversifierFundsEvent.account = recipient
    receiveOwnerSwappedDiversifierFundsEvent.upstreamAccount =
      passThroughWalletId

    let data = new Map<string, string>()
    data.set('swapDiversifierFundsBalance', swapDiversifierFundsBalanceId)
    receiveOwnerSwappedDiversifierFundsEvent.data = encodeDataJSON(data)

    receiveOwnerSwappedDiversifierFundsEvent.save()
  }
}
