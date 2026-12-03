---
trigger: model_decision
description: "Apply when adding features, fixing bugs, changing APIs, schemas, permissions, realtime behavior, or preparing a release."
---
# Verification rules
- Define observable acceptance criteria before implementation.
- Test success, validation failure, unauthorized access, cross-tenant access, retries/duplicates and relevant reconnect/error cases.
- Use integration tests for PostgreSQL, auth, tenant/RLS, NATS/Centrifugo/LiveKit adapters when behavior depends on them.
- Do not rely only on mocks for authorization or persistence correctness.
- Run exact project scripts; report command and outcome. Never claim tests passed if not run.
- Never run down-migrations, `TRUNCATE`, `DROP`, bulk `DELETE`, or destructive test fixtures against the dev database (`tutorgrid`), dev B2 bucket, or shared dev user state; always target `tutorgrid_test` (`cmd/migrate -test` / `TUTORGRID_TEST_DATABASE_*`) and `TUTORGRID_TEST_STORAGE_*`, verifying the target name ends with `_test`.
- Add regression tests for bugs.
