import { BigInt, Address, log } from '@graphprotocol/graph-ts'
import {
  Split,
  Token,
  TokenInternalBalance,
  TokenWithdrawal,
  Transaction,
  SetSplitEvent,
  DistributionEvent,
  DistributeDistributionEvent,
  ControlTransferEvent,
  FromUserControlTransferEvent,
  ToUserControlTransferEvent,
  ReceiveDistributionEvent,
  RecipientAddedEvent,
  RecipientRemovedEvent,
  TokenWithdrawalEvent,
  WithdrawalEvent,
  WaterfallModule,
  VestingModule,
  LiquidSplit,
  Swapper,
  PassThroughWallet,
  TokenDistribution,
  ContractEarnings,
  ContractEarningsWithdrawal,
  ContractEarningsInternalBalance,
  Account,
} from '../generated/schema'
import { ERC20 } from '../generated/SplitMain/ERC20'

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
export const TOKEN_WITHDRAWAL_SPLIT_PREFIX = 'w-s'
export const TOKEN_WITHDRAWAL_USER_PREFIX = 'w-u'
export const TOKEN_WITHDRAWAL_WATERFALL_PREFIX = 'w-w'
export const TOKEN_INTERNAL_BALANCE_PREFIX = 'ib'
export const TOKEN_DISTRIBUTION_BALANCE_PREFIX = 'd'
export const CONTROL_TRANSFER_EVENT_PREFIX = 'ct'
export const FROM_USER_PREFIX = 'fu'
export const TO_USER_PREFIX = 'tu'
export const ID_SEPARATOR = '-'
export const CONTRACT_EARNINGS_PREFIX = 'ce'
export const CONTRACT_EARINGS_WITHDRAWAL_PREFIX = 'w'
export const CONTRACT_EARNINGS_INTERNAL_BALANCE_PREFIX = 'ib'

export const TRANSFER_EVENT_TOPIC =
  '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'
export const WETH_DEPOSIT_EVENT_TOPIC =
  '0xe1fffcc4923d04b559f4d29a8bfc6cda04eb5b0d3c460751c2402c5c5cc9109c'
export const WETH_WITHDRAWAL_EVENT_TOPIC =
  '0x7fcf532c15f0a6db0bd6d0e038bea71d30d808c7d98cb3bf7268a95bf5081b65'

export function createJointId(args: Array<string>): string {
  return args.join(ID_SEPARATOR)
}

function addInternalBalance(
  splitId: string,
  accountId: string,
  tokenId: string,
  amount: BigInt,
  isDistributorIncentive: boolean,
): void {
  let accountTokenInternalBalanceId = createJointId([
    TOKEN_INTERNAL_BALANCE_PREFIX,
    accountId,
    tokenId,
  ])
  let accountTokenInternalBalance = TokenInternalBalance.load(
    accountTokenInternalBalanceId,
  )
  if (!accountTokenInternalBalance) {
    accountTokenInternalBalance = new TokenInternalBalance(
      accountTokenInternalBalanceId,
    )
    accountTokenInternalBalance.account = accountId
    accountTokenInternalBalance.token = tokenId
    accountTokenInternalBalance.amount = ZERO
  }
  accountTokenInternalBalance.amount += amount
  accountTokenInternalBalance.save()

  // TODO: Not including distributor incentives for now. Need to decide if they'll be lumped into
  // contractEarnings or a separate distributionEarnings entity.
  if (isDistributorIncentive) return

  addContractEarnings(splitId, accountId, tokenId, amount)
}

export function addContractEarnings(
  splitId: string,
  accountId: string,
  tokenId: string,
  amount: BigInt,
): void {
  let contractEarningsId = saveContractEarnings(splitId, accountId).id
  let contractEarningsInternalBalanceId = createJointId([
    CONTRACT_EARNINGS_INTERNAL_BALANCE_PREFIX,
    contractEarningsId,
    tokenId,
  ])
  let contractEarningsInternalBalance = ContractEarningsInternalBalance.load(
    contractEarningsInternalBalanceId,
  )
  if (!contractEarningsInternalBalance) {
    contractEarningsInternalBalance = new ContractEarningsInternalBalance(
      contractEarningsInternalBalanceId,
    )
    contractEarningsInternalBalance.contractEarnings = contractEarningsId
    contractEarningsInternalBalance.token = tokenId
    contractEarningsInternalBalance.amount = ZERO
  }
  contractEarningsInternalBalance.amount += amount
  contractEarningsInternalBalance.save()
}

function saveContractEarnings(
  contractId: string,
  accountId: string,
): ContractEarnings {
  let contractEarningsId = createJointId([
    CONTRACT_EARNINGS_PREFIX,
    contractId,
    accountId,
  ])
  let contractEarnings = ContractEarnings.load(contractEarningsId)
  if (!contractEarnings) {
    contractEarnings = new ContractEarnings(contractEarningsId)
    contractEarnings.contract = contractId
    contractEarnings.account = accountId
    contractEarnings.save()
  }

  return contractEarnings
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
  let setEvent = new SetSplitEvent(setSplitEventId)
  setEvent.timestamp = timestamp
  setEvent.transaction = txHash
  setEvent.logIndex = logIdx
  setEvent.account = splitId
  setEvent.type = type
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
  let recipientAddedEvent = new RecipientAddedEvent(recipientAddedEventId)
  recipientAddedEvent.timestamp = timestamp
  recipientAddedEvent.account = accountId
  recipientAddedEvent.logIndex = logIdx
  recipientAddedEvent.setSplitEvent = setSplitEventId
  recipientAddedEvent.ownership = ownership
  recipientAddedEvent.idx = idx
  recipientAddedEvent.upstreamAccount = splitId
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
  let recipientRemovedEvent = new RecipientRemovedEvent(recipientRemovedEventId)
  recipientRemovedEvent.timestamp = timestamp
  recipientRemovedEvent.account = accountId
  recipientRemovedEvent.logIndex = logIdx
  recipientRemovedEvent.setSplitEvent = setSplitEventId
  recipientRemovedEvent.idx = idx
  recipientRemovedEvent.upstreamAccount = splitId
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
): string {
  let tx = createTransactionIfMissing(txHash)

  let distEvents = tx.distributionEvents
  if (!distEvents) distEvents = new Array<string>()

  // Handle regular split vs liquid split
  let accountId = getAccountIdForSplitEvents(splitId)

  let split = getSplit(splitId)

  let distEventId = createJointId([
    DISTRIBUTION_EVENT_PREFIX,
    txHash,
    logIdx.toString(),
  ])
  let distEvent = new DistributionEvent(distEventId)
  distEvent.timestamp = timestamp
  distEvent.transaction = txHash
  distEvent.logIndex = logIdx
  distEvent.account = accountId
  distEvent.amount = amount
  distEvent.token = tokenId
  distEvent.distributeDirection = split.distributeDirection
  distEvent.save()
  distEvents.push(distEventId)

  tx.distributionEvents = distEvents
  tx.save()

  return accountId
}

export function distributeSplit(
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

  updateWithdrawalAmount(splitId, splitId, tokenId, amount)
  updateDistributionAmount(splitId, tokenId, amount)

  let splitTokenBalanceId = createJointId([splitId, tokenId])
  let splitTokenInternalBalanceId = createJointId([
    TOKEN_INTERNAL_BALANCE_PREFIX,
    splitTokenBalanceId,
  ])
  let splitTokenInternalBalance = TokenInternalBalance.load(
    splitTokenInternalBalanceId,
  )
  if (splitTokenInternalBalance) {
    splitTokenInternalBalance.amount = ONE
    splitTokenInternalBalance.save()
  }

  updateAccount(splitId, blockNumber, timestamp)

  // doesn't know msg.sender; only affects advance users distributing from contracts
  // assuming they don't explicitly use distributorFee to repoint the proceeds elsewhere;
  // likely very rare & can fix accounting on withdrawal anyway)
  let distributorFee = split.distributorFee
  if (distributorFee != ZERO) {
    let distributorAmount = (amount * distributorFee) / PERCENTAGE_SCALE
    amount -= distributorAmount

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

      addInternalBalance(
        splitId,
        distributorAddressString,
        tokenId,
        distributorAmount,
        true,
      )

      let distributeDistributionEventId = createJointId([
        DISTRIBUTE_PREFIX,
        distributionEventId,
        distributorAddressString,
      ])
      let distributeDistributionEvent = new DistributeDistributionEvent(
        distributeDistributionEventId,
      )
      distributeDistributionEvent.timestamp = timestamp
      distributeDistributionEvent.account = distributorAddressString
      distributeDistributionEvent.logIndex = logIdx
      distributeDistributionEvent.token = tokenId
      distributeDistributionEvent.amount = distributorAmount
      distributeDistributionEvent.distributionEvent = distributionEventId
      distributeDistributionEvent.upstreamAccount = splitId
      distributeDistributionEvent.save()
    }
  }

  let recipients = split.recipients.load()
  for (let i: i32 = 0; i < recipients.length; i++) {
    let recipient = recipients[i]
    let ownership = recipient.ownership
    let recipientAmount = (amount * ownership) / PERCENTAGE_SCALE
    addInternalBalance(
      splitId,
      recipient.account,
      tokenId,
      recipientAmount,
      false,
    )

    let receiveDistributionEventId = createJointId([
      RECEIVE_PREFIX,
      distributionEventId,
      recipient.account,
    ])
    let receiveDistributionEvent = new ReceiveDistributionEvent(
      receiveDistributionEventId,
    )
    receiveDistributionEvent.timestamp = timestamp
    receiveDistributionEvent.account = recipient.account
    receiveDistributionEvent.logIndex = logIdx
    receiveDistributionEvent.token = tokenId
    receiveDistributionEvent.amount = recipientAmount
    receiveDistributionEvent.distributionEvent = distributionEventId
    receiveDistributionEvent.upstreamAccount = splitId
    receiveDistributionEvent.save()
  }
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
  let withdrawalEvent = new WithdrawalEvent(withdrawalEventId)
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
  let controlTransferEvent = new ControlTransferEvent(controlTransferEventId)
  controlTransferEvent.timestamp = timestamp
  controlTransferEvent.account = splitId
  controlTransferEvent.logIndex = logIdx
  controlTransferEvent.type = type
  controlTransferEvent.transaction = txHash
  controlTransferEvent.save()

  let fromUserControlTransferEventId = createJointId([
    FROM_USER_PREFIX,
    controlTransferEventId,
    fromUserId,
  ])
  let fromUserControlTransferEvent = new FromUserControlTransferEvent(
    fromUserControlTransferEventId,
  )
  fromUserControlTransferEvent.timestamp = timestamp
  fromUserControlTransferEvent.account = fromUserId
  fromUserControlTransferEvent.logIndex = logIdx
  fromUserControlTransferEvent.controlTransferEvent = controlTransferEventId
  fromUserControlTransferEvent.upstreamAccount = splitId
  fromUserControlTransferEvent.save()

  if (toUserId != Address.zero().toHexString()) {
    let toUserControlTransferEventId = createJointId([
      TO_USER_PREFIX,
      controlTransferEventId,
      toUserId,
    ])
    let toUserControlTransferEvent = new ToUserControlTransferEvent(
      toUserControlTransferEventId,
    )
    toUserControlTransferEvent.timestamp = timestamp
    toUserControlTransferEvent.account = toUserId
    toUserControlTransferEvent.logIndex = logIdx
    toUserControlTransferEvent.controlTransferEvent = controlTransferEventId
    toUserControlTransferEvent.upstreamAccount = splitId
    toUserControlTransferEvent.save()
  }
}

export function handleTokenWithdrawalEvent(
  withdrawalEventId: string,
  tokenId: string,
  amount: BigInt,
): void {
  let tokenWithdrawalEventId = createJointId([
    TOKEN_PREFIX,
    withdrawalEventId,
    tokenId,
  ])
  let tokenWithdrawalEvent = new TokenWithdrawalEvent(tokenWithdrawalEventId)
  tokenWithdrawalEvent.token = tokenId
  tokenWithdrawalEvent.amount = amount
  tokenWithdrawalEvent.withdrawalEvent = withdrawalEventId
  tokenWithdrawalEvent.save()
}

export function handleTokenWithdrawal(
  accountId: string,
  tokenId: string,
  amount: BigInt,
  blockNumber: i32,
  timestamp: BigInt,
): void {
  updateWithdrawalAmount(null, accountId, tokenId, amount)

  let tokenBalanceId = createJointId([accountId, tokenId])
  let tokenInternalBalanceId = createJointId([
    TOKEN_INTERNAL_BALANCE_PREFIX,
    tokenBalanceId,
  ])
  let tokenInternalBalance = TokenInternalBalance.load(tokenInternalBalanceId)
  if (!tokenInternalBalance) {
    tokenInternalBalance = new TokenInternalBalance(tokenInternalBalanceId)
    tokenInternalBalance.account = accountId
    tokenInternalBalance.token = tokenId
  }

  tokenInternalBalance.amount = ONE
  tokenInternalBalance.save()

  let account = Account.load(accountId)
  if (account && account.type == 'user') {
    updateAccount(accountId, blockNumber, timestamp)
  }
}

export function updateWithdrawalAmount(
  contractId: string | null,
  accountId: string,
  tokenId: string,
  amount: BigInt,
): void {
  // Create TokenWithdrawal if account is a user
  let account = Account.load(accountId) as Account
  if (account.type == 'user') {
    let tokenBalanceId = createJointId([accountId, tokenId])

    let tokenWithdrawalId = createJointId([
      TOKEN_WITHDRAWAL_USER_PREFIX,
      tokenBalanceId,
    ])
    let tokenWithdrawal = TokenWithdrawal.load(tokenWithdrawalId)
    if (!tokenWithdrawal) {
      tokenWithdrawal = new TokenWithdrawal(tokenWithdrawalId)
      tokenWithdrawal.account = accountId
      tokenWithdrawal.token = tokenId
      tokenWithdrawal.amount = ZERO
    }
    tokenWithdrawal.amount += amount
    tokenWithdrawal.save()
  }

  updateContractEarningsWithdrawal(contractId, accountId, tokenId, amount)
}

export function updateContractEarningsWithdrawal(
  contractId: string | null,
  accountId: string,
  tokenId: string,
  amount: BigInt,
): void {
  if (contractId && contractId != accountId) {
    // Funds were pushed directly to the recipient, did not go through split main
    let contractEarningsId = saveContractEarnings(contractId, accountId).id
    let contractEarningsWithdrawalId = createJointId([
      CONTRACT_EARINGS_WITHDRAWAL_PREFIX,
      contractEarningsId,
      tokenId,
    ])
    let contractEarningsWithdrawal = ContractEarningsWithdrawal.load(
      contractEarningsWithdrawalId,
    )
    if (!contractEarningsWithdrawal) {
      contractEarningsWithdrawal = new ContractEarningsWithdrawal(
        contractEarningsWithdrawalId,
      )
      contractEarningsWithdrawal.contractEarnings = contractEarningsId
      contractEarningsWithdrawal.token = tokenId
      contractEarningsWithdrawal.amount = ZERO
    }
    contractEarningsWithdrawal.amount += amount
    contractEarningsWithdrawal.save()
  } else if (contractId == accountId || !contractId) {
    // Funds were pushed throughs split main
    // contractId == accountId => split distribution, !contractId => split main withdrawal
    // Move contract earnings internal balances over to contract earnings withdrawals
    let contractEarningsArray = getContractEarnings(accountId)
    for (let i = 0; i < contractEarningsArray.length; i++) {
      let contractEarnings = contractEarningsArray[i]
      let contractEarningsInternalBalanceId = createJointId([
        CONTRACT_EARNINGS_INTERNAL_BALANCE_PREFIX,
        contractEarnings.id,
        tokenId,
      ])
      let contractEarningsInternalBalance =
        ContractEarningsInternalBalance.load(contractEarningsInternalBalanceId)
      if (contractEarningsInternalBalance) {
        if (contractEarningsInternalBalance.amount > ZERO) {
          let contractEarningsWithdrawalId = createJointId([
            CONTRACT_EARINGS_WITHDRAWAL_PREFIX,
            contractEarnings.id,
            tokenId,
          ])
          let contractEarningsWithdrawal = ContractEarningsWithdrawal.load(
            contractEarningsWithdrawalId,
          )
          if (!contractEarningsWithdrawal) {
            contractEarningsWithdrawal = new ContractEarningsWithdrawal(
              contractEarningsWithdrawalId,
            )
            contractEarningsWithdrawal.contractEarnings = contractEarnings.id
            contractEarningsWithdrawal.token = tokenId
            contractEarningsWithdrawal.amount = ZERO
          }
          contractEarningsWithdrawal.amount +=
            contractEarningsInternalBalance.amount
          contractEarningsWithdrawal.save()

          contractEarningsInternalBalance.amount = ZERO
          contractEarningsInternalBalance.save()
        }
      }
    }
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
  tokenDistribution.amount += amount
  tokenDistribution.save()
}

function getContractEarnings(accountId: string): ContractEarnings[] {
  const account = Account.load(accountId) as Account
  return account.contractEarnings.load()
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
  vesting,
  waterfall,
  liquidSplit,
  swapper,
  passThroughWallet,
}
function accountTypeToString(type: AccountType): string {
  if (type == AccountType.user) return 'user'
  if (type == AccountType.split) return 'split'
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
