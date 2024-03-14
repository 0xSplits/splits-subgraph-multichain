CREATE INDEX "split_recipients_chain_split" ON "split_recipients"("_gs_chain", "split");
CREATE INDEX "token_internal_balances_account_chain" ON "token_internal_balances"("account", "_gs_chain");
CREATE INDEX "token_withdrawals_account_chain" ON "token_withdrawals"("account", "_gs_chain");
CREATE INDEX "token_distributions_account_chain" ON "token_distributions"("account", "_gs_chain");
CREATE INDEX "contract_earnings_chain_account" ON "contract_earnings"("_gs_chain", "account");
CREATE INDEX "contract_earnings_internal_balances_chain_contract_earnings" ON "contract_earnings_internal_balances"("_gs_chain", "contract_earnings");
CREATE INDEX "contract_earnings_withdrawals_chain_contract_earnings" ON "contract_earnings_withdrawals"("_gs_chain", "contract_earnings");
