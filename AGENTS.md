# AGENTS.md

## Monorepo
- pnpm workspace: `apps/api` (NestJS + Prisma/PostgreSQL), `apps/web` (Next.js), `apps/landing` (Next.js), `apps/mobile` (Flutter).
- Plans/roadmap: `docs/FUTURE-FEATURES.md`, family-tree authority fixes: `docs/tasklist-perbaikan.md`.

## Verification
- API typecheck: `npx tsc --noEmit -p tsconfig.json` (in `apps/api`). To include e2e specs, extend tsconfig with `"include": ["src/**/*", "test/**/*"]`.
- Web typecheck: `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` (in `apps/web`). WARNING: `npx tsc` in apps/web silently runs nothing (exit 0 even with type errors) — never rely on it; if in doubt, plant a deliberate error to verify the checker. Lint: `npx eslint <files>`.
- Web tree layout regression (no `tsx` installed; use the API's ts-node, in `apps/web`):
  `../api/node_modules/.bin/ts-node --transpile-only -O '{"module":"commonjs","moduleResolution":"node","jsx":"react-jsx"}' scripts/verify-layout.ts`
- Public family page graph layout (F3-03, pure, in `apps/web`):
  `../api/node_modules/.bin/ts-node --transpile-only -O '{"module":"commonjs","moduleResolution":"node"}' scripts/verify-graph-layout.ts`
- Per-node setup ("Atur jaringan", `member.familyConfig`) counts are TOTALS including relatives already drawn; keep `familyGraph.ts` (web) and `layout-graph.util.ts` (API) in sync.
- API unit tests (no DB needed): `npx jest src/modules/tree` (ts-jest is slow on Windows, ~7 min cold).
- API e2e tests (`apps/api/test/*.e2e-spec.ts`) boot the full AppModule and need PostgreSQL **and** Redis; they create/delete their own users. Ask the user before running them against the local DB.
  - Redis runs in Docker Desktop on this machine (ask the user to start it). Run one suite with `npx jest --rootDir . --testRegex 'graph-write.e2e-spec.ts  - `POST /auth/register` is throttled to 3/min per IP (login 5/min): a spec needing 4+ users must create them verified via Prisma (see `test/release.e2e-spec.ts`). Wait briefly in `afterAll` before deleting persons — background graph syncs from the last saves can deadlock the cleanup.
- Generate a migration without a DB: `git show HEAD:apps/api/prisma/schema.prisma > prisma/.old.prisma && npx prisma migrate diff --from-schema-datamodel prisma/.old.prisma --to-schema-datamodel prisma/schema.prisma --script` (use a path inside the repo; `/tmp` is not visible to node on Windows). Do not apply migrations to the local DB without asking.

## Family tree rules (see docs/tasklist-perbaikan.md)
- Layout data lives in `FamilyTree.layoutMembers` (JSON, 0-based keys: `self`, `spouse-0`, `child-0`, `parent-0`, `older-0`, `younger-0`, `gpP-0`, `gpM-0`, `uncle[PM][oy]-0`).
- Pure authority helpers: `apps/api/src/modules/tree/tree-layout.util.ts` (unit-tested). Clients can never set `linkedUserId`/`verified`/`claimedByUserId`/`earlyAccess`/`username` directly; new links become `NodeLinkRequest`s approved by the target.
- Tree module services are layered (F3-06), each may only inject the ones before it: `TreeAccessService` → `PublicPageService` → `FamilyNodeService` → `LinkService` → `ConsentService`/`ClaimService` → `InvitationService`; `TreeService` (CRUD, layout, members, traversal, early access) on top. Shared helpers (ownership checks, `updateLayoutAtomically`, default trees, unique slugs) live in `TreeAccessService`.
- Only household circles (spouse/children) join the owner's Family Node; parents/siblings never do.
- Public family pages are `FamilyUnit`s (F3-01): one per Union or per person without a partner, derived by `FamilyUnitService.syncForTree` after each graph sync. Never set a tree's `slug` to null to "retire" it — extra slugs become `FamilySlugAlias`es. Resolve public slugs only through `PublicPageService.resolveSlug` / `treeBySlug` (auth's early-access login mirrors it). The public page is graph-only (F3-05): never reintroduce layout-key parsing there; `sharedFamilySlug` is no longer written. E2e `afterAll` must delete orphan units (`treeId/unionId/singlePersonId` all null).
- GET endpoints must not write. `super_user` is never a cross-tree bypass — use tree ownership or `admin`/`super_admin`.
- Layout writes use compare-and-swap on `updatedAt` (`updateLayoutAtomically`); `PUT /trees/layout` accepts `baseUpdatedAt` and returns 409 on stale writes.

## Genealogy graph (Fase 1, `apps/api/src/modules/genealogy/`)
- Canonical model: `Person` (one per human; `userId` unique), `Parentage` (parent→child + kind/certainty), `Union`. Siblings/uncles/cousins are derived, never stored.
- Legacy trees are projected by `GraphSyncService.syncTree` (idempotent, via `LegacyNodeMap` + `GraphAssertion`). Any new tree write path must call `this.graphSync.syncTreeInBackground(treeId)`.
- Dual-write only runs with env `GRAPH_MODEL=true`. Backfill: `pnpm graph:backfill` (dry-run, rolled back) / `-- --apply`.
- All traversal goes through `GraphRepository` (recursive CTEs); pure rules/kinship in `graph-rules.util.ts`, key conversion in `layout-graph.util.ts` (both unit-tested, no DB).
- Duplicates (Fase 2): `merge-rules.util.ts` (pure detection/blockers) + `MergeService` (candidates, approvals by ALL stewards of both Persons, merge = rewire + tombstone `mergedIntoId`). Never merge automatically; never re-propose REJECTED/MERGED pairs. Undoing a merge must go through `MergeService.unmerge` (restores the person, rewires its legacy maps, re-syncs affected trees) — never hand-edit `mergedIntoId`. Queries over persons must ignore tombstones (`mergedIntoId: null`).
- Sync must not overwrite profile fields of a Person mapped by more than one tree (fill-only).
- Authority (F2-01): every "may X change/decide on Person P?" goes through `permissions.util.ts decide()` (pure, unit-tested) via `PermissionService` — never hand-rolled role/steward checks. Approvers of a person = account itself → early-access guardian (`User.createdById`) → all stewards.
- Profile edits (F2-02): sync compares a circle with its `LegacyNodeMap.snapshot` (not with the Person) to find what the owner edited; DIRECT → `ProposalService.apply` (updates Person + writes back to every tree drawing it), PROPOSAL → `ChangeProposal`. Never apply a tree's lagging values to a shared Person. Rules in `profile-change.util.ts`.
- Relation confirmation (F2-03): `Parentage.status` / `Union.confirmStatus` are derived — never set them by hand; call `RelationService.refresh(db, kind, id)` after anything that changes a relation's ends, assertions or confirmations. Rules in `relation-status.util.ts`.
- Disputes (F2-07): all Person profile writes go through `ProposalService.apply`, which screens manager-vs-manager conflicts (`DisputeService.screen`) for sources `LEGACY_SYNC`/`API`; do not update Person profile fields directly elsewhere.
- Privacy (F2-09): anything that returns layout members or profiles to a viewer who is not the tree owner must go through `tree/public-privacy.util.ts` (no account ids; contacts family-only; PRIVATE living people anonymous to non-family).
- Search before create (F2-05): a layout node may carry `graphPersonId` (an existing non-account Person). `saveLayout` validates it against `GenealogyService.scopeOf(user)`; account Persons must go through `NodeLinkRequest` instead.
- Direct graph writes (F3-08a, `GraphWriteService`, `/genealogy/me/editor`, `me/relatives`, `relations/:kind/:id[/details]`, `persons/:id`, `me/positions`): relations are asserted by the USER (`GraphAssertion.userId`, `treeId` null; DB check = exactly one source). Legacy sync only reads/retracts its own tree's assertions, so it never removes direct writes — keep it that way. A relation is deleted only when no assertion (tree or user) remains. Rules are pure in `graph-write.util.ts`; accounts are linked by `username` and stay PROPOSED until they confirm. Merge records direct relations in its undo data (`direct`/`keepDirect`) so unmerge gives them back. `FamilyUnit`s are still derived from legacy trees only (moves to the graph in F3-08b).
 --forceExit > out.txt 2>&1` (in `apps/api`): without `--forceExit` jest never exits (open Redis handles), and piping into `grep` hides all output until it does. A cold ts-jest run takes 4-8 min.
  - `POST /auth/register` is throttled to 3/min per IP (login 5/min): a spec needing 4+ users must create them verified via Prisma (see `test/release.e2e-spec.ts`). Wait briefly in `afterAll` before deleting persons — background graph syncs from the last saves can deadlock the cleanup.
- Generate a migration without a DB: `git show HEAD:apps/api/prisma/schema.prisma > prisma/.old.prisma && npx prisma migrate diff --from-schema-datamodel prisma/.old.prisma --to-schema-datamodel prisma/schema.prisma --script` (use a path inside the repo; `/tmp` is not visible to node on Windows). Do not apply migrations to the local DB without asking.

## Family tree rules (see docs/tasklist-perbaikan.md)
- Layout data lives in `FamilyTree.layoutMembers` (JSON, 0-based keys: `self`, `spouse-0`, `child-0`, `parent-0`, `older-0`, `younger-0`, `gpP-0`, `gpM-0`, `uncle[PM][oy]-0`).
- Pure authority helpers: `apps/api/src/modules/tree/tree-layout.util.ts` (unit-tested). Clients can never set `linkedUserId`/`verified`/`claimedByUserId`/`earlyAccess`/`username` directly; new links become `NodeLinkRequest`s approved by the target.
- Tree module services are layered (F3-06), each may only inject the ones before it: `TreeAccessService` → `PublicPageService` → `FamilyNodeService` → `LinkService` → `ConsentService`/`ClaimService` → `InvitationService`; `TreeService` (CRUD, layout, members, traversal, early access) on top. Shared helpers (ownership checks, `updateLayoutAtomically`, default trees, unique slugs) live in `TreeAccessService`.
- Only household circles (spouse/children) join the owner's Family Node; parents/siblings never do.
- Public family pages are `FamilyUnit`s (F3-01): one per Union or per person without a partner, derived by `FamilyUnitService.syncForTree` after each graph sync. Never set a tree's `slug` to null to "retire" it — extra slugs become `FamilySlugAlias`es. Resolve public slugs only through `PublicPageService.resolveSlug` / `treeBySlug` (auth's early-access login mirrors it). The public page is graph-only (F3-05): never reintroduce layout-key parsing there; `sharedFamilySlug` is no longer written. E2e `afterAll` must delete orphan units (`treeId/unionId/singlePersonId` all null).
- GET endpoints must not write. `super_user` is never a cross-tree bypass — use tree ownership or `admin`/`super_admin`.
- Layout writes use compare-and-swap on `updatedAt` (`updateLayoutAtomically`); `PUT /trees/layout` accepts `baseUpdatedAt` and returns 409 on stale writes.

## Genealogy graph (Fase 1, `apps/api/src/modules/genealogy/`)
- Canonical model: `Person` (one per human; `userId` unique), `Parentage` (parent→child + kind/certainty), `Union`. Siblings/uncles/cousins are derived, never stored.
- Legacy trees are projected by `GraphSyncService.syncTree` (idempotent, via `LegacyNodeMap` + `GraphAssertion`). Any new tree write path must call `this.graphSync.syncTreeInBackground(treeId)`.
- Dual-write only runs with env `GRAPH_MODEL=true`. Backfill: `pnpm graph:backfill` (dry-run, rolled back) / `-- --apply`.
- All traversal goes through `GraphRepository` (recursive CTEs); pure rules/kinship in `graph-rules.util.ts`, key conversion in `layout-graph.util.ts` (both unit-tested, no DB).
- Duplicates (Fase 2): `merge-rules.util.ts` (pure detection/blockers) + `MergeService` (candidates, approvals by ALL stewards of both Persons, merge = rewire + tombstone `mergedIntoId`). Never merge automatically; never re-propose REJECTED/MERGED pairs. Undoing a merge must go through `MergeService.unmerge` (restores the person, rewires its legacy maps, re-syncs affected trees) — never hand-edit `mergedIntoId`. Queries over persons must ignore tombstones (`mergedIntoId: null`).
- Sync must not overwrite profile fields of a Person mapped by more than one tree (fill-only).
- Authority (F2-01): every "may X change/decide on Person P?" goes through `permissions.util.ts decide()` (pure, unit-tested) via `PermissionService` — never hand-rolled role/steward checks. Approvers of a person = account itself → early-access guardian (`User.createdById`) → all stewards.
- Profile edits (F2-02): sync compares a circle with its `LegacyNodeMap.snapshot` (not with the Person) to find what the owner edited; DIRECT → `ProposalService.apply` (updates Person + writes back to every tree drawing it), PROPOSAL → `ChangeProposal`. Never apply a tree's lagging values to a shared Person. Rules in `profile-change.util.ts`.
- Relation confirmation (F2-03): `Parentage.status` / `Union.confirmStatus` are derived — never set them by hand; call `RelationService.refresh(db, kind, id)` after anything that changes a relation's ends, assertions or confirmations. Rules in `relation-status.util.ts`.
- Disputes (F2-07): all Person profile writes go through `ProposalService.apply`, which screens manager-vs-manager conflicts (`DisputeService.screen`) for sources `LEGACY_SYNC`/`API`; do not update Person profile fields directly elsewhere.
- Privacy (F2-09): anything that returns layout members or profiles to a viewer who is not the tree owner must go through `tree/public-privacy.util.ts` (no account ids; contacts family-only; PRIVATE living people anonymous to non-family).
- Search before create (F2-05): a layout node may carry `graphPersonId` (an existing non-account Person). `saveLayout` validates it against `GenealogyService.scopeOf(user)`; account Persons must go through `NodeLinkRequest` instead.
