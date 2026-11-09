---
name: Construct-X SHACL validation
description: Compatibility notes for validating official Construct-X Turtle profiles with the browser-side SHACL engine.
---
Keep the vendored Construct-X Turtle profiles as upstream references. Normalize only the in-memory shape graph: shacl-engine/Comunica needs separate targeted shapes for multiple `sh:sparql` constraints, and focus-bound aggregate queries must not keep `$this` in `GROUP BY` or `SELECT`.

**Why:** the engine merges multiple SPARQL constraints on one node shape and its bound-variable handling rejects `$this` in grouped projections; applying the official rules unmodified caused false violations or query errors.

**How to apply:** when upgrading the Construct-X profiles or SHACL engine, rerun the positive and negative validation tests. Verify any rewritten query remains equivalent for one focus node before changing the normalizer.
