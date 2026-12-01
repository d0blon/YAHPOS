-- 10_seed.sql — datos mínimos del lab 047: dos tiendas reales (A = austral-market,
-- B = master), un admin por tienda, catálogo de cada una y filas en las tablas
-- que se usan en las pruebas.

insert into public.stores (id, name, slug, subdomain, tier, is_active, config) values
  ('45be9c55-5a5b-47c2-b06c-d1b6a487b388', 'Austral Market', 'austral-market', 'austral-market', 'patagonia', true, '{"appearance_primary_color":"#0f766e"}'),
  ('c828f16e-4572-4700-97e6-66b6180d6a9d', 'Austral Market', 'master',         'master',         'patagonia', true, '{}');

insert into public.profiles (id, store_id, role, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '45be9c55-5a5b-47c2-b06c-d1b6a487b388', 'admin',   'admin-a@austral-market.cl'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'c828f16e-4572-4700-97e6-66b6180d6a9d', 'admin',   'admin-b@austral-market.cl'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', null,                                   'customer','cliente-sin-tienda@example.cl');

insert into public.products (store_id, name, price, stock, sku, supplier_metadata) values
  ('45be9c55-5a5b-47c2-b06c-d1b6a487b388', 'Vino Casa Silva Reserva Cabernet 750ml', 7690, 12, 'SKU-A1', '{"costo":3000}'),
  ('45be9c55-5a5b-47c2-b06c-d1b6a487b388', 'Jamón Planchado San Jorge 200g',         2390,  4, 'SKU-A2', '{}'),
  ('45be9c55-5a5b-47c2-b06c-d1b6a487b388', 'Leche Entera 1L',                        1290,  0, 'SKU-A3', '{}'),
  ('c828f16e-4572-4700-97e6-66b6180d6a9d', 'Producto Demo Master 1',                 1000, 99, 'SKU-B1', '{}'),
  ('c828f16e-4572-4700-97e6-66b6180d6a9d', 'Producto Demo Master 2',                 2000, 99, 'SKU-B2', '{}');

insert into public.categories (store_id, name, slug) values
  ('45be9c55-5a5b-47c2-b06c-d1b6a487b388', 'vinos seleccionados', 'vinos-seleccionados'),
  ('45be9c55-5a5b-47c2-b06c-d1b6a487b388', 'lacteos',             'lacteos'),
  ('c828f16e-4572-4700-97e6-66b6180d6a9d', 'demo',                'demo');

insert into public.orders (store_id, total) values
  ('45be9c55-5a5b-47c2-b06c-d1b6a487b388', 10000),
  ('c828f16e-4572-4700-97e6-66b6180d6a9d',  2000);

insert into public.settings (store_id, key, value) values
  ('45be9c55-5a5b-47c2-b06c-d1b6a487b388', 'pos_low_stock_threshold', '5'),
  ('c828f16e-4572-4700-97e6-66b6180d6a9d', 'pos_low_stock_threshold', '5');

insert into public.inventory (store_id, product_id, stock, min_stock) values
  ('45be9c55-5a5b-47c2-b06c-d1b6a487b388', 1, 12, 5),
  ('c828f16e-4572-4700-97e6-66b6180d6a9d', 4, 99, 5);

insert into public.sii_config (store_id, rut_emisor) values
  ('45be9c55-5a5b-47c2-b06c-d1b6a487b388', '76123456-7');

insert into public.sii_logs (store_id, operacion) values
  ('45be9c55-5a5b-47c2-b06c-d1b6a487b388', 'emision');

insert into public.cash_movements (store_id) values
  ('45be9c55-5a5b-47c2-b06c-d1b6a487b388');

insert into public.store_api_keys (store_id, key_hash) values
  ('45be9c55-5a5b-47c2-b06c-d1b6a487b388', 'hash-a');

insert into public.sii_document_events (store_id) values
  ('45be9c55-5a5b-47c2-b06c-d1b6a487b388');
