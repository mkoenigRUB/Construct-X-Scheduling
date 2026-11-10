---
name: API route integration tests
description: Runtime constraints for API tests that load route modules directly.
---

Bundle API route integration tests with esbuild instead of relying on Node's direct TypeScript stripping. Workspace packages use bundler-style extensionless imports, and API routes import Pino logging that needs the same worker plugin as the server build. Keep the database isolated by stubbing the Drizzle query methods and providing a nonconnecting test database URL.

**Why:** Node's TypeScript stripping does not resolve the project's extensionless workspace imports or mirror the API build's Pino worker handling.

**How to apply:** For tests that exercise real Express routes, bundle the test entry with the API build's esbuild/Pino setup, then run the bundle with Node's test runner.
