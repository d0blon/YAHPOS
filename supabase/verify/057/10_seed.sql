-- ============================================================================
-- 10_seed.sql — identidades del lab de 057 (deterministas, sin datos reales).
--
-- Dos tiendas (A y B) para probar el aislamiento:
--   * tienda A: sucursales A1 y A2, owner / manager / cashier / customer / developer;
--   * tienda B: sucursal B1 y owner.
--
-- Los perfiles cuelgan de auth.users porque created_by/updated_by/published_by
-- tienen FK a auth.users(id) en la 057. NO se siembran planos: la tabla no
-- existe hasta que se aplica la migración; run_local.mjs los inserta después.
-- ============================================================================

insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'owner-a@lab.local'),
  ('66666666-6666-4666-8666-666666666666', 'manager-a@lab.local'),
  ('22222222-2222-4222-8222-222222222222', 'cashier-a@lab.local'),
  ('33333333-3333-4333-8333-333333333333', 'customer-a@lab.local'),
  ('44444444-4444-4444-8444-444444444444', 'owner-b@lab.local'),
  ('55555555-5555-4555-8555-555555555555', 'developer@lab.local');

insert into public.stores (id, name, slug) values
  ('aaaaaaaa-0000-4000-8000-00000000000a', 'Tienda A', 'tienda-a'),
  ('bbbbbbbb-0000-4000-8000-00000000000b', 'Tienda B', 'tienda-b');

insert into public.branches (id, store_id, name) values
  ('a1a1a1a1-0000-4000-8000-0000000000a1', 'aaaaaaaa-0000-4000-8000-00000000000a', 'Sucursal A1'),
  ('a2a2a2a2-0000-4000-8000-0000000000a2', 'aaaaaaaa-0000-4000-8000-00000000000a', 'Sucursal A2'),
  ('b1b1b1b1-0000-4000-8000-0000000000b1', 'bbbbbbbb-0000-4000-8000-00000000000b', 'Sucursal B1');

insert into public.profiles (id, store_id, role) values
  ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-00000000000a', 'owner'),
  ('66666666-6666-4666-8666-666666666666', 'aaaaaaaa-0000-4000-8000-00000000000a', 'manager'),
  ('22222222-2222-4222-8222-222222222222', 'aaaaaaaa-0000-4000-8000-00000000000a', 'cashier'),
  ('33333333-3333-4333-8333-333333333333', 'aaaaaaaa-0000-4000-8000-00000000000a', 'customer'),
  ('44444444-4444-4444-8444-444444444444', 'bbbbbbbb-0000-4000-8000-00000000000b', 'owner'),
  ('55555555-5555-4555-8555-555555555555', 'aaaaaaaa-0000-4000-8000-00000000000a', 'developer');

insert into public.user_stores (user_id, store_id, role, is_active) values
  ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-00000000000a', 'owner',   true),
  ('66666666-6666-4666-8666-666666666666', 'aaaaaaaa-0000-4000-8000-00000000000a', 'manager', true),
  ('22222222-2222-4222-8222-222222222222', 'aaaaaaaa-0000-4000-8000-00000000000a', 'cashier', true),
  ('33333333-3333-4333-8333-333333333333', 'aaaaaaaa-0000-4000-8000-00000000000a', 'customer', true),
  ('44444444-4444-4444-8444-444444444444', 'bbbbbbbb-0000-4000-8000-00000000000b', 'owner',   true);
