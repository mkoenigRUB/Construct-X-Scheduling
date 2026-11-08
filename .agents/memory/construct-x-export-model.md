---
name: Construct-X export model
description: Semantic constraints to preserve when exporting the project's schedule and LV allocations.
---

When one source GAEB quantity split is distributed across several activities, emit a distinct Construct-X QuantitySplit for each activity allocation. Preserve the allocated quantity and link the export split to its source split; do not assign one Construct-X split to multiple activities. Only mark the exported position's splits exhaustive when the exported allocations sum to the full position quantity.

**Why:** The app can split a source allocation across activities, while the Construct-X schedule/BoQ link profile assigns a quantity split to at most one activity.

**How to apply:** Keep this mapping when extending the JSON exporter or adding another Construct-X exchange format. Export schedule dates at day precision without fabricating time-of-day values.
