# Connecting the catering platform to real systems through a wrapper API

## 1. Target shape

```
 Guest web link / Waiter / Kitchen / Portal  (this app)
                    │  HTTPS, user token
                    ▼
        Catering backend (today: Supabase SQL functions)
                    │  server-to-server only (never from the browser)
                    ▼
        WRAPPER API  — owned by Altanfeethi IT, hosted in their cloud
        (API gateway + small adapter service)
          ├─ CRM adapter        (contacts, check-ins, ntw_externalbooking, ntw_waiterrequest)
          ├─ Mobile app adapter (member sessions, push to the ALTANFEETHI app)
          ├─ HAYAK adapter      (escalation cases)
          ├─ SMS adapter        (OTP + status texts)
          └─ DW adapter         (reporting feed)
                    │
                    ▼
        Real APIs: CRM / mobile backend / HAYAK / SMS gateway / data warehouse
```

Rules:
1. **The browser never calls a real API.** Only the catering backend calls the wrapper, with a machine identity.
2. **The wrapper is the only thing that knows the real APIs.** It translates our 15-interface contract (see *Integration → contract* in the portal) into calls to the real systems. If a real API changes, only its adapter changes.
3. **Every adapter has two drivers: `mock` and `real`,** chosen per environment and per terminal by a flag. Today everything runs on `mock` (the data in this POC).

## 2. Which environment to connect to

| Stage | Connect to | Data flow | Goal |
|---|---|---|---|
| 0. Now | Mocks (this POC) | — | Agree the contract (OpenAPI) with IT |
| 1. Dev | Real systems' **DEV/sandbox** | Read + write | Prove each adapter end to end |
| 2. UAT | Real systems' **UAT** | Read + write, test members only | Business sign-off, security testing |
| 3. Prod — shadow | **Prod, read-only** | Reads only; writes go to a log, not to prod | Prove real data shapes and volumes with zero side effects |
| 4. Prod — pilot | Prod, read + write | One lounge, a few tables, internal staff first | Real service under watch, with a kill switch |
| 5. Rollout | Prod | Lounge by lounge | — |

**Do not connect this POC to production directly.** The POC holds demo data and broad demo accounts; production needs the gates below first.

## 3. Trying production without affecting it ("infra and security won't get mad")
- **Separate identity per environment:** an OAuth 2.0 client-credentials app for the wrapper, with *read-only scopes* in the shadow stage. No shared passwords, no personal accounts.
- **Secrets live in a vault** (e.g. Azure Key Vault / Supabase Vault). Never in the frontend or in Git.
- **Network:** the wrapper sits behind the API gateway, with an IP allowlist or private endpoint toward the real APIs. Rate limits are set per client.
- **Shadow mode:** reads come from prod and writes are recorded as "would have sent" with their payload, then compared with what the mock did. Nothing changes in prod.
- **Feature flags and a kill switch** per terminal and per adapter, switchable in seconds without a deploy.
- **Idempotency keys and signatures** on every write (already built: signed events with rotating keys, duplicates ignored, out-of-order safe).
- **Circuit breaker and timeouts:** if a real API is slow or down, the guest still gets a clear message and staff are alerted. The real system is never hammered with retries.
- **Least data:** send only what each call needs. Mask mobile numbers in logs, and keep audit logs of every call.
- **Compliance:** personal data must stay in-Kingdom under the PDPL. The POC database runs in a non-KSA region, so production data should live in a KSA region or in Altanfeethi's own cloud. Review against NCA controls with the security team.
- **Before writes in prod:** threat model, penetration test, load test against UAT, a rollback plan, and an on-call owner.

## 4. Practical first steps
1. Turn the contract table into an OpenAPI file and review it with IT (owners: catering team + IT integration).
2. IT creates DEV credentials for the wrapper and gives sandbox endpoints for CRM, SMS and HAYAK.
3. We add a `real` driver per adapter behind a flag, starting with read-only calls (member lookup, check-in status, menu sync).
4. Run the shadow stage on prod for a week, then pilot one lounge.
