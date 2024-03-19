CREATE INDEX "recipient_added_events_chain_set_split_event" ON "recipient_added_events"("_gs_chain", "set_split_event");
CREATE INDEX "receive_distribution_events_chain_distribution_event" ON "receive_distribution_events"("_gs_chain", "distribution_event");
CREATE INDEX "distribute_distribution_events_chain_distribution_event" ON "distribute_distribution_events"("_gs_chain", "distribution_event");