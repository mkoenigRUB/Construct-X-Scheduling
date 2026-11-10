# Construct-X schedule task identifiers

Schedule exports identify each activity with a permanent URI in this form:

```text
https://www.construct-x.org/id/project/{projectId}/activity/{taskUid}
```

The `projectId` and `taskUid` path segments are percent-encoded when needed. These URIs are identifiers, not public links to the underlying schedule: the resolver does not expose project or activity details.

## Representations

The API resolver serves an activity identifier at:

```text
GET /api/id/project/{projectId}/activity/{taskUid}
```

It negotiates among:

- `text/html` (default for browsers): a human-readable identifier page.
- `application/ld+json` or `application/json`: an activity resource with its canonical `@id`, Construct-X schedule vocabulary type, and activity identifier.

The response varies by `Accept` and is cacheable for five minutes. Unknown requested formats receive `406 Not Acceptable`.

## Requirement for the official domain

The workspace API route is available under `/api`; it does not control the separately hosted `www.construct-x.org` site or its CloudFront routing. To make exported URIs open on the official domain, the domain owner must configure that site's web service to forward:

```text
/id/project/*/activity/*
```

to the corresponding API resolver path:

```text
/api/id/project/{projectId}/activity/{taskUid}
```

The proxy should preserve encoded path segments and the request's `Accept` header. Until that mapping is deployed on the official domain, requests to the exported `https://www.construct-x.org/id/...` URIs can still return the site's existing 404.
