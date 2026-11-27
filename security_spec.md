# AXDOMAINS Firestore Security Specification (Phase 0)

## Data Invariants
1. A user document under `/users/{userId}` can only be read or written by the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`) or a verified admin.
2. User profiles must start with `credits == 0` upon creation; arbitrary client-side credit inflation above bounded increments is rejected, and authoritative credit verification happens on the backend API.
3. A domain registration under `/domains/{domainId}` must belong to `request.auth.uid == resource.data.ownerId`, must match RFC-1035 FQDN patterns, and cannot be created with `status == 'Active'` directly from unverified client writes without valid verification metadata.
4. A DNS record under `/domains/{domainId}/dns_records/{recordId}` can only be read or written if the caller owns the parent `/domains/{domainId}` document (verified via `get()`).
5. Credit transactions under `/credit_transactions/{txId}` are immutable audit records (`allow update, delete: if false` for non-admins) and must belong to `request.auth.uid`.
6. List queries on `/domains` and `/credit_transactions` must enforce `resource.data.ownerId == request.auth.uid` in the rules themselves.
7. Cloud-hosted AI websites under `/hosted_sites/{siteId}` are private to `ownerId == request.auth.uid` (or admin), enforce bounded HTML/prompt payload sizes, and require `createdAt == request.time` and `updatedAt == request.time`.
8. Cloud-synced shopping cart items under `/cart_items/{itemId}` can only be read, created, updated, or deleted by their `ownerId == request.auth.uid`, ensuring zero local phone/PC storage of user cart state.
9. Cloudflare edge settings under `/zone_settings/{domainId}` verify ownership against parent `/domains/$(domainId)` via `get()` and constrain `sslMode` and `securityLevel` to allowed enum values.
10. Domain purchase/renewal orders under `/orders/{orderId}` restrict `paymentStatus` to verified enum states (`pending_payment`, `paid`, `failed`, `unconfigured`, `refunded`, `refund_failed`), restrict `orderType` to `register` or `renew`, and lock `cart_items.provider` strictly to verified registrars (`hostinger`, `porkbun`).
11. Operational error logs (`order_events`), failed-order retry/refund controls, and submitted `abuse_reports` are accessible only to verified admin accounts (`strikezonebd@gmail.com`).

## Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read/write to `/users/user1`
2. Email spoofing: admin email present in token with `email_verified: false`
3. Shadow update on `/users/user1` adding an undeclared `isAdmin: true` ghost field
4. Resource poisoning: `/domains/<1500-char-id>` document ID exceeding 128 chars
5. Identity spoofing: user A creating `/domains/dom1` with `ownerId: "userB"`
6. Cross-user PII read: user A reading `/users/userB`
7. Blanket list scrape: querying `/domains` without `where('ownerId', '==', uid)`
8. Client timestamp forgery: creating `/domains/dom1` with backdated `createdAt` not equal to `request.time`
9. Parent ownership bypass: user A writing `/domains/domB/dns_records/rec1` where `domB` is owned by user B
10. Immortal field mutation: updating `ownerId` or `fqdn` or `createdAt` on an existing `/domains/dom1`
11. Unbounded array injection: setting `nameservers` on `/domains/dom1` with > 6 elements or non-string element
12. Ledger tampering: deleting or updating an existing `/credit_transactions/tx1` document
