<div align="center">

# MediFlow Backend

**Multi-Branch Healthcare & Diagnostic Center REST API**

Built with **Node.js**, **Express 5**, **TypeScript 6**, **PostgreSQL**, **Prisma 7**, and **Zod**

![Node.js](https://img.shields.io/badge/Node.js-24+-134a42?style=for-the-badge&logo=node.js&logoColor=faf9f6)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-134a42?style=for-the-badge&logo=typescript&logoColor=faf9f6)
![Express](https://img.shields.io/badge/Express-5.3-134a42?style=for-the-badge&logo=express&logoColor=faf9f6)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-14+-134a42?style=for-the-badge&logo=postgresql&logoColor=faf9f6)
![Prisma](https://img.shields.io/badge/Prisma-7.10-134a42?style=for-the-badge&logo=prisma&logoColor=faf9f6)
![Tests](https://img.shields.io/badge/Tests-14%20passing-134a42?style=for-the-badge)

[**Live Frontend**](https://mediflow.apponislam.top) · [**Live API**](https://mediflowapi.apponislam.top) · [**Swagger UI**](https://mediflowapi.apponislam.top/api/docs) · [**OpenAPI JSON**](https://mediflowapi.apponislam.top/api/docs/openapi.json) · [**Health Check**](https://mediflowapi.apponislam.top/health)

</div>

---

## Table of Contents

- [Live Deployment](#-live-deployment)
- [What MediFlow Solves](#-what-mediflow-solves)
- [System Architecture](#-system-architecture)
- [End-to-End Business Workflow](#-end-to-end-business-workflow)
- [Database Schema & Full ERD](#-database-schema--full-erd)
- [Role-Based Access Matrix](#-role-based-access-matrix)
- [Security, Concurrency & Reliability](#-security-concurrency--reliability)
- [API Reference (71 Routes)](#-api-reference-71-routes)
- [Project Structure](#-project-structure)
- [Quick Start (Local Setup)](#-quick-start-local-setup)
- [Environment Variables](#-environment-variables)
- [Demo Accounts](#-demo-accounts)
- [Automated Testing](#-automated-testing)
- [Known Limitations & Roadmap](#-known-limitations--roadmap)

---

## Live Deployment

Hosted securely over automatic HTTPS using **Cloudflare Tunnel** (no exposed router ports required).

| Service | Live URL | Local Origin |
| --- | --- | --- |
| **Frontend Web App** | https://mediflow.apponislam.top | `http://localhost:3000` |
| **Backend REST API** | https://mediflowapi.apponislam.top | `http://localhost:5000` |
| **Swagger UI (Interactive)** | https://mediflowapi.apponislam.top/api/docs | `http://localhost:5000/api/docs` |
| **OpenAPI 3.0 JSON (Postman)** | https://mediflowapi.apponislam.top/api/docs/openapi.json | `http://localhost:5000/api/docs/openapi.json` |
| **Health Endpoint** | https://mediflowapi.apponislam.top/health | `http://localhost:5000/health` |

---

## What MediFlow Solves

| Real-World Problem | MediFlow Solution |
| --- | --- |
| Patients re-registering at every branch | Single global `Patient` record (`MF-YYYY-XXXXXXXX`) with duplicate name + phone guard |
| Double-booked appointment slots | PostgreSQL `UNIQUE` index on `Appointment.activeSlotKey` (cleared to `NULL` on cancel/reschedule/no-show) |
| Long waits & missed turns | Live `QueueEntry` board with current serving serial, ahead count, and dynamic ETA (`avgConsultMinutes`) |
| Unannounced doctor schedule changes | Single-date `ScheduleException` overrides auto-notify affected patients in-app + via email |
| Undelivered or inaccessible lab reports | Shared sample barcodes, separated entry/approval workflow, private report upload, authenticated download & ready alerts |
| Simultaneous edits & zero accountability | Optimistic locking (`version`) on contested entities + append-only, read-only `AuditLog` |
| Manual billing, partial payments & refunds | Decimal-safe `Invoice` / `Payment` / `Refund` ledger with `idempotencyKey`, overpayment guard & separation of duties |
| Sensitive patient data exposure | UUID primary keys, 8-role RBAC, branch-level staff scoping, private report storage & `ACCESS_SENSITIVE` audit logging |

---

## System Architecture

```mermaid
flowchart TB
    Client["Next.js Frontend<br/>mediflow.apponislam.top"]
    CF["Cloudflare Tunnel (HTTPS)"]
    API["Express 5 API Server<br/>Helmet · CORS · Rate Limiter"]
    Auth["JWT Auth + RBAC +<br/>Branch Scoping Middleware"]
    Modules["11 Domain Modules<br/>(Zod Validation · Services · Controllers)"]
    Prisma["Prisma 7 ORM<br/>(@prisma/adapter-pg)"]
    PG[("PostgreSQL<br/>20 Models · 20 Enums")]
    Files["Private Disk Storage<br/>uploads/private/reports/"]
    Mail["Email Service<br/>Nodemailer / Resend"]

    Client --> CF --> API --> Auth --> Modules
    Modules --> Prisma --> PG
    Modules --> Files
    Modules --> Mail
```

---

## End-to-End Business Workflow

```mermaid
flowchart LR
    A["Patient Register / Walk-In<br/>(Unified MRN)"] --> B["Branches &<br/>Doctor Slots"]
    B --> C["Book Appointment<br/>(activeSlotKey UNIQUE)"]
    C --> D["Check-In<br/>(Atomic Serial)"]
    D --> E["Live Queue<br/>(Serial & ETA)"]
    E --> F["Consultation &<br/>MedicalRecord"]
    F --> G["LabOrder &<br/>Sample Barcode"]
    G --> H["Report Entry &<br/>Private Upload"]
    H --> I["Separate Approval<br/>& Publish"]
    I --> J["Patient Download<br/>& Alert"]
    C --> K["Invoice &<br/>Partial Payments"]
    G --> K
    K --> L["Refund Request<br/>& Approval"]
    F -.-> M["Immutable AuditLog"]
    I -.-> M
    K -.-> M
    L -.-> M
```

---

## Database Schema & Full ERD

> **20 relational models · 20 enums · PostgreSQL · native UUID keys · `Decimal(12, 2)` money fields**

```mermaid
erDiagram
    BRANCH {
        uuid id PK
        string name
        string code UK
        string address
        string phone
        string email
        boolean isActive
        datetime createdAt
    }

    USER {
        uuid id PK
        string name
        string email UK
        string phone UK
        string password
        enum role
        enum status
        uuid branchId FK
        boolean isEmailVerified
        boolean isDeleted
        datetime lastLogin
    }

    PATIENT {
        uuid id PK
        string patientCode UK
        uuid userId FK
        string name
        string phone
        string email
        date dateOfBirth
        enum gender
        string bloodGroup
        string allergies
        string emergencyContact
        boolean isDeleted
    }

    DOCTOR {
        uuid id PK
        uuid userId FK
        string specialization
        string qualification
        string licenseNumber UK
        decimal consultationFee
        int avgConsultMinutes
        boolean isActive
    }

    DOCTOR_SCHEDULE {
        uuid id PK
        uuid doctorId FK
        uuid branchId FK
        enum dayOfWeek
        string startTime
        string endTime
        int slotDuration
        decimal consultationFee
        string roomNumber
        boolean isActive
    }

    SCHEDULE_EXCEPTION {
        uuid id PK
        uuid doctorId FK
        uuid branchId FK
        date exceptionDate
        enum type
        string overrideStartTime
        string overrideEndTime
        string reason
        datetime patientsNotifiedAt
        uuid createdById FK
    }

    APPOINTMENT {
        uuid id PK
        string appointmentCode UK
        uuid patientId FK
        uuid doctorId FK
        uuid branchId FK
        date appointmentDate
        string startTime
        string endTime
        int serialNumber
        string activeSlotKey UK
        enum status
        decimal feeSnapshot
        uuid rescheduledFromId FK
        int version
    }

    QUEUE_ENTRY {
        uuid id PK
        uuid appointmentId FK
        uuid branchId FK
        uuid doctorId FK
        date queueDate
        int serialNumber
        enum status
        enum priority
        int estimatedWaitMinutes
        datetime calledAt
        datetime startedAt
        datetime completedAt
    }

    MEDICAL_RECORD {
        uuid id PK
        uuid appointmentId FK
        uuid patientId FK
        uuid doctorId FK
        uuid branchId FK
        json vitals
        string symptoms
        string diagnosis
        string prescription
        date followUpDate
    }

    DIAGNOSTIC_TEST {
        uuid id PK
        string code UK
        string name
        string category
        string sampleType
        decimal price
        int turnaroundHours
        json referenceRanges
        boolean isActive
    }

    LAB_ORDER {
        uuid id PK
        string orderCode UK
        uuid patientId FK
        uuid branchId FK
        uuid doctorId FK
        uuid createdById FK
        enum priority
        enum status
        datetime expectedReadyAt
        datetime deliveredAt
        int version
    }

    SAMPLE {
        uuid id PK
        string sampleCode UK
        uuid labOrderId FK
        uuid branchId FK
        string sampleType
        enum status
        uuid collectedById FK
        datetime collectedAt
        datetime receivedAt
        string rejectionReason
    }

    LAB_ORDER_ITEM {
        uuid id PK
        uuid labOrderId FK
        uuid diagnosticTestId FK
        uuid sampleId FK
        decimal unitPrice
        enum status
        int version
    }

    DIAGNOSTIC_REPORT {
        uuid id PK
        string reportCode UK
        uuid labOrderItemId FK
        json result
        string remarks
        string fileUrl
        boolean isAbnormal
        boolean isCritical
        enum status
        uuid enteredById FK
        uuid approvedById FK
        datetime approvedAt
        datetime publishedAt
        int version
    }

    INVOICE {
        uuid id PK
        string invoiceNumber UK
        uuid patientId FK
        uuid branchId FK
        uuid appointmentId FK
        uuid labOrderId FK
        decimal subtotal
        decimal discount
        decimal total
        decimal paidAmount
        decimal refundedAmount
        decimal dueAmount
        enum status
        uuid createdById FK
        int version
    }

    INVOICE_ITEM {
        uuid id PK
        uuid invoiceId FK
        uuid diagnosticTestId FK
        string description
        int quantity
        decimal unitPrice
        decimal total
    }

    PAYMENT {
        uuid id PK
        string paymentNumber UK
        uuid invoiceId FK
        uuid branchId FK
        decimal amount
        enum method
        enum status
        string transactionId
        string idempotencyKey UK
        uuid receivedById FK
        datetime paidAt
    }

    REFUND {
        uuid id PK
        string refundNumber UK
        uuid invoiceId FK
        uuid paymentId FK
        uuid branchId FK
        decimal amount
        string reason
        enum status
        string idempotencyKey UK
        uuid requestedById FK
        uuid approvedById FK
        datetime processedAt
    }

    NOTIFICATION {
        uuid id PK
        uuid userId FK
        uuid patientId FK
        enum channel
        enum type
        string title
        string message
        enum status
        boolean isRead
        string dedupeKey UK
        datetime readAt
    }

    AUDIT_LOG {
        uuid id PK
        uuid userId FK
        uuid branchId FK
        enum action
        string entity
        string entityId
        json oldValues
        json newValues
        string reason
        string ipAddress
        datetime createdAt
    }

    BRANCH ||--o{ USER : "employs"
    USER ||--o| PATIENT : "links"
    USER ||--o| DOCTOR : "links"

    DOCTOR ||--o{ DOCTOR_SCHEDULE : "schedules"
    BRANCH ||--o{ DOCTOR_SCHEDULE : "hosts"
    DOCTOR ||--o{ SCHEDULE_EXCEPTION : "overrides"
    BRANCH ||--o{ SCHEDULE_EXCEPTION : "applies"
    USER ||--o{ SCHEDULE_EXCEPTION : "creates"

    PATIENT ||--o{ APPOINTMENT : "books"
    DOCTOR ||--o{ APPOINTMENT : "consults"
    BRANCH ||--o{ APPOINTMENT : "hosts"
    APPOINTMENT ||--o| APPOINTMENT : "rescheduledFrom"
    APPOINTMENT ||--o| QUEUE_ENTRY : "checks into"
    BRANCH ||--o{ QUEUE_ENTRY : "tracks"
    DOCTOR ||--o{ QUEUE_ENTRY : "serves"
    APPOINTMENT ||--o| MEDICAL_RECORD : "produces"
    PATIENT ||--o{ MEDICAL_RECORD : "owns"
    DOCTOR ||--o{ MEDICAL_RECORD : "writes"
    BRANCH ||--o{ MEDICAL_RECORD : "recorded at"

    PATIENT ||--o{ LAB_ORDER : "undergoes"
    BRANCH ||--o{ LAB_ORDER : "processes"
    DOCTOR ||--o{ LAB_ORDER : "orders"
    USER ||--o{ LAB_ORDER : "creates"
    LAB_ORDER ||--o{ LAB_ORDER_ITEM : "contains"
    DIAGNOSTIC_TEST ||--o{ LAB_ORDER_ITEM : "defines"
    LAB_ORDER ||--o{ SAMPLE : "collects"
    BRANCH ||--o{ SAMPLE : "stores"
    USER ||--o{ SAMPLE : "collects"
    SAMPLE ||--o{ LAB_ORDER_ITEM : "shared by"
    LAB_ORDER_ITEM ||--o| DIAGNOSTIC_REPORT : "generates"
    USER ||--o{ DIAGNOSTIC_REPORT : "enters"
    USER ||--o{ DIAGNOSTIC_REPORT : "approves"

    PATIENT ||--o{ INVOICE : "billed"
    BRANCH ||--o{ INVOICE : "issues"
    APPOINTMENT ||--o| INVOICE : "bills"
    LAB_ORDER ||--o| INVOICE : "bills"
    USER ||--o{ INVOICE : "creates"
    INVOICE ||--o{ INVOICE_ITEM : "contains"
    DIAGNOSTIC_TEST ||--o{ INVOICE_ITEM : "references"
    INVOICE ||--o{ PAYMENT : "paid by"
    BRANCH ||--o{ PAYMENT : "collects"
    USER ||--o{ PAYMENT : "receives"
    INVOICE ||--o{ REFUND : "refunded via"
    PAYMENT ||--o{ REFUND : "reverses"
    BRANCH ||--o{ REFUND : "processes"
    USER ||--o{ REFUND : "requests"
    USER ||--o{ REFUND : "approves"

    USER ||--o{ NOTIFICATION : "receives"
    PATIENT ||--o{ NOTIFICATION : "notified"
    USER ||--o{ AUDIT_LOG : "actor"
    BRANCH ||--o{ AUDIT_LOG : "scoped to"
```

<details>
<summary><strong>View all 20 Prisma Enums</strong></summary>

`UserRole` · `UserStatus` · `Gender` · `DayOfWeek` · `ScheduleExceptionType` · `AppointmentStatus` · `QueueStatus` · `QueuePriority` · `LabOrderStatus` · `LabPriority` · `SampleStatus` · `ReportStatus` · `InvoiceStatus` · `PaymentMethod` · `PaymentStatus` · `RefundStatus` · `NotificationChannel` · `NotificationType` · `NotificationStatus` · `AuditAction`

</details>

---

## Role-Based Access Matrix

| Role | Created Via | Key Permissions |
| --- | --- | --- |
| `SUPER_ADMIN` | Startup seed (`.env`) | Full system access across all branches, create/delete `ADMIN` |
| `ADMIN` | `POST /api/v1/auth/staff` *(SUPER_ADMIN only)* | Manage branches, doctors, staff, dashboard, audit logs |
| `DOCTOR` | `POST /api/v1/doctors` *(admin)* | Own schedules, exceptions, appointments, queue, medical records, treating-patient reports |
| `RECEPTIONIST` | `POST /api/v1/auth/staff` *(admin)* | Walk-in patients, bookings, check-ins, live queue, schedule overrides, invoices & payments |
| `LAB_TECHNICIAN` | `POST /api/v1/auth/staff` *(admin)* | Lab orders, sample barcodes, draft/submit reports, upload report files *(cannot self-approve)* |
| `LAB_MANAGER` | `POST /api/v1/auth/staff` *(admin)* | Manage diagnostic test catalog + review, approve & publish lab reports |
| `ACCOUNTANT` | `POST /api/v1/auth/staff` *(admin)* | Invoices, payments, refund approvals *(cannot self-approve)*, financial & dashboard summaries |
| `PATIENT` | `POST /api/v1/auth/register` *(public)* | Own profile, appointments, live queue ETA, approved report downloads, invoices & notifications |

---

## Security, Concurrency & Reliability

- **Zero Double-Booking:** `Appointment.activeSlotKey` holds `"${doctorId}:${branchId}:${YYYY-MM-DD}:${startTime}"` while active and `NULL` on cancel/reschedule/no-show. PostgreSQL enforces uniqueness on non-null values even under concurrent requests (`P2002` → `409 Conflict`).
- **Optimistic Concurrency Locking:** Integer `version` column on `Appointment`, `LabOrder`, `LabOrderItem`, `DiagnosticReport`, and `Invoice` catches conflicting simultaneous edits with `409 Conflict`.
- **Separation of Duties:** Report enterers cannot approve their own reports; refund requesters cannot approve their own refunds (`SUPER_ADMIN` exempt).
- **Private Report Storage:** Files are saved to `<UPLOAD_DIR>/private/reports/` (never exposed via `express.static`), with UUID filenames, strict MIME + extension allowlists, path-traversal protection (`resolveSafeUploadPath`), automatic cleanup on DB errors, and `ACCESS_SENSITIVE` audit logging on every download.
- **Branch Isolation:** Staff assigned to a `branchId` are restricted to their own branch across appointments, queues, lab orders, samples, reports, and billing. Staff with `branchId = null` can float across branches.
- **Token Security & Revocation:** `HS256` JWT pinning, `httpOnly` refresh cookies (`sameSite: "none"` + `secure: true` in production for cross-domain deploys), SHA-256 refresh-token revocation on logout, and single-use password-reset tokens invalidated automatically via a password-hash suffix (`pwdTag`).
- **Rate Limiting & Safe Errors:** Per-IP rate limiting (`15 req / 15 min` on auth routes, `300 req / 15 min` on `/api/v1`), Helmet headers, CORS allowlist, Zod validation, fail-fast DB startup check (`SELECT 1`), and production-safe error responses that hide stack traces and DB internals.

---

## API Reference (71 Routes)

Interactive docs with **Try It Out** are available at [**`/api/docs`**](https://mediflowapi.apponislam.top/api/docs). Import [**`/api/docs/openapi.json`**](https://mediflowapi.apponislam.top/api/docs/openapi.json) directly into Postman.

<details>
<summary><strong>Expand complete endpoint table (all 11 modules)</strong></summary>

### System
| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| `GET` | `/` | Public | Dark botanical MediFlow status page |
| `GET` | `/health` | Public | Live health check |
| `GET` | `/api/docs` | Public | Interactive Swagger UI |
| `GET` | `/api/docs/openapi.json` | Public | OpenAPI 3.0.3 spec |

### Auth (`/api/v1/auth`)
| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| `POST` | `/register` | Public | Forces `PATIENT` + creates unified MRN *(rate-limited)* |
| `POST` | `/login` | Public | Returns access JWT + `httpOnly` refresh cookie *(rate-limited)* |
| `GET` / `POST` | `/verify-email` | Public | Verifies email token |
| `POST` | `/resend-verification` | Public | Resends verification email *(rate-limited)* |
| `POST` | `/refresh-token` | Public | Rejects revoked tokens *(rate-limited)* |
| `POST` | `/forgot-password` | Public | Enumeration-safe single-use reset link *(rate-limited)* |
| `POST` | `/reset-password` | Public | Resets password & invalidates token *(rate-limited)* |
| `GET` | `/verify-new-email` | Public | Confirms email update |
| `GET` | `/me` | Auth | Current user profile |
| `POST` | `/logout` | Auth | Revokes refresh token & clears cookie |
| `PATCH` | `/profile` | Auth | Update own name/phone |
| `POST` | `/change-password` | Auth | Change password |
| `POST` | `/update-email` | Auth | Request email change |
| `DELETE` | `/me` | Auth | Soft-deactivate own account |
| `GET` | `/staff` | Auth | `SUPER_ADMIN`, `ADMIN` — list staff from DB |
| `POST` | `/staff` | Auth | `SUPER_ADMIN`, `ADMIN` — create staff (`ADMIN` requires `SUPER_ADMIN`) |
| `DELETE` | `/:userId` | Auth | `SUPER_ADMIN`, `ADMIN` (`ADMIN` cannot delete `ADMIN`/`SUPER_ADMIN`) |

### Branches (`/api/v1/branches`)
| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| `GET` | `/` | Opt-Auth | Active only for public; `?includeInactive=true` requires admin |
| `GET` | `/:id` | Public | Branch details |
| `GET` | `/:id/summary` | Auth | `SUPER_ADMIN`, `ADMIN`, `ACCOUNTANT` |
| `POST` | `/` | Auth | `SUPER_ADMIN`, `ADMIN` (`code` auto-generates if omitted) |
| `PATCH` | `/:id` | Auth | `SUPER_ADMIN`, `ADMIN` |

### Patients (`/api/v1/patients`)
| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| `GET` | `/me` | Auth | `PATIENT` |
| `GET` | `/` | Auth | Staff — global search across branches |
| `POST` | `/` | Auth | `SUPER_ADMIN`, `ADMIN`, `RECEPTIONIST` — duplicate guard |
| `GET` | `/:id` | Auth | Staff + owning `PATIENT` (logs `ACCESS_SENSITIVE`) |
| `PATCH` | `/:id` | Auth | `SUPER_ADMIN`, `ADMIN`, `RECEPTIONIST`, owning `PATIENT` |

### Doctors (`/api/v1/doctors`)
| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| `GET` | `/` | Public | Search/filter active doctors & schedules |
| `GET` | `/:id` | Public | Doctor profile, schedules & upcoming exceptions |
| `GET` | `/:id/slots` | Public | Available slots (`?branchId=&date=YYYY-MM-DD`) |
| `POST` | `/` | Auth | `SUPER_ADMIN`, `ADMIN` — creates `User` + `Doctor` atomically |
| `PATCH` | `/:id` | Auth | `SUPER_ADMIN`, `ADMIN` |
| `POST` | `/:id/schedules` | Auth | `SUPER_ADMIN`, `ADMIN`, `DOCTOR` *(own only)* |
| `POST` | `/:id/exceptions` | Auth | `SUPER_ADMIN`, `ADMIN`, `DOCTOR`, `RECEPTIONIST` *(auto-notifies patients)* |

### Appointments (`/api/v1/appointments`)
| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| `POST` | `/` | Auth | `SUPER_ADMIN`, `ADMIN`, `RECEPTIONIST`, `PATIENT` (`activeSlotKey` lock) |
| `GET` | `/` | Auth | Auto-scoped for `PATIENT` & `DOCTOR` |
| `GET` | `/:id` | Auth | Branch/owner checked |
| `PATCH` | `/:id/cancel` | Auth | Releases `activeSlotKey` |
| `POST` | `/:id/reschedule` | Auth | Atomic cancel + new slot reservation |
| `PATCH` | `/:id/check-in` | Auth | `SUPER_ADMIN`, `ADMIN`, `RECEPTIONIST` (assigns `QueueEntry`) |
| `PATCH` | `/:id/status` | Auth | `SUPER_ADMIN`, `ADMIN`, `DOCTOR`, `RECEPTIONIST` (`version` check) |
| `PUT` | `/:id/medical-record` | Auth | `SUPER_ADMIN`, `ADMIN`, `DOCTOR` *(own patients)* |

### Live Queue (`/api/v1/queue`)
| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| `GET` | `/live` | Opt-Auth | Masks patient names/codes on public views |
| `GET` | `/me` | Auth | `PATIENT` — serial, patients ahead & ETA |
| `PATCH` | `/:id/status` | Auth | `SUPER_ADMIN`, `ADMIN`, `DOCTOR`, `RECEPTIONIST` (branch checked) |

### Diagnostics (`/api/v1/diagnostics`)
| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| `GET` | `/tests` | Public | Active test catalog |
| `POST` | `/tests` | Auth | `SUPER_ADMIN`, `ADMIN`, `LAB_MANAGER` |
| `GET` | `/my-reports` | Auth | `PATIENT` — approved/published reports |
| `POST` | `/orders` | Auth | Lab order with `unitPrice` snapshots |
| `GET` | `/orders/:orderId` | Auth | Branch/owner checked *(blocks `ACCOUNTANT`)* |
| `POST` | `/orders/:orderId/samples` | Auth | Shared barcode sample creation |
| `PATCH` | `/samples/:sampleId/status` | Auth | Sample lifecycle update |
| `PUT` | `/order-items/:itemId/report` | Auth | Enter/submit lab report |
| `POST` | `/reports/:reportId/file` | Auth | Private file upload (`multipart/form-data`, field `file`) |
| `PATCH` | `/reports/:reportId/review` | Auth | Approve/reject/revise *(enterer ≠ approver)* |
| `GET` | `/reports/:reportId/download` | Auth | Owning patient / treating doctor / branch lab staff *(logs `ACCESS_SENSITIVE`)* |

### Billing (`/api/v1/billing`)
| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| `GET` | `/summary` | Auth | `SUPER_ADMIN`, `ADMIN`, `ACCOUNTANT` |
| `POST` | `/invoices` | Auth | `SUPER_ADMIN`, `ADMIN`, `ACCOUNTANT`, `RECEPTIONIST` |
| `GET` | `/invoices` | Auth | Auto-scoped for `PATIENT` |
| `GET` | `/invoices/:id` | Auth | Branch/owner checked |
| `POST` | `/invoices/:id/payments` | Auth | Partial/full payment (`idempotencyKey`, overpayment guard) |
| `POST` | `/invoices/:id/refunds` | Auth | Refund request (`idempotencyKey`, balance guard) |
| `PATCH` | `/refunds/:refundId/review` | Auth | `SUPER_ADMIN`, `ADMIN`, `ACCOUNTANT` *(requester ≠ approver)* |

### Notifications (`/api/v1/notifications`)
| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| `GET` | `/` | Auth | Own notifications + `meta.unreadCount` |
| `PATCH` | `/read-all` | Auth | Mark all own notifications read |
| `PATCH` | `/:id/read` | Auth | Mark single own notification read |

### Dashboard (`/api/v1/dashboard`) & Audit Logs (`/api/v1/audit-logs`)
| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| `GET` | `/dashboard/overview` | Auth | `SUPER_ADMIN`, `ADMIN`, `ACCOUNTANT` (KPIs + branch breakdown) |
| `GET` | `/audit-logs` | Auth | `SUPER_ADMIN`, `ADMIN` — append-only, filterable |
| `GET` | `/audit-logs/:id` | Auth | `SUPER_ADMIN`, `ADMIN` |

</details>

---

## Project Structure

```text
mediflow-backend/
├── prisma/
│   ├── schema.prisma              # 20 models, 20 enums (PostgreSQL, Prisma 7)
│   └── migrations/                # Versioned SQL migrations
├── public/
│   └── index.html                 # Dark botanical status page
├── src/
│   ├── app.ts                     # Express app, Helmet, CORS, rate limit, /api/docs, /health
│   ├── server.ts                  # SELECT 1 startup check, idempotent seeds, graceful shutdown
│   ├── docs/openapi.json          # OpenAPI 3.0.3 spec (1-to-1 with all 71 routes)
│   ├── app/
│   │   ├── config/index.ts        # Zod-validated env config
│   │   ├── lib/
│   │   │   ├── prisma.ts          # Singleton PrismaClient (@prisma/adapter-pg)
│   │   │   ├── branchAccess.ts    # Branch isolation guard for assigned staff
│   │   │   └── tokenRevocation.ts # SHA-256 refresh token revocation store
│   │   ├── middlewares/           # auth, checkAuth, authorized, validateRequest, rateLimit, upload
│   │   ├── routes/index.ts        # Central /api/v1 router
│   │   └── modules/               # auth, branch, patient, doctor, appointment, queue,
│   │                              # diagnostic, billing, notification, dashboard, auditLog
│   ├── errors/                    # ApiError, globalErrorhandler, handlePrismaError, handleZodError, notFound
│   ├── types/                     # error.ts, global.d.ts
│   └── utils/                     # catchAsync, emailTemplates, jwtHelper, nodemailer, sendMail, sendResponse
├── tests/
│   ├── app.test.ts                # HTTP integration tests (health, docs, 401/400/404/429, private uploads)
│   └── security.test.ts           # Unit tests (revocation, branch scoping, traversal, Prisma/Zod errors)
├── prisma.config.ts
├── tsconfig.json
└── .env.example
```

---

## Quick Start (Local Setup)

```powershell
# 1. Install dependencies
npm install

# 2. Configure environment
copy .env.example .env
# Generate strong JWT secrets:
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"

# 3. Generate Prisma client & apply migrations
npm run prisma:generate
npm run prisma:migrate

# 4. Run development server (auto-seeds admin, 4 branches & 12 demo staff/doctors)
npm run dev

# 5. Production build & start
npm run build
npm start
```

> **Tip:** PostgreSQL's default superuser username is usually `postgres` (not `postgresql`).

---

## Environment Variables

<details>
<summary><strong>Expand environment variables table</strong></summary>

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `IP` | No | `0.0.0.0` | Server bind address |
| `NODE_ENV` | No | `development` | `development` \| `production` \| `test` |
| `PORT` | No | `5000` | HTTP server port |
| `SERVER_URL` | No | `http://localhost:5000` | Public backend URL |
| `DATABASE_URL` | **Yes** | — | PostgreSQL connection string |
| `REDIS_URL` | No | — | Optional Redis URL (for future BullMQ / Socket.IO scaling) |
| `BCRYPT_SALT_ROUNDS` | No | `12` | `bcrypt` cost factor (`4`–`16`) |
| `CLIENT_URL` | No | `http://localhost:3000` | Frontend origin for CORS & email links |
| `UPLOAD_DIR` | No | `uploads` | Root directory for private & public uploads |
| `MAX_REPORT_SIZE_MB` | No | `10` | Max diagnostic report size (MB) |
| `MAX_IMAGE_SIZE_MB` | No | `5` | Max public image size (MB) |
| `JWT_ACCESS_SECRET` | **Yes** | — | Access token signing secret (min 16 chars) |
| `JWT_ACCESS_EXPIRE` | No | `1d` | Access token TTL |
| `JWT_REFRESH_SECRET` | **Yes** | — | Refresh token signing secret (min 16 chars) |
| `JWT_REFRESH_EXPIRE` | No | `30d` | Refresh token TTL |
| `JWT_PASSWORD_RESET_SECRET` | **Yes** | — | Action token signing secret |
| `MAIL` | No | `NODEMAILER` | `NODEMAILER` \| `RESEND` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_USER` / `SMTP_PASS` | No | — | SMTP config when `MAIL=NODEMAILER` |
| `RESEND_API_KEY` / `RESEND_FROM_EMAIL` | No | — | Resend config when `MAIL=RESEND` |
| `INITIAL_ADMIN_NAME` / `EMAIL` / `PASSWORD` / `PHONE` | No | — | Seeds initial `SUPER_ADMIN` on startup |
| `DEMO_SEED_PASSWORD` | No | `Demo@1234` | Password for seeded demo staff/doctors |

</details>

---

## Demo Accounts

Startup automatically seeds **4 demo branches** (`MediFlow Dhanmondi`, `Mirpur`, `Uttara`, `Chattogram` — auto-generated codes `MED-01` to `MED-04`) and **12 active, email-verified accounts**.

Default password: **`Demo@1234`** *(all data is fictional; the real `SUPER_ADMIN` password from `.env` is intentionally excluded from GitHub — use `admin@mediflow.com` / `Demo@1234` for admin testing)*

| Role | Name | Email | Branch |
| --- | --- | --- | --- |
| `SUPER_ADMIN` | *(from `.env`)* | `INITIAL_ADMIN_EMAIL` | All branches |
| `ADMIN` | Farhan Karim | `admin@mediflow.com` | All branches |
| `RECEPTIONIST` | Tasnia Ahmed | `reception@mediflow.com` | All branches (floating) |
| `ACCOUNTANT` | Sabbir Hossain | `accountant@mediflow.com` | All branches (floating) |
| `LAB_MANAGER` | Dr. Mahbub Alam | `labmanager@mediflow.com` | All branches (floating) |
| `DOCTOR` | Dr. Nadia Islam | `dr.dhanmondi@mediflow.com` | Dhanmondi *(Cardiology)* |
| `LAB_TECHNICIAN` | Rafiqul Islam | `lab.dhanmondi@mediflow.com` | Dhanmondi |
| `DOCTOR` | Dr. Kamrul Hasan | `dr.mirpur@mediflow.com` | Mirpur *(Internal Medicine)* |
| `LAB_TECHNICIAN` | Nusrat Jahan | `lab.mirpur@mediflow.com` | Mirpur |
| `DOCTOR` | Dr. Shirin Akter | `dr.uttara@mediflow.com` | Uttara *(Pediatrics)* |
| `LAB_TECHNICIAN` | Mehedi Hasan | `lab.uttara@mediflow.com` | Uttara |
| `DOCTOR` | Dr. Tanvir Chowdhury | `dr.chattogram@mediflow.com` | Chattogram *(Orthopedics)* |
| `LAB_TECHNICIAN` | Farzana Yasmin | `lab.chattogram@mediflow.com` | Chattogram |
| `PATIENT` | *(self-service)* | Register via `/api/v1/auth/register` | Global MRN |

---

## Automated Testing

```powershell
npm test
```

Runs Node.js's built-in `node:test` runner via `tsx` — **14 passed, 0 failed**:
- `GET /health`, `GET /api/docs`, `GET /api/docs/openapi.json`
- Unknown route `404` envelope & private upload path blocked (`404`)
- `401` enforcement across protected routes
- Zod `400` validation & top-level refinement path handling
- `429` rate limiting on auth endpoints
- Refresh-token SHA-256 hashing & revocation
- Branch isolation enforcement (`ensureBranchAccess`)
- Path-traversal protection (`resolveSafeUploadPath`)
- Prisma error mapping (`P1000`, `P2002` `activeSlotKey`/`idempotencyKey`, `P2025`, `P2034`)

---

## Known Limitations & Roadmap

- **WebSocket real-time push:** Upgrade live queue & notifications from REST polling to `socket.io` room broadcasts.
- **Background job queues:** Move fire-and-forget emails to retryable `bullmq` workers (and add SMS/push channels).
- **Live payment gateway:** Add Stripe Checkout / SSLCommerz sandbox webhooks alongside the existing PostgreSQL ledger.
- **Forced first-login password change:** Add `mustChangePassword` on `User` for admin-created doctor/staff accounts.
- **Lab order listing endpoint:** Add paginated `GET /api/v1/diagnostics/orders` alongside single-order lookup and `my-reports`.
- **Cloud object storage:** Replace local private disk storage with S3/R2 presigned URLs for horizontal scaling.
- **DB concurrency integration tests:** Add dedicated test-DB suites simulating simultaneous double-booking and partial-payment races.

---

## License

Copyright (c) 2026 **Appon Islam** — Licensed under the **ISC License**.
