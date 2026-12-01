-- 10_seed.sql — datos con la forma de los reales del proyecto vivo (2026-11-28):
--   admin_finances: 0 filas.
--   master_catalog_products: 1.742 filas, 25 nulos, 0 con centavos, rango 239–36.990.
-- Este seed es el caso "sin drift": la migración tiene que aplicar limpia.

insert into public.master_catalog_products (sku, name, reference_price) values
  ('7804454001506', 'Arroz 1kg',         990),
  ('7804454001513', 'Aceite 900ml',     2390),
  ('7804454001520', 'Leche 1L',         1250),
  ('7804454001537', 'Pan corriente',     239),
  ('7804454001544', 'Azúcar 1kg',       1490),
  ('7804454001551', 'Fideos 400g',       890),
  ('7804454001568', 'Café 250g',        4990),
  ('7804454001575', 'Detergente 3L',    8990),
  ('7804454001582', 'Aceite de oliva', 12340),
  ('7804454001599', 'Whisky 750ml',    36990),
  ('7804454001605', 'Sal 1kg',           590),
  ('7804454001612', 'Sin precio A',      null),
  ('7804454001629', 'Sin precio B',      null),
  ('7804454001636', 'Sin precio C',      null);

-- admin_finances queda vacía a propósito: en vivo tiene 0 filas.
-- (El caso "con filas" lo cubren los INSERT de frontera y el escenario de drift.)

insert into public.ai_usage_logs (cost_usd) values (0.000123);

insert into public.subscription_tiers (name, price, price_clp) values
  ('Básico',      0,  45220),
  ('Pro',     29990,  67830),
  ('Premium', 89990, 113050);
