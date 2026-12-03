-- Row count of every app table, and the ledger's debits minus credits (must be 0).
-- Run on a source and its restored copy; the outputs must be identical.
SELECT table_name, (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text
FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1;
SELECT 'ledger_debits_minus_credits', coalesce(sum(debit) - sum(credit), 0)::text FROM journal_entry_lines;
