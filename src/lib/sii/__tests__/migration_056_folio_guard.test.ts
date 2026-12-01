/**
 * Gate de CI de la migración 056 (guard de membresía en `public.get_next_folio`).
 *
 * Renumerada desde 043 (correlato 043 → 056): el número 043 lo ocupa
 * `043_rls_role_scoped_policies.sql`, ya consolidada en `main`, y 053–055 los tomó
 * la pila de dinero (`infra/t_3d7b93c0` @ `60409fe`).
 *
 * Este test corre en el paso `npm run test:ci` de `.github/workflows/ci.yml`, sin base
 * de datos: congela el contrato de la migración para que un cambio posterior no pueda
 * (a) reintroducir el hueco P0-7 quitando el guard, (b) conceder EXECUTE a `anon` o
 * `authenticated`, (c) abrir el bypass a algo distinto de `service_role`, (d) cambiar
 * la firma o las columnas de retorno, o (e) dejar el flujo offline (`reserve_folios`)
 * sin su guard. La prueba de comportamiento real con PostgreSQL está en
 * `supabase/verify/056/run.mjs` (job `db-assertions`).
 */
import fs from 'node:fs';
import path from 'node:path';

const REPO = path.resolve(__dirname, '../../../..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');
const squish = (s: string) => s.replace(/\s+/g, ' ');

const MIG_REL = 'supabase/migrations/056_get_next_folio_membership_guard.sql';
const DOWN_REL = 'supabase/rollbacks/056_get_next_folio_membership_guard.down.sql';
const HARNESS_REL = 'supabase/verify/056/run.mjs';
const FUNC = 'public.get_next_folio(uuid, integer)';

const mig = read(MIG_REL);
const down = read(DOWN_REL);
const harness = read(HARNESS_REL);
const engine = read('src/lib/sii/engine.ts');

describe('056 · guard de membresía en get_next_folio (P0-7)', () => {
  describe('contrato de la función (no debe cambiar)', () => {
    it('define la misma firma (p_store_id uuid, p_tipo_dte integer)', () => {
      expect(squish(mig)).toMatch(
        /create or replace function public\.get_next_folio\(\s*p_store_id uuid,\s*p_tipo_dte integer\s*\)/i,
      );
    });

    it('conserva las 4 columnas de retorno de 007', () => {
      const flat = squish(mig);
      for (const col of [
        'v_id uuid',
        'v_folio_actual integer',
        'v_folio_hasta integer',
        'v_caf_xml text',
      ]) {
        expect(flat).toContain(col);
      }
    });

    it('sigue siendo SECURITY DEFINER con search_path fijo', () => {
      const flat = squish(mig).toLowerCase();
      expect(flat).toContain('security definer');
      expect(flat).toContain("set search_path to 'public', 'pg_temp'");
    });

    it('no dropea la función (CREATE OR REPLACE, sin ventana sin folios)', () => {
      expect(mig.toLowerCase()).not.toMatch(/drop\s+function/);
    });
  });

  describe('guard de membresía', () => {
    it('compara p_store_id contra public.get_store_id()', () => {
      expect(squish(mig)).toMatch(/v_store_id := public\.get_store_id\(\)/i);
      expect(squish(mig)).toMatch(/if p_store_id is distinct from v_store_id then/i);
    });

    it('lanza 42501 con mensaje de no autorizado', () => {
      expect(squish(mig)).toMatch(/raise exception 'No autorizado para esta tienda'/i);
      expect(squish(mig)).toMatch(/errcode = '42501'/i);
    });

    it('el guard corre ANTES de leer/bloquear folios (no gasta folio ajeno)', () => {
      const flat = squish(mig).toLowerCase();
      const start = flat.indexOf('create or replace function');
      expect(start).toBeGreaterThan(-1);
      const guard = flat.indexOf('no autorizado para esta tienda', start);
      const lock = flat.indexOf('for update', start);
      expect(guard).toBeGreaterThan(-1);
      expect(lock).toBeGreaterThan(-1);
      expect(guard).toBeLessThan(lock);
    });

    it('falla cerrado cuando la sesión no tiene tienda (auth.uid nulo en authenticated)', () => {
      expect(squish(mig)).toMatch(/if v_store_id is null then/i);
      expect(squish(mig)).toMatch(/no tiene tienda asignada/i);
    });
  });

  describe('bypass explícito, sólo para service_role', () => {
    it('el guard se salta únicamente cuando el rol del JWT es service_role', () => {
      const flat = squish(mig);
      expect(flat).toMatch(/if v_role is distinct from 'service_role' then/i);
      // ninguna otra vía de escape: ni authenticated, ni uid nulo, ni current_user
      expect(flat).not.toMatch(/v_role\s*(=|in)\s*\(?\s*'authenticated'/i);
      expect(flat).not.toMatch(/or\s+v_role\s*=\s*'service_role'/i);
    });

    it('lee el rol del JWT de PostgREST (request.jwt.claim / request.jwt.claims)', () => {
      const flat = squish(mig);
      expect(flat).toContain("current_setting('request.jwt.claim', true)");
      expect(flat).toContain("current_setting('request.jwt.claims', true)");
      expect(flat).toMatch(/v_claims ->> 'role'/i);
      expect(flat).toContain("current_setting('request.jwt.claim.role', true)");
    });

    it('tiene respaldo por rol efectivo de la sesión (SET LOCAL ROLE de PostgREST)', () => {
      expect(squish(mig)).toContain("current_setting('role', true)");
    });

    it('si el JWT no parsea, el rol queda nulo y el guard aplica (fail-closed)', () => {
      expect(squish(mig)).toMatch(/exception when others then v_claims := null/i);
    });
  });

  describe('grants: la autorización no depende de un GRANT', () => {
    it('revoca EXECUTE de public, anon y authenticated', () => {
      expect(squish(mig)).toMatch(
        new RegExp(`revoke all on function ${FUNC.replace(/[().]/g, '\\$&')} from public, anon, authenticated`, 'i'),
      );
    });

    it('concede EXECUTE sólo a service_role', () => {
      expect(squish(mig)).toMatch(
        new RegExp(`grant execute on function ${FUNC.replace(/[().]/g, '\\$&')} to service_role`, 'i'),
      );
      expect(mig).not.toMatch(
        new RegExp(`grant\\s+execute\\s+on\\s+function\\s+${FUNC.replace(/[().]/g, '\\$&')}\\s+to[^;]*(anon|authenticated)`, 'i'),
      );
    });

    it('incluye post-condiciones fail-closed con has_function_privilege', () => {
      const flat = squish(mig);
      expect(flat).toMatch(/has_function_privilege\('anon', 'public\.get_next_folio\(uuid,integer\)', 'EXECUTE'\)/i);
      expect(flat).toMatch(/has_function_privilege\('authenticated', 'public\.get_next_folio\(uuid,integer\)', 'EXECUTE'\)/i);
      expect(flat).toMatch(/not has_function_privilege\('service_role', 'public\.get_next_folio\(uuid,integer\)', 'EXECUTE'\)/i);
    });
  });

  describe('rollback y arnés', () => {
    it('el down restaura el cuerpo de 007 pero mantiene el mínimo privilegio', () => {
      const flat = squish(down);
      expect(flat).toMatch(/create or replace function public\.get_next_folio/i);
      expect(flat).not.toMatch(/No autorizado para esta tienda/i); // sin guard: es un rollback real
      expect(flat).toMatch(/from public, anon, authenticated/i);
      expect(flat).toMatch(/to service_role/i);
    });

    it('el arnés SQL prueba la aserción de grants y el negativo con GRANT a authenticated', () => {
      expect(harness).toContain("has_function_privilege($1, $2, 'EXECUTE')");
      expect(harness).toContain('has_function_privilege(');
      expect(harness).toMatch(/grant execute on function \$\{FOLIO\} to authenticated/);
      expect(harness).toMatch(/No autorizado para esta tienda/);
      expect(harness).toMatch(/service_role/);
    });
  });

  describe('callers reales', () => {
    it('el motor DTE llama la RPC con service_role (contrato del bypass)', () => {
      expect(engine).toContain('SUPABASE_SERVICE_ROLE_KEY');
      expect(engine).toContain("rpc('get_next_folio'");
    });
  });
});
