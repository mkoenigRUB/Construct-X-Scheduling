---
name: GAEB LV display
description: Product scope and validation behavior for the project's GAEB X83 bill-of-quantities view.
---

Keep the saved GAEB LV view separate from the file-import controls. Its compact hierarchy shows titles and positions with ordinal number, short text, quantity/unit, and non-standard position type; long text is optional and prices are omitted. Start with top-level titles collapsed.

**Why:** The user requested an essential, collapsible LV overview alongside PSP and LBS.

**How to apply:** Preserve this scope when extending the project's GAEB screen. Do not add pricing or detailed text to the default rows without a user request.

Repeated GAEB ordinal numbers are not by themselves blocking errors. The official BVBS GAEB DA XML 3.3 construction-execution X83 certification fixture contains repeated numbers such as `001.001.0010` and `999.999.9999`; keep each item in its parent hierarchy and report repeats as warnings.

**Why:** Treating ordinal uniqueness as mandatory rejects the official public BVBS certification fixture and prevents its import.

**How to apply:** When changing GAEB validation, preserve repeated items by their unique entry IDs and hierarchy; do not reject the whole LV solely for duplicate ordinal numbers.
