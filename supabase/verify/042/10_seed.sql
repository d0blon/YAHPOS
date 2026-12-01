-- 10_seed.sql — 3 tiendas: una con custom_domain ya verificado, una con
-- custom_domain sin verificar y una sólo con subdominio .yahpos.
--
-- Después de 042 las tres deben quedar en `domain_verified = false` (el default
-- del ADD COLUMN), incluida la que ya tenía el DNS verificado: 042 no rellena el
-- estado. El rollback lo que prueba es que el estado se PIERDE al dropear.

insert into public.stores (id, merchant_id, name, subdomain, custom_domain)
values
  ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'Tienda con dominio verificado', 'verificada', 'tienda-verificada.cl'),
  ('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'Tienda con dominio sin verificar', 'pendiente', 'tienda-pendiente.cl'),
  ('33333333-3333-3333-3333-333333333333', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
   'Tienda sólo subdominio', 'solo-subdominio', null)
on conflict (id) do nothing;
