DO $$ DECLARE table_info RECORD;
BEGIN FOR table_info IN
SELECT
  DISTINCT c.table_name
FROM
  information_schema.columns c
  JOIN information_schema.columns c2 ON c.table_name = c2.table_name
  AND c2.column_name = '_gs_chain'
WHERE
  c.column_name = 'vid'
  AND c.table_schema = 'public' LOOP EXECUTE format(
    'UPDATE %I SET vid = 0 WHERE _gs_chain = %L',
    table_info.table_name, "<insert network name>"
  );
END LOOP;
END$$;
