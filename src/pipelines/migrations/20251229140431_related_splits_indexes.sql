CREATE INDEX "split_recipients_account_chain" ON "split_recipients" ("account", "_gs_chain");
CREATE INDEX "splits_controller_chain" ON "splits" ("controller", "_gs_chain");
CREATE INDEX "splits_new_potential_controller_chain" ON "splits" ("new_potential_controller", "_gs_chain");
