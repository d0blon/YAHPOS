# Phase 0 — Baseline del repositorio (2026-12-01)

## Estado actual
- Rama: `sii/t_280f75c0`
- HEAD: `1e82edb docs(auth): documentar login Google (OAuth directo + Supabase), variables y handoff .yahpos.cl (t_145ca0c1)`
- Tag de seguridad: `phase0-baseline-2026-12-01`
- Patch de working tree: `C:/Users/Blaz Baez/AppData/Local/hermes/cache/scratch/phase0-working-tree.patch`

## Conteo de cambios
| Tipo | Cantidad |
|---|---|
| Modificados | 77 |
| Eliminados | 35 |
| Sin trackear | 88 |

## Worktrees
```
C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next                       1e82edb [sii/t_280f75c0]
C:/Users/Blaz Baez/AppData/Local/hermes/cache/scratch/fix-privacidad                    442bbbb [main]
C:/Users/Blaz Baez/AppData/Local/hermes/kanban/boards/yahpos/workspaces/t_03445b90/repo be32eb5 [frontend/t_03445b90]
C:/Users/Blaz Baez/AppData/Local/hermes/kanban/boards/yahpos/workspaces/t_09afbd95/repo a3a33a6 [infra/t_09afbd95]
C:/Users/Blaz Baez/AppData/Local/hermes/kanban/boards/yahpos/workspaces/t_2088374a/repo 0a35176 [infra/t_2088374a]
C:/Users/Blaz Baez/AppData/Local/hermes/kanban/boards/yahpos/workspaces/t_3bad983e/repo ed84b4f [sii/t_3bad983e]
C:/Users/Blaz Baez/AppData/Local/hermes/kanban/boards/yahpos/workspaces/t_6b66bbdb/repo 2fffe23 [infra/t_6b66bbdb]
C:/Users/Blaz Baez/AppData/Local/hermes/kanban/boards/yahpos/workspaces/t_8dadb2ac/repo 9ecc62c [infra/t_8dadb2ac]
C:/Users/Blaz Baez/AppData/Local/hermes/kanban/boards/yahpos/workspaces/t_b6fa8e5d/repo bb2d603 [frontend/t_b6fa8e5d]
C:/Users/Blaz Baez/AppData/Local/hermes/kanban/boards/yahpos/workspaces/t_b728a431/repo 6b06b30 [infra/t_b728a431]
C:/Users/Blaz Baez/AppData/Local/hermes/kanban/boards/yahpos/workspaces/t_c769f119/repo 8198213 [infra/t_c769f119]
C:/Users/Blaz Baez/AppData/Local/hermes/kanban/boards/yahpos/workspaces/t_f182984e/repo bb2d603 [frontend/t_f182984e]
C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next/.worktrees/t_927335f3 bb2d603 [frontend/t_927335f3]
C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next/.worktrees/t_dbe0d591 06fa962 [infra/t_dbe0d591]
```

## Modificados
```
M .env.example
 M .github/workflows/ci.yml
 M .gitignore
 M .vercelignore
 M README.md
 M components.json
 M docs/README.md
 M docs/arquitectura/PAYMENTS-ARCHITECTURE.md
 M docs/arquitectura/sii/DOCS_TECNICOS_FINAL.md
 M docs/env.md
 M docs/operacion/COLLABORATION_PROTOCOL.md
 M docs/operacion/DEPLOY.md
 M docs/operacion/PROTOCOLO_CAZABUGS.md
 M docs/operacion/REGISTRO_BUGS.md
 M docs/planes/PLAN_MOTOR_DTE_DICIEMBRE_2026.md
 M eslint.config.mjs
 M next.config.ts
 M package.json
 M public/sw.js
 M scripts/lib/env-schema.mjs
 M src/__tests__/unit/env.test.ts
 M src/__tests__/unit/sii-caf-ingest.test.ts
 M src/__tests__/unit/sii_failclosed.test.ts
 M src/app/(auth)/login/page.tsx
 M src/app/(auth)/recuperar-contrasena/page.tsx
 M src/app/(cart)/carrito/page.tsx
 M src/app/(pos)/pos/__tests__/pos-terminal.test.tsx
 M src/app/(shop)/page.tsx
 M src/app/(shop)/producto/[slug]/page.tsx
 M src/app/admin/facturacion/components/DocumentTabs.tsx
 M src/app/globals.css
 M src/app/layout.tsx
 M src/components/__tests__/SessionSync.test.tsx
 M src/components/admin/SectionCard.tsx
 M src/components/auth/SessionSync.tsx
 M src/components/layout/BottomNav.tsx
 M src/components/layout/Footer.tsx
 M src/components/layout/Header.tsx
 M src/components/pos/ManagerPinModal.tsx
 M src/components/pos/PosSettingsModal.tsx
 M src/components/pos/WeightInputModal.tsx
 M src/components/pos/__tests__/DailyClosureModal.test.tsx
 M src/components/shop/NewsletterForm.tsx
 M src/components/shop/ProductDetails.tsx
 M src/components/shop/RealTimeStockBadge.tsx
 M src/components/ui/badge.tsx
 M src/components/ui/button.tsx
 M src/components/ui/card.tsx
 M src/components/ui/dialog.tsx
 M src/components/ui/input.tsx
 M src/components/ui/textarea.tsx
 M src/lib/ai/openai.ts
 M src/lib/api-utils.ts
 M src/lib/api.ts
 M src/lib/color.ts
 M src/lib/config/__tests__/proxy-root.test.ts
 M src/lib/constants.ts
 M src/lib/contrast.ts
 M src/lib/env.ts
 M src/lib/security.ts
 M src/lib/sii/__tests__/certificacion_catalogo.test.ts
 M src/lib/sii/__tests__/certificacion_xml.test.ts
 M src/lib/sii/__tests__/dte_lifecycle.test.ts
 M src/lib/sii/caf-ingest.ts
 M src/lib/sii/caf.ts
 M src/lib/sii/certificacion/fixtures.ts
 M src/lib/sii/dte-repository.ts
 M src/lib/sii/env-config.ts
 M src/lib/sii/payload-pos.ts
 M src/lib/sii/rut.ts
 M src/lib/utils.ts
 M src/lib/validations/api.ts
 M src/lib/validations/sii.ts
 M src/stores/posStore.ts
 M supabase/migrations/043_rls_role_scoped_policies.sql
 M supabase/migrations/050_cookie_consents.sql
 M tsconfig.json
```

## Eliminados
```
 D eslint_output.json
 D eslint_output.txt
 D factura_prueba.pdf
 D src/app/developer/SiiCertificationPanel.tsx
 D src/app/developer/actions/sii.ts
 D src/components/admin/sii/InvoiceHistoryTable.tsx
 D src/components/admin/sii/ManualEmissionTabs.tsx
 D src/components/layout/TrustStrip.tsx
 D src/components/pos/PosHeader.tsx
 D src/components/shop/BasketAddToCart.tsx
 D src/components/shop/CountdownTimer.tsx
 D src/components/shop/HeroAddToCart.tsx
 D src/components/shop/RecipeAddToCart.tsx
 D src/components/shop/TrendRanking.tsx
 D src/config/ecommerce.ts
 D src/lib/payments/config.ts
 D src/lib/sii/emisor-config.ts
 D src/lib/totp-actions.ts
 D src/sections/BestSellersSlide.tsx
 D src/sections/Categories.tsx
 D src/sections/CategoriesClient.tsx
 D src/sections/DeliverySlide.tsx
 D src/sections/FeaturedProducts.tsx
 D src/sections/FeaturedProductsClient.tsx
 D src/sections/OfferSection.tsx
 D src/sections/OfferSectionClient.tsx
 D src/sections/OffersBanner.tsx
 D src/sections/OffersBannerClient.tsx
 D src/sections/OffersSlide.tsx
 D src/sections/PacksSlide.tsx
 D src/sections/PointsClubSection.tsx
 D src/sections/PointsSlide.tsx
 D supabase_setup.sql
 D tailwind.config.ts
 D test-supabase.mjs
```

## Sin trackear
```
?? .github/workflows/sii-env-check.yml
?? docs/archivo/diagnosticos-2026-04-26_2026-05-04/
?? docs/arquitectura/CONTRATO-PRODUCTS.md
?? docs/arquitectura/DECISIONES.md
?? docs/auditorias/DEAD_CODE_2026-12-01.md
?? docs/auditorias/HARDCODES_2026-12-01.md
?? docs/auditorias/PROJECT_AUDIT_2026-12-01.md
?? docs/auditorias/PROJECT_CLEANUP_REPORT.md
?? docs/certificacion/
?? docs/guias/MOTOR_DTE_FLUJO.md
?? docs/infra-propuesta.md
?? docs/integraciones/dte-api.md
?? docs/legal/
?? docs/operacion/DEV_LOCALHOST_WINDOWS.md
?? docs/operacion/INFORME_PARIDAD_DB_VS_REPO.md
?? docs/operacion/MIGRACION_052_DECISION.md
?? docs/operacion/MIGRACION_052_RUNBOOK.md
?? docs/operacion/PRESENTABILIDAD_2026-12-01.md
?? docs/operacion/REORGANIZACION_2026-12-01.md
?? docs/operacion/SII_ENTORNO_CERTIFICACION.md
?? docs/operacion/futuro/
?? docs/operacion/multitenancy-analysis.md
?? docs/operacion/multitenancy-sii-dte.md
?? docs/operacion/oss-comparative-analysis.md
?? docs/operacion/r2/
?? docs/operacion/sii-spike-engines-externos.md
?? docs/operacion/sii-spike-inventario-propio.md
?? docs/operacion/sii-spike-reporte.md
?? docs/operacion/sii-spike-riesgos-integracion.md
?? docs/planes/BACKLOG_CONSOLIDADO_2026-11-23.md
?? docs/planes/SPRINT_PLAN_2026-11-23.md
?? docs/propuestas/consolidacion-backlog-sprint-s1.md
?? docs/propuestas/dinero-auditoria-columnas-2026-12-01.md
?? docs/propuestas/dinero-columnas-contrato.md
?? docs/propuestas/multitenancy-comparativa-vercel-spree.md
?? fixtures/
?? scripts/check-contrast.mjs
?? scripts/dev/
?? scripts/lib/__tests__/
?? scripts/sii-dev-fixtures.mjs
?? scripts/sii-env-check.mjs
?? scripts/supabase_setup.sql
?? scripts/test-supabase.mjs
?? scripts/test_order.mjs
?? src/__tests__/unit/dte_api_routes.test.ts
?? src/__tests__/unit/dte_motor.test.ts
?? src/__tests__/unit/sii-env-config.test.ts
?? src/__tests__/unit/sii_wizard_prueba.test.ts
?? src/app/(auth)/__tests__/nueva-contrasena-page.test.tsx
?? src/app/(auth)/nueva-contrasena/
?? src/components/layout/DevelopmentBanner.tsx
?? src/components/pos/__tests__/supervisorPin.test.tsx
?? src/components/pos/supervisorPin.ts
?? src/components/ui/AUDIT.md
?? src/components/ui/README.md
?? src/components/ui/__tests__/
?? src/components/ui/field.tsx
?? src/components/ui/index.ts
?? src/components/ui/modal.tsx
?? src/components/ui/select.tsx
?? src/components/ui/skeleton.tsx
?? src/components/ui/table.tsx
?? src/components/ui/toast.tsx
?? src/lib/sii/__tests__/rut.test.ts
?? src/lib/sii/certificacion/calculo-impuestos.ts
?? supabase/migrations/041_dte_documents_lifecycle.sql
?? supabase/migrations/045_products_soft_delete_and_updated_at.sql
?? supabase/migrations/046_products_search_indexes.sql
?? supabase/migrations/047_anon_catalog_fail_closed.sql
?? supabase/migrations/052_dinero_clp_consolidada.sql
?? supabase/rollbacks/041_dte_documents_lifecycle.down.sql
?? supabase/rollbacks/045_products_soft_delete_and_updated_at.down.sql
?? supabase/rollbacks/046_products_search_indexes.down.sql
?? supabase/rollbacks/047_anon_catalog_fail_closed.down.sql
?? supabase/rollbacks/048_stores_supervisor_pin_hash.down.sql
?? supabase/rollbacks/052_dinero_clp_consolidada.down.sql
?? supabase/verify/041/
?? supabase/verify/043_048/
?? supabase/verify/044/APPLY_044_sql_editor.sql
?? supabase/verify/044/README_APPLY_044.md
?? supabase/verify/044/build_bundle_044.mjs
?? supabase/verify/044/last_bundle_run.log
?? supabase/verify/044/last_probe_before.log
?? supabase/verify/044/last_run_local.log
?? supabase/verify/044/live_probe.mjs
?? supabase/verify/044/run_bundle_local.mjs
?? supabase/verify/047/
?? supabase/verify/052/
```

## Notas de Phase 0
- No se commiteó ni se borró nada.
- El tag `phase0-baseline-2026-12-01` marca el HEAD actual.
- El patch contiene solo cambios tracked; los archivos sin trackear NO están en el patch.
- Antes de commitear, revisar que no haya secretos en los archivos sin trackear.
