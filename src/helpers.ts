import { BigInt, Address, log } from '@graphprotocol/graph-ts'
import {
  Split,
  Token,
  Transaction,
  WaterfallModule,
  VestingModule,
  LiquidSplit,
  Swapper,
  PassThroughWallet,
  TokenDistribution,
  Account,
  BasicContract,
  ContractAccountBalance,
  ContractAccountEarnings,
  ContractAccountWithdrawals,
  ContractAccountDeposits,
  AccountEvent,
} from '../generated/schema'
import { ERC20 } from '../generated/SplitMain/ERC20'
import { JSONEncoder, JSON } from 'assemblyscript-json'

export const PERCENTAGE_SCALE = BigInt.fromI64(1e6 as i64)
export const ZERO = BigInt.fromI32(0)
export const ONE = BigInt.fromI32(1)
export const TWO = BigInt.fromI32(2)

export const ZERO_ADDRESS = Address.zero().toHexString()
export const ONE_ADDRESS = '0x0000000000000000000000000000000000000001'

export const SET_SPLIT_EVENT_PREFIX = 'sse'
export const ADDED_PREFIX = 'add'
export const REMOVED_PREFIX = 'rem'
export const RECEIVE_PREFIX = 'rec'
export const DISTRIBUTE_PREFIX = 'd'
export const DISTRIBUTION_EVENT_PREFIX = 'de'
export const TOKEN_PREFIX = 't'
export const WITHDRAWAL_EVENT_PREFIX = 'we'
export const TOKEN_DISTRIBUTION_BALANCE_PREFIX = 'd'
export const CONTROL_TRANSFER_EVENT_PREFIX = 'ct'
export const FROM_USER_PREFIX = 'fu'
export const TO_USER_PREFIX = 'tu'
export const ID_SEPARATOR = '-'
export const CONTRACT_ACCOUNT_BALANCE_PREFIX = 'b'
export const CONTRACT_ACCOUNT_EARNINGS_PREFIX = 'e'
export const CONTRACT_ACCOUNT_WITHDRAW_PREFIX = 'w'
export const CONTRACT_ACCOUNT_DEPOSIT_PREFIX = 'd'

export const TRANSFER_EVENT_TOPIC =
  '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'
export const WETH_DEPOSIT_EVENT_TOPIC =
  '0xe1fffcc4923d04b559f4d29a8bfc6cda04eb5b0d3c460751c2402c5c5cc9109c'
export const WETH_WITHDRAWAL_EVENT_TOPIC =
  '0x7fcf532c15f0a6db0bd6d0e038bea71d30d808c7d98cb3bf7268a95bf5081b65'

export enum MathOP {
  ADD,
  SUB,
}

export function createJointId(args: Array<string>): string {
  return args.join(ID_SEPARATOR)
}

function updateTokenBalanceForSplitRecipients(
  contract: string,
  splitId: string,
  accountId: string,
  tokenId: string,
  amount: BigInt,
  isDistributorIncentive: boolean,
): void {
  let id = createJointId([
    CONTRACT_ACCOUNT_BALANCE_PREFIX,
    contract,
    tokenId,
    accountId,
  ])
  let balance = ContractAccountBalance.load(id)
  if (!balance) {
    balance = new ContractAccountBalance(id)
    balance.account = accountId
    balance.token = tokenId
    balance.amount = ZERO
    balance.contract = contract
  }
  balance.amount = balance.amount.plus(amount)
  balance.save()

  if (isDistributorIncentive) return

  if (amount.gt(BigInt.fromI32(0)))
    addContractEarnings(splitId, accountId, tokenId, amount)

  if (amount.lt(BigInt.fromI32(0)))
    addContractWithdrawals(contract, accountId, tokenId, amount)
}

export function updateContractTokenBalance(
  contract: string,
  accountId: string,
  tokenId: string,
  amount: BigInt,
  mathOP: MathOP,
): void {
  if (amount.lt(new BigInt(0))) throw new RangeError('Amount less than zero')
  let id = createJointId([
    CONTRACT_ACCOUNT_BALANCE_PREFIX,
    contract,
    tokenId,
    accountId,
  ])
  let balance = ContractAccountBalance.load(id)
  if (!balance) {
    balance = new ContractAccountBalance(id)
    balance.account = accountId
    balance.token = tokenId
    balance.amount = ZERO
    balance.contract = contract
  }
  if (mathOP === MathOP.ADD) balance.amount = balance.amount.plus(amount)
  else if (mathOP === MathOP.SUB) balance.amount = balance.amount.minus(amount)
  else throw new TypeError('Invalid math operation')
  balance.save()
}

export function setContractTokenBalance(
  contract: string,
  accountId: string,
  tokenId: string,
  amount: BigInt,
): void {
  let id = createJointId([
    CONTRACT_ACCOUNT_BALANCE_PREFIX,
    contract,
    tokenId,
    accountId,
  ])
  let balance = ContractAccountBalance.load(id)
  if (!balance) {
    balance = new ContractAccountBalance(id)
    balance.account = accountId
    balance.token = tokenId
    balance.amount = amount
    balance.contract = contract
  }
  balance.amount = amount
  balance.save()
}

export function addContractEarnings(
  contract: string,
  accountId: string,
  tokenId: string,
  amount: BigInt,
): void {
  let id = createJointId([
    CONTRACT_ACCOUNT_EARNINGS_PREFIX,
    contract,
    tokenId,
    accountId,
  ])
  let balance = ContractAccountEarnings.load(id)
  if (!balance) {
    balance = new ContractAccountEarnings(id)
    balance.account = accountId
    balance.token = tokenId
    balance.amount = ZERO
    balance.contract = contract
  }
  balance.amount = balance.amount.plus(amount)
  balance.save()
}

export function addContractWithdrawals(
  contract: string,
  accountId: string,
  tokenId: string,
  amount: BigInt,
): void {
  let id = createJointId([
    CONTRACT_ACCOUNT_WITHDRAW_PREFIX,
    contract,
    tokenId,
    accountId,
  ])
  let balance = ContractAccountWithdrawals.load(id)
  if (!balance) {
    balance = new ContractAccountWithdrawals(id)
    balance.account = accountId
    balance.token = tokenId
    balance.amount = ZERO
    balance.contract = contract
  }
  balance.amount = balance.amount.plus(amount)
  balance.save()
}

export function addContractDeposits(
  contract: string,
  accountId: string,
  tokenId: string,
  amount: BigInt,
): void {
  let id = createJointId([
    CONTRACT_ACCOUNT_DEPOSIT_PREFIX,
    contract,
    tokenId,
    accountId,
  ])
  let balance = ContractAccountDeposits.load(id)
  if (!balance) {
    balance = new ContractAccountDeposits(id)
    balance.account = accountId
    balance.token = tokenId
    balance.amount = ZERO
    balance.contract = contract
  }
  balance.amount = balance.amount.plus(amount)
  balance.save()
}

export function saveSetSplitEvent(
  timestamp: BigInt,
  txHash: string,
  logIdx: BigInt,
  splitId: string,
  type: string,
): void {
  let tx = createTransactionIfMissing(txHash)

  let setSplitEvents = tx.setSplitEvents
  if (!setSplitEvents) setSplitEvents = new Array<string>()

  let setSplitEventId = createJointId([
    SET_SPLIT_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let setEvent = new AccountEvent(setSplitEventId)
  setEvent.eventType = 'setSplitEvent'
  setEvent.timestamp = timestamp
  setEvent.account = splitId
  setEvent.logIndex = logIdx
  setEvent.transaction = txHash

  let data = new Map<string, string>()
  data.set('type', type)
  setEvent.data = encodeDataJSON(data)

  setEvent.save()
  setSplitEvents.push(setSplitEventId)

  tx.setSplitEvents = setSplitEvents
  tx.save()
}

export function saveSplitRecipientAddedEvent(
  timestamp: BigInt,
  txHash: string,
  logIdx: BigInt,
  splitId: string,
  accountId: string,
  idx: BigInt,
  ownership: BigInt,
  totalAllocation: BigInt,
): void {
  let setSplitEventId = createJointId([
    SET_SPLIT_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])

  let recipientAddedEventId = createJointId([
    ADDED_PREFIX,
    setSplitEventId,
    accountId,
    idx.toString(),
  ])
  let recipientAddedEvent = new AccountEvent(recipientAddedEventId)
  recipientAddedEvent.eventType = 'recipientAddedEvent'
  recipientAddedEvent.timestamp = timestamp
  recipientAddedEvent.account = accountId
  recipientAddedEvent.logIndex = logIdx
  recipientAddedEvent.transaction = txHash
  recipientAddedEvent.upstreamAccount = splitId
  recipientAddedEvent.upstreamEventId = setSplitEventId

  let data = new Map<string, string>()
  data.set('ownership', ownership.toString())
  data.set('totalAllocation', totalAllocation.toString())
  data.set('idx', idx.toString())
  recipientAddedEvent.data = encodeDataJSON(data)

  recipientAddedEvent.save()
}

export function saveSplitRecipientRemovedEvent(
  timestamp: BigInt,
  txHash: string,
  logIdx: BigInt,
  splitId: string,
  accountId: string,
  idx: BigInt,
): void {
  let setSplitEventId = createJointId([
    SET_SPLIT_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])

  let recipientRemovedEventId = createJointId([
    REMOVED_PREFIX,
    setSplitEventId,
    accountId,
    idx.toString(),
  ])
  let recipientRemovedEvent = new AccountEvent(recipientRemovedEventId)
  recipientRemovedEvent.eventType = 'recipientRemovedEvent'
  recipientRemovedEvent.timestamp = timestamp
  recipientRemovedEvent.account = accountId
  recipientRemovedEvent.logIndex = logIdx
  recipientRemovedEvent.transaction = txHash
  recipientRemovedEvent.upstreamAccount = splitId
  recipientRemovedEvent.upstreamEventId = setSplitEventId

  let data = new Map<string, string>()
  data.set('idx', idx.toString())
  recipientRemovedEvent.data = encodeDataJSON(data)

  recipientRemovedEvent.save()
}

export function getAccountIdForSplitEvents(splitId: string): string {
  // If the split is downstream of a liquid split, save the distribution event
  // on the liquid split
  let split = getSplit(splitId)

  if (split.controller != ZERO_ADDRESS) {
    let liquidSplit = LiquidSplit.load(split.controller)
    if (liquidSplit) {
      return split.controller
    }
  }

  return splitId
}

export function saveDistributeEvent(
  timestamp: BigInt,
  txHash: string,
  logIdx: BigInt,
  splitId: string,
  tokenId: string,
  amount: BigInt,
  distributorAddress: string,
): string {
  let tx = createTransactionIfMissing(txHash)

  let distEvents = tx.distributionEvents
  if (!distEvents) distEvents = new Array<string>()

  // Handle regular split vs liquid split. On mainnet the split is created by a
  // call handler, and call handlers run after event handlers in the same tx, so
  // a split created and distributed in one tx doesn't exist yet. Save the event
  // on the split itself in that case.
  let accountId = splitId
  if (Split.load(splitId)) accountId = getAccountIdForSplitEvents(splitId)

  let distEventId = createJointId([
    DISTRIBUTION_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let distEvent = new AccountEvent(distEventId)
  distEvent.eventType = 'distributionEvent'
  distEvent.timestamp = timestamp
  distEvent.account = accountId
  distEvent.logIndex = logIdx
  distEvent.transaction = txHash
  distEvent.upstreamAccount = splitId

  let data = new Map<string, string>()
  data.set('token', tokenId)
  data.set('amount', amount.toString())
  data.set('distributor', distributorAddress)
  distEvent.data = encodeDataJSON(data)

  distEvent.save()
  distEvents.push(distEventId)

  tx.distributionEvents = distEvents
  tx.save()

  return accountId
}

export function distributeSplit(
  splitMain: string,
  timestamp: BigInt,
  txHash: string,
  logIdx: BigInt,
  splitId: string,
  tokenId: string,
  amount: BigInt,
  distributorAddress: Address,
  blockNumber: i32,
): void {
  let split = getSplit(splitId)

  saveToken(tokenId)

  let distributionEventId = createJointId([
    DISTRIBUTION_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])

  setContractTokenBalance(splitMain, splitId, tokenId, BigInt.fromI32(1))
  addContractWithdrawals(splitMain, splitId, tokenId, amount)
  updateDistributionAmount(splitId, tokenId, amount)

  updateAccount(splitId, blockNumber, timestamp)

  // doesn't know msg.sender; only affects advance users distributing from contracts
  // assuming they don't explicitly use distributorFee to repoint the proceeds elsewhere;
  // likely very rare & can fix accounting on withdrawal anyway)
  let distributorFee = split.distributorFee
  if (distributorFee != ZERO) {
    let distributorAmount = amount.times(distributorFee).div(PERCENTAGE_SCALE)
    amount = amount.minus(distributorAmount)

    // if address is zero, dont give to any account (don't know msg.sender)
    if (distributorAddress != Address.zero()) {
      let distributorAddressString = distributorAddress.toHexString()

      // 'Create' the user in case they don't exist yet
      createAccount(
        distributorAddressString,
        AccountType.user,
        blockNumber,
        timestamp,
      )

      updateTokenBalanceForSplitRecipients(
        splitMain,
        splitId,
        distributorAddressString,
        tokenId,
        distributorAmount,
        true,
      )

      saveDistributeDistributionEvent(
        timestamp,
        txHash,
        logIdx,
        splitId,
        distributorAddressString,
        tokenId,
        distributorAmount,
        distributionEventId,
      )
    }
  }

  let recipients = split.recipients.load()
  for (let i: i32 = 0; i < recipients.length; i++) {
    let recipient = recipients[i]
    let ownership = recipient.ownership
    let recipientAmount = amount.times(ownership).div(PERCENTAGE_SCALE)

    updateTokenBalanceForSplitRecipients(
      splitMain,
      splitId,
      recipient.account,
      tokenId,
      recipientAmount,
      false,
    )

    saveReceiveDistributionEvent(
      timestamp,
      txHash,
      logIdx,
      splitId,
      recipient.account,
      tokenId,
      recipientAmount,
      distributionEventId,
    )
  }
}

export function saveDistributeDistributionEvent(
  timestamp: BigInt,
  txHash: string,
  logIdx: BigInt,
  splitId: string,
  accountId: string,
  tokenId: string,
  amount: BigInt,
  distributionEventId: string,
): void {
  let distributeDistributionEventId = createJointId([
    DISTRIBUTE_PREFIX,
    distributionEventId,
    accountId,
  ])

  let distributeDistributionEvent = new AccountEvent(
    distributeDistributionEventId,
  )
  distributeDistributionEvent.eventType = 'distributeDistributionEvent'
  distributeDistributionEvent.timestamp = timestamp
  distributeDistributionEvent.account = accountId
  distributeDistributionEvent.logIndex = logIdx
  distributeDistributionEvent.transaction = txHash
  distributeDistributionEvent.upstreamAccount = splitId
  distributeDistributionEvent.upstreamEventId = distributionEventId

  let data = new Map<string, string>()
  data.set('token', tokenId)
  data.set('amount', amount.toString())
  distributeDistributionEvent.data = encodeDataJSON(data)

  distributeDistributionEvent.save()
}

export function saveReceiveDistributionEvent(
  timestamp: BigInt,
  txHash: string,
  logIdx: BigInt,
  splitId: string,
  accountId: string,
  tokenId: string,
  amount: BigInt,
  distributionEventId: string,
): void {
  let receiveDistributionEventId = createJointId([
    RECEIVE_PREFIX,
    distributionEventId,
    accountId,
  ])
  let receiveDistributionEvent = new AccountEvent(receiveDistributionEventId)
  receiveDistributionEvent.eventType = 'receiveDistributionEvent'
  receiveDistributionEvent.timestamp = timestamp
  receiveDistributionEvent.account = accountId
  receiveDistributionEvent.logIndex = logIdx
  receiveDistributionEvent.transaction = txHash
  receiveDistributionEvent.upstreamAccount = splitId
  receiveDistributionEvent.upstreamEventId = distributionEventId

  let data = new Map<string, string>()
  data.set('token', tokenId)
  data.set('amount', amount.toString())
  receiveDistributionEvent.data = encodeDataJSON(data)

  receiveDistributionEvent.save()
}

export function saveWithdrawalEvent(
  timestamp: BigInt,
  txHash: string,
  logIdx: BigInt,
  accountId: string,
): string {
  let tx = createTransactionIfMissing(txHash)

  let withdrawEvents = tx.withdrawEvents
  if (!withdrawEvents) withdrawEvents = new Array<string>()

  let withdrawalEventId = createJointId([
    WITHDRAWAL_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
    accountId,
  ])

  let withdrawalEvent = new AccountEvent(withdrawalEventId)
  withdrawalEvent.eventType = 'withdrawalEvent'
  withdrawalEvent.timestamp = timestamp
  withdrawalEvent.account = accountId
  withdrawalEvent.logIndex = logIdx
  withdrawalEvent.transaction = txHash
  withdrawalEvent.save()

  withdrawEvents.push(withdrawalEventId)

  tx.withdrawEvents = withdrawEvents
  tx.save()

  return withdrawalEventId
}

export function saveControlTransferEvents(
  timestamp: BigInt,
  txHash: string,
  logIdx: BigInt,
  splitId: string,
  type: string,
  fromUserId: string,
  toUserId: string,
): void {
  createTransactionIfMissing(txHash)

  let controlTransferEventId = createJointId([
    CONTROL_TRANSFER_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let controlTransferEvent = new AccountEvent(controlTransferEventId)
  controlTransferEvent.eventType = 'controlTransferEvent'
  controlTransferEvent.timestamp = timestamp
  controlTransferEvent.account = splitId
  controlTransferEvent.logIndex = logIdx
  controlTransferEvent.transaction = txHash

  let data = new Map<string, string>()
  data.set('type', type)
  controlTransferEvent.data = encodeDataJSON(data)

  controlTransferEvent.save()

  let fromUserControlTransferEventId = createJointId([
    FROM_USER_PREFIX,
    controlTransferEventId,
    fromUserId,
  ])
  let fromUserControlTransferEvent = new AccountEvent(
    fromUserControlTransferEventId,
  )
  fromUserControlTransferEvent.eventType = 'fromUserControlTransferEvent'
  fromUserControlTransferEvent.timestamp = timestamp
  fromUserControlTransferEvent.account = fromUserId
  fromUserControlTransferEvent.logIndex = logIdx
  fromUserControlTransferEvent.transaction = txHash
  fromUserControlTransferEvent.upstreamAccount = splitId
  fromUserControlTransferEvent.upstreamEventId = controlTransferEventId
  fromUserControlTransferEvent.save()

  if (toUserId != Address.zero().toHexString()) {
    let toUserControlTransferEventId = createJointId([
      TO_USER_PREFIX,
      controlTransferEventId,
      toUserId,
    ])
    let toUserControlTransferEvent = new AccountEvent(
      toUserControlTransferEventId,
    )
    toUserControlTransferEvent.eventType = 'toUserControlTransferEvent'
    toUserControlTransferEvent.timestamp = timestamp
    toUserControlTransferEvent.account = toUserId
    toUserControlTransferEvent.logIndex = logIdx
    toUserControlTransferEvent.transaction = txHash
    toUserControlTransferEvent.upstreamAccount = splitId
    toUserControlTransferEvent.upstreamEventId = controlTransferEventId
    toUserControlTransferEvent.save()
  }
}

export function handleTokenWithdrawalEvent(
  withdrawalEventId: string,
  tokenId: string,
  amount: BigInt,
  timestamp: BigInt,
  txHash: string,
  logIdx: BigInt,
  accountId: string,
): void {
  let tokenWithdrawalEventId = createJointId([
    TOKEN_PREFIX,
    withdrawalEventId,
    tokenId,
  ])
  let tokenWithdrawalEvent = new AccountEvent(tokenWithdrawalEventId)
  tokenWithdrawalEvent.eventType = 'tokenWithdrawalEvent'
  tokenWithdrawalEvent.timestamp = timestamp
  tokenWithdrawalEvent.transaction = txHash
  tokenWithdrawalEvent.logIndex = logIdx
  tokenWithdrawalEvent.account = accountId
  tokenWithdrawalEvent.upstreamEventId = withdrawalEventId

  let data = new Map<string, string>()
  data.set('token', tokenId)
  data.set('amount', amount.toString())
  tokenWithdrawalEvent.data = encodeDataJSON(data)

  tokenWithdrawalEvent.save()
}

export function handleTokenWithdrawal(
  contract: string,
  accountId: string,
  tokenId: string,
  amount: BigInt,
  blockNumber: i32,
  timestamp: BigInt,
): void {
  addContractWithdrawals(contract, accountId, tokenId, amount)
  setContractTokenBalance(contract, accountId, tokenId, BigInt.fromI32(1))

  let account = Account.load(accountId)
  if (account && account.type == 'user') {
    updateAccount(accountId, blockNumber, timestamp)
  }
}

export function updateDistributionAmount(
  accountId: string,
  tokenId: string,
  amount: BigInt,
): void {
  let tokenBalanceId = createJointId([accountId, tokenId])

  let tokenDistributionId = createJointId([
    TOKEN_DISTRIBUTION_BALANCE_PREFIX,
    tokenBalanceId,
  ])
  let tokenDistribution = TokenDistribution.load(tokenDistributionId)
  if (!tokenDistribution) {
    tokenDistribution = new TokenDistribution(tokenDistributionId)
    tokenDistribution.account = accountId
    tokenDistribution.token = tokenId
    tokenDistribution.amount = ZERO
  }
  tokenDistribution.amount = tokenDistribution.amount.plus(amount)
  tokenDistribution.save()
}

export function getSplit(splitId: string): Split {
  let split = Split.load(splitId)
  if (!split) {
    throw new Error('Split must exist')
  }

  return split
}

export function getWaterfallModule(waterfallModuleId: string): WaterfallModule {
  let waterfall = WaterfallModule.load(waterfallModuleId)
  if (!waterfall) {
    throw new Error('Waterfall must exist')
  }

  return waterfall
}

export function getVestingModule(vestingModuleId: string): VestingModule {
  let vesting = VestingModule.load(vestingModuleId)
  if (!vesting) {
    throw new Error('Vesting must exist')
  }

  return vesting
}

export function getLiquidSplit(liquidSplitId: string): LiquidSplit {
  let liquidSplit = LiquidSplit.load(liquidSplitId)
  if (!liquidSplit) {
    throw new Error('Liquid split must exist')
  }

  return liquidSplit
}

export function getSwapper(swapperId: string): Swapper {
  let swapper = Swapper.load(swapperId)
  if (!swapper) {
    throw new Error('Swapper must exist')
  }

  return swapper
}

export function getPassThroughWallet(
  passThroughWalletId: string,
): PassThroughWallet {
  let passThroughWallet = PassThroughWallet.load(passThroughWalletId)
  if (!passThroughWallet) {
    throw new Error('Pass through wallet must exist')
  }

  return passThroughWallet
}

export function createTransactionIfMissing(txHash: string): Transaction {
  let tx = Transaction.load(txHash)
  if (!tx) {
    tx = new Transaction(txHash)
    tx.save()
  }
  return tx
}

// TODO: is there really nothing built-in for this??
export function getAddressHexFromBytes32(bytesAddress: string): string {
  let prefix = bytesAddress.slice(0, 2)
  let address = bytesAddress.slice(26)
  return prefix + address
}

export function getBigIntFromString(str: string, start: i32, end: i32): BigInt {
  let strSlice = str.slice(start, end)
  let value = parseInt(strSlice, 16)
  return BigInt.fromString(value.toString().slice(0, -2))
}

// Assemblyscript is pretty finicky with enums and types. The enum + string conversion
// function seems to be the best way to do this right now
export enum AccountType {
  user,
  split,
  splitV2,
  splitV2o1,
  splitV2o2,
  vesting,
  waterfall,
  liquidSplit,
  swapper,
  passThroughWallet,
}
function accountTypeToString(type: AccountType): string {
  if (type == AccountType.user) return 'user'
  if (type == AccountType.split) return 'split'
  if (type == AccountType.splitV2) return 'splitV2'
  if (type == AccountType.splitV2o1) return 'splitV2o1'
  if (type == AccountType.splitV2o2) return 'splitV2o2'
  if (type == AccountType.vesting) return 'vesting'
  if (type == AccountType.waterfall) return 'waterfall'
  if (type == AccountType.liquidSplit) return 'liquidSplit'
  if (type == AccountType.swapper) return 'swapper'
  if (type == AccountType.passThroughWallet) return 'passThroughWallet'
  throw new Error('Unknown type')
}

// TODO: anything custom for chaos liquid split?
export function createAccount(
  address: string,
  type: AccountType,
  blockNumber: i32,
  timestamp: BigInt,
): Account {
  let stringType = accountTypeToString(type)
  let account = Account.load(address)
  if (account) {
    // user entities are created in indexing if an address is encountered before a contract is created.
    // However, a contract may still be deployed to this address later via CREATE2. Therefore, we need
    // to support updating a user account to become a contract
    // user -> contract: ok, expected to happen. Update type
    // contract -> user: ok, expected to happen, but don't update type
    // contractA -> contractB: error, not expected to happen
    if (account.type != stringType && stringType != 'user') {
      if (account.type != 'user')
        throw new Error('Cannot convert contract to another contract')

      account.type = stringType
      account.latestBlock = blockNumber
      account.latestActivity = timestamp
      account.save()
    }

    return account
  }

  account = new Account(address)
  account.type = stringType
  account.createdBlock = blockNumber
  account.latestBlock = blockNumber
  account.latestActivity = timestamp

  account.save()

  return account
}

export function updateAccount(
  address: string,
  blockNumber: i32,
  timestamp: BigInt,
): Account {
  let account = Account.load(address) as Account
  if (blockNumber > account.latestBlock) {
    account.latestBlock = blockNumber
    account.latestActivity = timestamp
    account.save()
  }
  return account
}

export function createAndUpdateAccount(
  address: string,
  blockNumber: i32,
  timestamp: BigInt,
): Account {
  let account = Account.load(address)
  if (!account) {
    return createAccount(address, AccountType.user, blockNumber, timestamp)
  } else {
    return updateAccount(address, blockNumber, timestamp)
  }
}

export function saveToken(address: string): Token {
  let token = Token.load(address)
  if (!token) {
    token = new Token(address)

    let erc20Contract = ERC20.bind(Address.fromString(address))
    let symbolResult = erc20Contract.try_symbol()
    if (symbolResult.reverted) {
      log.warning('symbol reverted: %', [address])
    } else {
      let symbol = symbolResult.value
      token.symbol = symbol
    }

    let decimalsResult = erc20Contract.try_decimals()
    if (decimalsResult.reverted) {
      log.warning('decimals reverted: %', [address])
    } else {
      let decimals = decimalsResult.value
      token.decimals = decimals
    }

    token.save()
  }
  return token
}

export function getBasicContract(
  address: string,
  blockNumber: i32,
  timestamp: BigInt,
): BasicContract {
  let contract = BasicContract.load(address)
  if (!contract) {
    contract = new BasicContract(address)
    contract.account = createAndUpdateAccount(
      address,
      blockNumber,
      timestamp,
    ).id
  }

  contract.save()
  return contract
}

// Turns a Map<string, string> into a JSON string
export function encodeDataJSON(data: Map<string, string>): string {
  let encoder = new JSONEncoder()
  let keys = data.keys()
  encoder.pushObject(null) // opening curly brace
  for (let i: i32 = 0; i < keys.length; i++) {
    let key = keys[i]
    let value = data.get(key)
    if (value) {
      encoder.setString(key, value)
    }
  }
  encoder.popObject() // closing curly brace
  return encoder.toString()
}

export function parseDataJSON(data: string | null): JSON.Obj | null {
  if (!data) return null
  let jsonObj = JSON.parse(data)
  if (jsonObj.isObj) {
    return jsonObj as JSON.Obj
  } else {
    throw new Error('data is not a JSON object')
  }
}

export function getBigIntFromAccountEventData(
  event: AccountEvent,
  field: string,
): BigInt {
  let data = parseDataJSON(event.data)
  if (data == null) {
    throw new Error('data is null for account event')
  }
  let amount = data.getString(field)
  if (amount == null) {
    throw new Error(`${field} is null for account event`)
  }
  return BigInt.fromString(amount._str)
}
