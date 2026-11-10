---
name: Gantt dependency arrow semantics
description: Arrow geometry and accessible labels for schedule dependency types and lag.
---

Gantt and network-plan arrows show dependency direction. Their geometry remains a generic Finish-to-Start route (predecessor finish to successor start), so it does not encode the selected relationship type. Visible, keyboard-accessible labels and tooltips show the saved relationship type and any ISO-8601 lag.

**Why:** Relationship types can be Start-to-Start, Finish-to-Finish, and Start-to-Finish, but the current arrows still use one shared geometry. Treating that path as an exact constraint would misstate schedule logic.

**How to apply:** Keep the visible type/lag labels in sync with stored predecessor relationships. If arrow endpoints are changed to match each relationship type, update both Gantt and network views and add tests for all four types; do not imply that current arrow geometry already does so.
