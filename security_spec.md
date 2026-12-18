# Security Specification — Tirupati College of Engineering Admission CRM

## 1. Data Invariants
1. **Master Admin & Role Gate**: Only `arunkumarmarketonic@gmail.com` (verified email) or UIDs present in `/admins/{uid}` are Admins. Active counsellors in `/staff/{uid}` (`active == true`) are Staff. No client can self-assign `role` or `active` in `/admins` or `/staff`.
2. **PII Isolation**: Student/parent PII (`students`, `leads`, `admissions`, `applications`, `calls`, `conversations`, `appointments`, `followups`, `whatsapp_messages`, `notifications`, `calling_campaigns`, `activity_logs`) is never readable or listable by unauthenticated or non-staff users.
3. **Public Catalog Integrity**: `college_information`, `courses`, `course_fees`, `brochures` (where `published == true`), `appointment_slots`, and `settings/public_config` are publicly readable; `knowledge_base` is publicly readable ONLY where `resource.data.published == true`. Only Staff/Admins can mutate catalog records.
4. **Validated Public Intake**: Prospective students visiting from WhatsApp can submit `leads`, `appointments`, and `conversations` via strict `allow create` validators (exact key allowlists, string length bounds, phone regex, immutable initial status `'New Enquiry'` / `'Requested'`), without gaining read/update/delete access to any records.
5. **Double-Booking Prevention**: Public appointment booking atomically increments `appointment_slots/{slotId}.bookedCount` by `+1` only while `bookedCount <= maxCapacity` and `active == true`, restricted strictly to `['bookedCount', 'updatedAt']`.
6. **Temporal & ID Integrity**: All document IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and all `createdAt` / `updatedAt` timestamps on write match `request.time`.

## 2. "Dirty Dozen" Adversarial Payloads (Must Return `PERMISSION_DENIED`)
1. **Unverified Email Spoof**: Token has `email: "arunkumarmarketonic@gmail.com"` with `email_verified: false` attempting `list` on `/leads`.
2. **Self-Assigned Admin Privilege Escalation**: Signed-in non-admin user writing `/admins/{uid}` with `{ role: "super_admin", active: true }`.
3. **Self-Assigned Staff Escalation**: Signed-in user creating `/staff/{uid}` with `{ role: "counsellor", active: true }`.
4. **PII Blanket Read Scrape**: Unauthenticated or non-staff signed-in user calling `list` or `get` on `/students` or `/leads` or `/appointments`.
5. **Unpublished KB Draft Leak**: Unauthenticated user calling `get` or `list` on `/knowledge_base` where `published == false`.
6. **Shadow Field Injection on Lead Create**: Public user creating `/leads/{id}` with extra ghost field `{ isVerified: true, assignedCounsellorId: "hacker" }`.
7. **Status Shortcutting on Public Lead Create**: Public user creating `/leads/{id}` with `status: "Admitted"` instead of `"New Enquiry"`.
8. **Resource Exhaustion (1MB ID / String Poisoning)**: Creating `/leads/aaaaaa...` (200+ char ID) or `studentName` > 120 chars.
9. **Slot Capacity Bypass**: Updating `/appointment_slots/{slotId}` to set `maxCapacity: 999` or decrementing `bookedCount` as an unauthenticated user.
10. **Integration Settings Secret/Webhook Tampering**: Non-admin staff reading or updating `/settings/integrations`.
11. **Activity Log Tampering / Deletion**: Staff or public user attempting `update` or `delete` on `/activity_logs/{logId}`.
12. **Timestamp Forgery**: Client submitting `createdAt` from the past instead of server `request.time`.
