# TENACITY Hostel — Firestore Security Specification

## 1. Data Invariants
1. **Master Source of Truth**: Administrator access is granted ONLY to verified `m.phixy@gmail.com` or UIDs registered in `/admins/{uid}` (`email_verified == true`).
2. **PII Isolation**: Resident profiles (`/residents/{residentId}`), payments, pending payments, damages, and change requests are readable only by the administrator or the matching resident (`ownerUid == request.auth.uid` or verified matching `ownerEmail`/`email`).
3. **Immutable Double-Entry Ledger**: `/journal/{entryId}`, `/payments/{paymentId}`, `/damages/{damageId}`, `/expenses/{expenseId}`, `/reconciliations/{reconId}`, and `/auditLog/{logId}` forbid `delete`. Adjustments use balanced reversals.
4. **Pending Payment Isolation**: Residents may create `/pendingPayments` only with `status == 'Pending'`, `by == 'resident'`, positive `amt`, and their own `ownerUid`/`ownerEmail`. Only administrators can approve (creating `/payments` + `/journal`) or reject.
5. **Path & Size Hardening**: Every single-document operation (`get`, `create`, `update`, `delete`) enforces `isValidId(id)` matching `^[a-zA-Z0-9_\-]+$` (≤ 128 chars). Every string and array enforces explicit `.size()` bounds.

## 2. The "Dirty Dozen" Rejected Payloads
1. Unverified email claiming admin email (`email: "m.phixy@gmail.com", email_verified: false`) reading `/residents` -> `PERMISSION_DENIED`.
2. Non-admin resident creating `/admins/{uid}` to escalate privileges -> `PERMISSION_DENIED`.
3. Resident creating `/payments/{id}` directly (bypassing pending verification) -> `PERMISSION_DENIED`.
4. Resident submitting `/pendingPayments/{id}` with `status: "Approved"` or negative `amt: -50000` -> `PERMISSION_DENIED`.
5. Resident submitting `/pendingPayments/{id}` with someone else's `ownerUid` -> `PERMISSION_DENIED`.
6. Non-admin deleting a `/journal/{id}` or `/payments/{id}` entry -> `PERMISSION_DENIED`.
7. Admin or attacker writing a shadow field (`isVerified: true`) to `/config/hostel` -> `PERMISSION_DENIED`.
8. Resident listing `/residents` without scoping to own `email`/`ownerUid` -> `PERMISSION_DENIED`.
9. Oversized ID poisoning (`id` > 128 chars or containing `/`) on `/rooms/{roomId}` -> `PERMISSION_DENIED`.
10. Resident modifying `/residents/{id}` `rentalRate` or `room` or `plan` -> `PERMISSION_DENIED`.
11. Unauthenticated read/write to `/config/hostel` or `/expenses` -> `PERMISSION_DENIED`.
12. Creating `/journal/{id}` with fewer than 2 lines (`lines.size() < 2`) or > 20 lines -> `PERMISSION_DENIED`.
