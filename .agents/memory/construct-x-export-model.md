---
name: Construct-X export model
description: Semantic constraints to preserve when exporting the project's schedule and LV allocations.
---

When one source GAEB quantity split is distributed across several activities, emit a distinct Construct-X QuantitySplit for each activity allocation. Preserve the allocated quantity and link the export split to its source split; do not assign one Construct-X split to multiple activities. Only mark the exported position's splits exhaustive when the exported allocations sum to the full position quantity.

**Why:** The app can split a source allocation across activities, while the Construct-X schedule/BoQ link profile assigns a quantity split to at most one activity.

**How to apply:** Keep this mapping when extending the JSON exporter or adding another Construct-X exchange format. Export schedule dates at day precision without fabricating time-of-day values.

For selected-task exports, include only the marked activities by default. Optional predecessor/successor context is limited to directly connected activities, and only precedence edges touching a marked activity are included. Do not recursively expand the context chain or silently add unselected parent summaries.

**Why:** The reference Planning Context is centered on a requested activity and includes explicitly relevant context (such as one predecessor), so consumers can request a focused, refined extract.

**How to apply:** Keep dependency context opt-in and one hop when extending selection, preview, or download behavior; preserve hierarchy only where the selected activities themselves contain it.

A `TaskRequested` notification is a separate transport envelope, not a `PlanningContext` with a prose description. Export the notification and its referenced PlanningContext as separate JSON resources; set `content.contextResource` to the exact PlanningContext `id`, and create one `Target` subject assignment per requested activity.

**Why:** The official doppelboden notification example separates routing metadata and task request semantics from the plan data resource.

**How to apply:** Keep the pair linked by the PlanningContext IRI. Do not substitute a free-text message for `notificationType`, `taskType`, or `subjectAssignments`.
