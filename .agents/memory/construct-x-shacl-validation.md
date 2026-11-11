---
name: Construct-X SHACL validation
description: Compatibility notes for validating official Construct-X Turtle profiles with the browser-side SHACL engine.
---
Keep the vendored Construct-X Turtle profiles as upstream references. Normalize only the in-memory shape graph: shacl-engine/Comunica needs separate targeted shapes for multiple `sh:sparql` constraints, and focus-bound aggregate queries must not keep `$this` in `GROUP BY` or `SELECT`.

**Why:** the engine merges multiple SPARQL constraints on one node shape and its bound-variable handling rejects `$this` in grouped projections; applying the official rules unmodified caused false violations or query errors.

**How to apply:** when upgrading the Construct-X profiles or SHACL engine, rerun the positive and negative validation tests. Verify any rewritten query remains equivalent for one focus node before changing the normalizer.

The Notification Content 0.1.1 profile has nested aggregate/HAVING queries that the current runtime normalizer does not handle; adding that Turtle file to the shared shape sources caused a Comunica parse error. Task-request export currently validates its required JSON envelope rules separately while the referenced PlanningContext uses the pinned SHACL profiles.

**Why:** The upstream notification file is an API envelope rather than the app's existing entity-list PlanningContext shape, and its SPARQL constraints exercise a query form not covered by the current validator normalization.

**How to apply:** Before enabling this profile in the runtime validator, add a positive and negative TaskRequested SHACL test and update the query normalization without changing the upstream profile file.
