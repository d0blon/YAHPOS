-- 10_seed.sql — datos con la forma del vivo (auditoría t_326f3c50):
-- todos enteros, NULLs legítimos en columnas nullable y 73/73 NULL en mnt_*.

insert into public.products (store_id, name, price, price_per_kg, stock) values
  ('11111111-0000-4000-8000-000000000001', 'Arroz 1kg',     1990, null, 10),
  ('11111111-0000-4000-8000-000000000001', 'Aceite 900ml',  3490, 1290, 5),
  ('11111111-0000-4000-8000-000000000001', 'Bebida 1.5L',   2190, null, 0);

insert into public.orders (store_id, folio, total, discount, shipping_cost, service_fee, picker_incentive) values
  ('11111111-0000-4000-8000-000000000001', 1001, 700,  0, 0, 0, 0),
  ('11111111-0000-4000-8000-000000000001', 1002, 3480, 0, 0, 0, 0),
  ('11111111-0000-4000-8000-000000000001', 1003, 19191, 0, 0, 0, 0);

insert into public.order_items (order_id, product_id, quantity, price) values
  (1, 1, 1, 700),
  (2, 2, 1, 3480),
  (3, 3, 1, 9990);

insert into public.payments (order_id, amount) values
  (1, 700),
  (2, 3480);

insert into public.cash_movements (store_id, type, amount) values
  ('11111111-0000-4000-8000-000000000001', 'ingreso', 5000),
  ('11111111-0000-4000-8000-000000000001', 'egreso',  1500);

insert into public.admin_finances (store_id, type, description, amount) values
  ('11111111-0000-4000-8000-000000000001', 'expense', 'Hosting', 8990),
  ('11111111-0000-4000-8000-000000000001', 'income',  'Suscripción', 45220);

insert into public.master_catalog_products (name, reference_price, distributor) values
  ('Arroz 1kg',    1990, 'Distribuidora A'),
  ('Aceite 900ml', 3490, 'Distribuidora A'),
  ('Sin precio',   null, 'Distribuidora B');

insert into public.sii_documents (folio, tipo_dte, monto_total, mnt_neto, mnt_exe, mnt_iva, estado) values
  (1, 33, 1000,  null, null, null, 'emitido'),
  (2, 39, 16900, null, null, null, 'emitido'),
  (3, 33, 3990,  null, null, null, 'emitido');

insert into public.ai_usage_logs (cost_usd) values (0.5);

insert into public.subscription_tiers (name, price, price_clp) values
  ('basico',   45220, 45220),
  ('pro',      67830, 67830),
  ('premium',  89990, 113050);

insert into public.cash_sessions (opening_amount, closing_amount, total_cash_sales) values
  (50000, null, 0),
  (70000, 70000, 0);
