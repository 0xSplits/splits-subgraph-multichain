CREATE INDEX "contract_account_balances_account_chain" ON "contract_account_balances" ("account", "_gs_chain");

CREATE INDEX "contract_account_earnings_account_chain" ON "contract_account_earnings" ("account", "_gs_chain");

CREATE INDEX "contract_account_withdrawals_account_chain" ON "contract_account_withdrawals" ("account", "_gs_chain");