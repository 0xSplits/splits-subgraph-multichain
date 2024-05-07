CREATE INDEX "split_recipients_chain_split" ON "split_recipients" ("_gs_chain", "split");

CREATE INDEX "token_distributions_account_chain" ON "token_distributions" ("account", "_gs_chain");