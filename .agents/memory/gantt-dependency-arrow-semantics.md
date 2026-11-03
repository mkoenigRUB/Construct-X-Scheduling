---
name: Gantt dependency arrow semantics
description: Current interpretation and data-model limitation for schedule dependency arrows.
---

For now, Gantt arrows use a generic Finish-to-Start visual convention: draw a directed arrow from the predecessor's finish boundary to the successor's start boundary. This represents dependency direction, not the exact MS Project constraint.

**Why:** The current import and persisted task model preserve predecessor UIDs only; relationship types and lag are not represented. Rendering other relation types as if they were exact would misstate schedule logic.

**How to apply:** If dependency types, lags, or non-Finish-to-Start relations are added, extend the XML import, API, and stored task model before changing arrow endpoints or labels. Keep the existing interpretation generic until then.
