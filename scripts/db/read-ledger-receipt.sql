BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '10s';
SET LOCAL lock_timeout = '2s';
SET LOCAL search_path = pg_catalog;

WITH catalog AS (
  SELECT jsonb_build_array('column', n.nspname, c.relname, a.attname,
    format_type(a.atttypid, a.atttypmod), a.attnotnull, a.attidentity,
    pg_get_expr(d.adbin, d.adrelid)) AS item
  FROM pg_attribute a
  JOIN pg_class c ON c.oid = a.attrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND c.relname <> '_prisma_migrations'
    AND a.attnum > 0 AND NOT a.attisdropped
  UNION ALL
  SELECT jsonb_build_array('constraint', c.relname, k.conname, k.convalidated, pg_get_constraintdef(k.oid))
  FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname <> '_prisma_migrations'
  UNION ALL
  SELECT jsonb_build_array('index', c.relname, i.indisvalid, pg_get_indexdef(i.indexrelid))
  FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname <> '_prisma_migrations'
  UNION ALL
  SELECT jsonb_build_array('trigger', c.relname, t.tgname, t.tgenabled, pg_get_triggerdef(t.oid))
  FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND NOT t.tgisinternal
  UNION ALL
  SELECT jsonb_build_array('enum', t.typname, e.enumsortorder, e.enumlabel)
  FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
  JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public'
)
SELECT jsonb_build_object(
  'format', 1,
  'readOnly', current_setting('transaction_read_only') = 'on',
  'serverVersion', current_setting('server_version_num')::integer,
  'publicCatalogItems', (SELECT count(*) FROM catalog),
  'publicCatalogDigest', (SELECT encode(sha256(convert_to(
    coalesce(string_agg(item::text, E'\n' ORDER BY item::text COLLATE "C"), ''), 'UTF8')), 'hex') FROM catalog),
  'accountStates', (SELECT jsonb_agg(e.enumlabel ORDER BY e.enumsortorder)
    FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'WorkspaceUserState'),
  'migrations', (SELECT coalesce(jsonb_agg(jsonb_build_object(
    'name', migration_name, 'checksum', checksum,
    'finished', finished_at IS NOT NULL, 'rolledBack', rolled_back_at IS NOT NULL,
    'steps', applied_steps_count
  ) ORDER BY migration_name, checksum, finished_at NULLS FIRST, rolled_back_at NULLS FIRST), '[]'::jsonb)
    FROM public._prisma_migrations)
);
COMMIT;
