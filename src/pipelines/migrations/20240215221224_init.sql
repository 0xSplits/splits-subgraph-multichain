-- Create account indexes
CREATE UNIQUE INDEX "accounts_id_chain_key" ON "accounts"("id", "_gs_chain");
CREATE UNIQUE INDEX "splits_id_chain_key" ON "splits"("id", "_gs_chain");
CREATE UNIQUE INDEX "vesting_modules_id_chain_key" ON "vesting_modules"("id", "_gs_chain");
CREATE UNIQUE INDEX "waterfall_modules_id_chain_key" ON "waterfall_modules"("id", "_gs_chain");
CREATE UNIQUE INDEX "liquid_splits_id_chain_key" ON "liquid_splits"("id", "_gs_chain");
CREATE UNIQUE INDEX "swappers_id_chain_key" ON "swappers"("id", "_gs_chain");
CREATE UNIQUE INDEX "pass_through_wallets_id_chain_key" ON "pass_through_wallets"("id", "_gs_chain");


-- Create other indexes
CREATE UNIQUE INDEX "tokens_id_chain_key" ON "tokens"("id", "_gs_chain");
CREATE UNIQUE INDEX "transactions_id_chain_key" ON "transactions"("id", "_gs_chain");
