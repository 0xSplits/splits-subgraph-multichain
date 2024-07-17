CREATE INDEX "account_events_chain_account" ON "account_events"("_gs_chain", "account");
CREATE INDEX "account_events_event_type" ON "account_events"("event_type");
CREATE INDEX "account_events_event_type_upstream_event_id" ON "account_events"("event_type", "upstream_event_id");
CREATE INDEX "account_events_timestamp" ON "account_events"("timestamp");
CREATE INDEX "account_events_chain_id" ON "account_events"("_gs_chain", "id");