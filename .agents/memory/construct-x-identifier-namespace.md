---
name: Construct-X identifier namespace
description: Namespace choice and compatibility rule for schedule task identifiers.
---

New Construct-X identifiers use `https://www.construct-x.org/id`, matching the official Construct-X domain and the identifier namespace referenced by the project's official shape files. Do not create a new `data.construct-x.org` subdomain without confirming it is configured; it did not resolve when this namespace was selected.

**Why:** The old `data.construct-x.example` host is reserved for examples. Existing saved task IRIs are shared references, so preserve them and accept their exact legacy generated form when matching refinements.

**How to apply:** Keep new IRI generation and export defaults on the official `/id` namespace. If the namespace host/path changes, retain compatibility for already stored or shared task references, and coordinate with the owner of the official site before treating identifiers as dereferenceable.

Resolver pages should publish only identifier metadata unless a public-data policy is established. The schedule database can contain project details that must not become public merely because task IRIs are dereferenceable.

**Why:** Stable public identifiers do not imply that the referenced project schedule is public.

**How to apply:** Keep the generic resolver independent of schedule records; have the official site's owner route `/id/...` requests to it before claiming official-domain links resolve.
