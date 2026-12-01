-- 10_seed.sql — datos con la forma de los reales del proyecto vivo
-- (1764 products / 50 orders / 111 order_items / 5 payments / 0 cash_movements,
-- todos enteros, verificado 2026-11-28). Este seed es el caso "sin drift".

insert into public.products (store_id, name, price) values
  ('11111111-0000-4000-8000-000000000001', 'Pan corriente',   1990),
  ('11111111-0000-4000-8000-000000000001', 'Leche 1L',         1250),
  ('11111111-0000-4000-8000-000000000001', 'Producto gratis',     0);

insert into public.orders (store_id, folio, total, discount, shipping_cost, service_fee, picker_incentive) values
  ('11111111-0000-4000-8000-000000000001', 1, 5230, 0, 0, 0, 0),
  ('11111111-0000-4000-8000-000000000001', 2,  700, 0, 0, 0, 0);

insert into public.order_items (order_id, product_id, quantity, price) values
  (1, 1, 2, 1990),
  (1, 2, 1, 1250),
  (2, 3, 1,  700);

insert into public.payments (order_id, amount) values
  (1, 5230),
  (2,  700);

insert into public.ai_usage_logs (cost_usd) values (0.000123);
