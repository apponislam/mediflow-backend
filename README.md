# MediFlow Backend — Multi-Branch Healthcare & Diagnostic Center API

Production-grade REST API built with **Node.js**, **Express 5**, **TypeScript 6**, **PostgreSQL**, **Prisma 7**, and **Zod** for managing a growing multi-branch healthcare & diagnostic center.

---

## Business Challenges Solved

| Operational problem | How MediFlow solves it |
| --- | --- |
| Patients re-registering at every branch | Unified global `Patient` record with unique `patientCode` (`MF-YYYY-XXXXXXXX`) + duplicate name/phone check across branches |
| Double-booked appointment slots | PostgreSQL `UNIQUE` constraint on `Appointment.activeSlotKey` (set to `NULL` on cancel/reschedule/no-show so slots reopen immediately) |
| Long waits & patients missing turns | Live `QueueEntry` board per branch/doctor/date with current serving serial, ahead count, and dynamic ETA (`avgConsultMinutes`) |
| Unannounced emergency doctor schedule changes | `ScheduleException` overrides auto-create in-app `Notification` records and email every affected patient via `sendScheduleChangedEmail` |
| Undelivered or inaccessible lab reports | End-to-end sample barcode tracking, approval workflow, private PDF/image upload, authenticated patient download, and report-ready alerts |
| Concurrent edits & lack of accountability | Optimistic locking (`version` field) on contested records + append-only, read-only `AuditLog` tracking `CREATE`, `UPDATE`, `DELETE`, `APPROVE`, `REJECT`, `PAYMENT`, `REFUND`, and `ACCESS_SENSITIVE` |
| Partial payments, balances, discounts & refunds | Decimal-safe `Invoice` / `Payment` / `Refund` ledger with `idempotencyKey`, overpayment guard, separation of duties, and branch-wise financial summaries |
| Patient privacy & unauthorized access | UUID primary keys, strict RBAC (`8` roles), ownership checks, private report storage outside `express.static`, and path-traversal protection |

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Runtime | Node.js (v24+), TypeScript `^6.0.3` |
| Framework | Express `^5.3.0`, Helmet `^9.0.0`, CORS, Morgan, Cookie-Parser |
| Database & ORM | PostgreSQL + Prisma `^7.10.1` (`@prisma/client`, `@prisma/adapter-pg`, `pg`) |
| Validation | Zod `^4.6.7` |
| Auth & Security | JWT (`HS256` access/refresh/action tokens), `bcrypt` `^6.0.0` |
| File Uploads | Multer `^2.5.0` (private report storage + strict MIME/extension allowlist) |
| Email | Nodemailer `^11.4.1` & Resend REST API (`fetch`) with branded HTML templates (`#134a42` / `#faf9f6`) |
| Ready for scaling | `ioredis` & `bullmq` (optional `REDIS_URL`), `socket.io` installed |

---

## End-to-End Business Workflow

```mermaid
flowchart LR
    A["Patient Register / Walk-in<br/>(Unified MRN)"] --> B["Browse Branches &<br/>Doctor Slots"]
    B --> C["Book Appointment<br/>(activeSlotKey UNIQUE)"]
    C --> D["Check-In<br/>(Atomic Serial)"]
    D --> E["Live Queue Board<br/>(Serial & ETA)"]
    E --> F["Consultation &<br/>MedicalRecord"]
    F --> G["LabOrder &<br/>Sample Barcode"]
    G --> H["Report Entry &<br/>Private File Upload"]
    H --> I["Authorized Review<br/>& Publish"]
    I --> J["Patient Download<br/>& Report-Ready Alert"]
    C --> K["Invoice &<br/>Partial Payments"]
    G --> K
    K --> L["Refund Request<br/>& Separate Approval"]
    F -.-> M["Immutable AuditLog"]
    I -.-> M
    K -.-> M
    L -.-> M
```

---

## Database Schema & Full ERD (20 Models, 20 Enums)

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

    %% Organization & Identity
    BRANCH ||--o{ USER : "employs"
    USER ||--o| PATIENT : "links profile"
    USER ||--o| DOCTOR : "links profile"

    %% Doctor Scheduling
    DOCTOR ||--o{ DOCTOR_SCHEDULE : "has weekly"
    BRANCH ||--o{ DOCTOR_SCHEDULE : "hosts"
    DOCTOR ||--o{ SCHEDULE_EXCEPTION : "has override"
    BRANCH ||--o{ SCHEDULE_EXCEPTION : "applies to"
    USER ||--o{ SCHEDULE_EXCEPTION : "createdBy"

    %% Appointments, Queue & Clinical Records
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

    %% Diagnostics & Sample Tracking
    PATIENT ||--o{ LAB_ORDER : "undergoes"
    BRANCH ||--o{ LAB_ORDER : "processes"
    DOCTOR ||--o{ LAB_ORDER : "orders"
    USER ||--o{ LAB_ORDER : "createdBy"
    LAB_ORDER ||--o{ LAB_ORDER_ITEM : "contains"
    DIAGNOSTIC_TEST ||--o{ LAB_ORDER_ITEM : "defines"
    LAB_ORDER ||--o{ SAMPLE : "collects"
    BRANCH ||--o{ SAMPLE : "stores"
    USER ||--o{ SAMPLE : "collectedBy"
    SAMPLE ||--o{ LAB_ORDER_ITEM : "shared by"
    LAB_ORDER_ITEM ||--o| DIAGNOSTIC_REPORT : "generates"
    USER ||--o{ DIAGNOSTIC_REPORT : "enteredBy"
    USER ||--o{ DIAGNOSTIC_REPORT : "approvedBy"

    %% Finance & Billing
    PATIENT ||--o{ INVOICE : "billed"
    BRANCH ||--o{ INVOICE : "issues"
    APPOINTMENT ||--o| INVOICE : "bills"
    LAB_ORDER ||--o| INVOICE : "bills"
    USER ||--o{ INVOICE : "createdBy"
    INVOICE ||--o{ INVOICE_ITEM : "line items"
    DIAGNOSTIC_TEST ||--o{ INVOICE_ITEM : "references"
    INVOICE ||--o{ PAYMENT : "paid by"
    BRANCH ||--o{ PAYMENT : "collects"
    USER ||--o{ PAYMENT : "receivedBy"
    INVOICE ||--o{ REFUND : "refunded via"
    PAYMENT ||--o{ REFUND : "reverses"
    BRANCH ||--o{ REFUND : "processes"
    USER ||--o{ REFUND : "requestedBy"
    USER ||--o{ REFUND : "approvedBy"

    %% Alerts & Accountability
    USER ||--o{ NOTIFICATION : "receives"
    PATIENT ||--o{ NOTIFICATION : "notified"
    USER ||--o{ AUDIT_LOG : "actor"
    BRANCH ||--o{ AUDIT_LOG : "scoped to"
```

### Prisma Enums (20)
`UserRole`, `UserStatus`, `Gender`, `DayOfWeek`, `ScheduleExceptionType`, `AppointmentStatus`, `QueueStatus`, `QueuePriority`, `LabOrderStatus`, `LabPriority`, `SampleStatus`, `ReportStatus`, `InvoiceStatus`, `PaymentMethod`, `PaymentStatus`, `RefundStatus`, `NotificationChannel`, `NotificationType`, `NotificationStatus`, `AuditAction`

---

## Project Structure

```text
mediflow-backend/
├── prisma/
│   └── schema.prisma              # 20 models, 20 enums (PostgreSQL, Prisma 7)
├── public/
│   └── index.html                 # Branded API status page (#134a42 / #faf9f6)
├── src/
│   ├── app.ts                     # Express app, Helmet, CORS, /health, /uploads/public
│   ├── server.ts                  # DB startup ping (SELECT 1), admin seed, graceful shutdown
│   ├── app/
│   │   ├── config/index.ts        # Zod-validated environment configuration
│   │   ├── lib/prisma.ts          # Singleton PrismaClient (@prisma/adapter-pg)
│   │   ├── middlewares/
│   │   │   ├── auth.ts            # Required JWT verification + DB status/role check
│   │   │   ├── checkAuth.ts       # Optional JWT verification (public/masked views)
│   │   │   ├── authorized.ts      # Role-based access control (UserRole[])
│   │   │   ├── validateRequest.ts # Zod validation + applies parsed output
│   │   │   └── upload.ts          # Private report upload & safe path helpers
│   │   ├── routes/index.ts        # Central /api/v1 router
│   │   └── modules/
│   │       ├── auth/              # Controllers, services, routes, validation, seed
│   │       ├── branch/            # Multi-branch CRUD & analytics summary
│   │       ├── patient/           # Unified global patient records
│   │       ├── doctor/            # Doctors, weekly schedules, emergency exceptions, slots
│   │       ├── appointment/       # Slot-locked booking, cancel, reschedule, check-in, records
│   │       ├── queue/             # Live serial board, patient ETA, call/advance queue
│   │       ├── diagnostic/        # Tests, orders, samples, private report upload/download
│   │       ├── billing/           # Invoices, discounts, partial payments, refunds, summary
│   │       ├── notification/      # Per-user in-app notifications
│   │       └── auditLog/          # Read-only, append-only accountability logs
│   ├── errors/
│   │   ├── ApiError.ts
│   │   ├── globalErrorhandler.ts  # Production-safe error responses
│   │   ├── handlePrismaError.ts   # P1000–P2034 & adapter-pg error mapping
│   │   ├── handleZodError.ts
│   │   └── notFound.ts
│   ├── types/
│   │   ├── error.ts
│   │   └── global.d.ts            # Express Request.user typing
│   └── utils/
│       ├── catchAsync.ts
│       ├── emailTemplates.ts      # Branded HTML emails with XSS escaping
│       ├── jwtHelper.ts
│       ├── nodemailer.ts
│       ├── sendMail.ts            # Supports NODEMAILER & RESEND (fetch)
│       └── sendResponse.ts        # Standardized { success, message, data, meta }
├── prisma.config.ts
├── tsconfig.json
├── .env.example
└── .gitignore
```

---

## Complete API Reference (58 Routes + Health & Status)

All API routes are prefixed with `/api/v1`.

### System
| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/` | Public | Branded MediFlow status page |
| `GET` | `/health` | Public | Health check (`status`, `environment`, `timestamp`) |

### Authentication & Identity (`/api/v1/auth`)
| Method | Path | Access | Roles |
| --- | --- | --- | --- |
| `POST` | `/register` | Public | Always creates `PATIENT` + unified `Patient` record |
| `POST` | `/login` | Public | Issues access token + `httpOnly` refresh cookie |
| `GET` / `POST` | `/verify-email` | Public | Verifies email JWT token |
| `POST` | `/resend-verification` | Public | Resends email verification link |
| `POST` | `/refresh-token` | Public | Refreshes access token |
| `POST` | `/forgot-password` | Public | Sends single-use 15m reset link (enumeration-safe) |
| `POST` | `/reset-password` | Public | Resets password & auto-invalidates token |
| `GET` | `/verify-new-email` | Public | Confirms email update token |
| `GET` | `/me` | Auth | Current user with branch/patient/doctor summary |
| `POST` | `/logout` | Auth | Clears refresh cookie |
| `PATCH` | `/profile` | Auth | Update `name` / `phone` |
| `POST` | `/change-password` | Auth | Change password (verifies current) |
| `POST` | `/update-email` | Auth | Request email change (requires password) |
| `DELETE` | `/me` | Auth | Soft-deactivate own account |
| `POST` | `/staff` | Auth | `SUPER_ADMIN`, `ADMIN` *(only `SUPER_ADMIN` can create `ADMIN`)* |
| `DELETE` | `/:userId` | Auth | `SUPER_ADMIN`, `ADMIN` *(`ADMIN` cannot delete `ADMIN`/`SUPER_ADMIN`)* |

### Branches (`/api/v1/branches`)
| Method | Path | Access | Roles |
| --- | --- | --- | --- |
| `GET` | `/` | Optional Auth | Public sees active only; `?includeInactive=true` requires admin |
| `GET` | `/:id` | Public | Branch details |
| `GET` | `/:id/summary` | Auth | `SUPER_ADMIN`, `ADMIN`, `ACCOUNTANT` |
| `POST` | `/` | Auth | `SUPER_ADMIN`, `ADMIN` |
| `PATCH` | `/:id` | Auth | `SUPER_ADMIN`, `ADMIN` |

### Patients (`/api/v1/patients`)
| Method | Path | Access | Roles |
| --- | --- | --- | --- |
| `GET` | `/me` | Auth | `PATIENT` |
| `GET` | `/` | Auth | `SUPER_ADMIN`, `ADMIN`, `DOCTOR`, `RECEPTIONIST`, `LAB_TECHNICIAN`, `LAB_MANAGER`, `ACCOUNTANT` |
| `POST` | `/` | Auth | `SUPER_ADMIN`, `ADMIN`, `RECEPTIONIST` |
| `GET` | `/:id` | Auth | Staff + owning `PATIENT` (logs `ACCESS_SENSITIVE`) |
| `PATCH` | `/:id` | Auth | `SUPER_ADMIN`, `ADMIN`, `RECEPTIONIST`, owning `PATIENT` |

### Doctors & Schedules (`/api/v1/doctors`)
| Method | Path | Access | Roles |
| --- | --- | --- | --- |
| `GET` | `/` | Public | Search/filter active doctors & schedules |
| `GET` | `/:id` | Public | Doctor profile, schedules & upcoming exceptions |
| `GET` | `/:id/slots` | Public | Available slots (`?branchId=...&date=YYYY-MM-DD`) |
| `POST` | `/` | Auth | `SUPER_ADMIN`, `ADMIN` |
| `PATCH` | `/:id` | Auth | `SUPER_ADMIN`, `ADMIN` |
| `POST` | `/:id/schedules` | Auth | `SUPER_ADMIN`, `ADMIN`, `DOCTOR` *(own only)* |
| `POST` | `/:id/exceptions` | Auth | `SUPER_ADMIN`, `ADMIN`, `DOCTOR`, `RECEPTIONIST` *(auto-notifies patients)* |

### Appointments & Medical Records (`/api/v1/appointments`)
| Method | Path | Access | Roles |
| --- | --- | --- | --- |
| `POST` | `/` | Auth | `SUPER_ADMIN`, `ADMIN`, `RECEPTIONIST`, `PATIENT` |
| `GET` | `/` | Auth | `SUPER_ADMIN`, `ADMIN`, `DOCTOR`, `RECEPTIONIST`, `PATIENT` *(scoped)* |
| `GET` | `/:id` | Auth | Staff + owning `PATIENT` / assigned `DOCTOR` |
| `PATCH` | `/:id/cancel` | Auth | Releases `activeSlotKey` for immediate rebooking |
| `POST` | `/:id/reschedule` | Auth | Atomic cancel + new slot reservation linked via `rescheduledFromId` |
| `PATCH` | `/:id/check-in` | Auth | `SUPER_ADMIN`, `ADMIN`, `RECEPTIONIST` *(creates `QueueEntry`)* |
| `PATCH` | `/:id/status` | Auth | `SUPER_ADMIN`, `ADMIN`, `DOCTOR`, `RECEPTIONIST` |
| `PUT` | `/:id/medical-record` | Auth | `SUPER_ADMIN`, `ADMIN`, `DOCTOR` *(own patients)* |

### Live Queue (`/api/v1/queue`)
| Method | Path | Access | Roles |
| --- | --- | --- | --- |
| `GET` | `/live` | Optional Auth | Masks patient names/codes unless staff or owning patient |
| `GET` | `/me` | Auth | `PATIENT` *(own serial, patients ahead, ETA)* |
| `PATCH` | `/:id/status` | Auth | `SUPER_ADMIN`, `ADMIN`, `DOCTOR`, `RECEPTIONIST` |

### Diagnostics, Samples & Private Reports (`/api/v1/diagnostics`)
| Method | Path | Access | Roles |
| --- | --- | --- | --- |
| `GET` | `/tests` | Public | Active test catalog |
| `POST` | `/tests` | Auth | `SUPER_ADMIN`, `ADMIN`, `LAB_MANAGER` |
| `GET` | `/my-reports` | Auth | `PATIENT` *(published/approved reports with `downloadUrl`)* |
| `POST` | `/orders` | Auth | `SUPER_ADMIN`, `ADMIN`, `DOCTOR`, `RECEPTIONIST`, `LAB_TECHNICIAN`, `LAB_MANAGER` |
| `GET` | `/orders/:orderId` | Auth | Same + owning `PATIENT` *(blocks `ACCOUNTANT`)* |
| `POST` | `/orders/:orderId/samples` | Auth | `SUPER_ADMIN`, `ADMIN`, `LAB_TECHNICIAN`, `LAB_MANAGER` |
| `PATCH` | `/samples/:sampleId/status` | Auth | `SUPER_ADMIN`, `ADMIN`, `LAB_TECHNICIAN`, `LAB_MANAGER` |
| `PUT` | `/order-items/:itemId/report` | Auth | `SUPER_ADMIN`, `ADMIN`, `LAB_TECHNICIAN`, `LAB_MANAGER` |
| `POST` | `/reports/:reportId/file` | Auth | `SUPER_ADMIN`, `ADMIN`, `LAB_TECHNICIAN`, `LAB_MANAGER` *(private upload)* |
| `PATCH` | `/reports/:reportId/review` | Auth | `SUPER_ADMIN`, `ADMIN`, `LAB_MANAGER` *(enterer ≠ approver)* |
| `GET` | `/reports/:reportId/download` | Auth | `SUPER_ADMIN`, `ADMIN`, `DOCTOR`, `LAB_TECHNICIAN`, `LAB_MANAGER`, owning `PATIENT` *(logs `ACCESS_SENSITIVE`)* |

### Billing, Payments & Refunds (`/api/v1/billing`)
| Method | Path | Access | Roles |
| --- | --- | --- | --- |
| `GET` | `/summary` | Auth | `SUPER_ADMIN`, `ADMIN`, `ACCOUNTANT` |
| `POST` | `/invoices` | Auth | `SUPER_ADMIN`, `ADMIN`, `ACCOUNTANT`, `RECEPTIONIST` |
| `GET` | `/invoices` | Auth | `SUPER_ADMIN`, `ADMIN`, `ACCOUNTANT`, `RECEPTIONIST`, `PATIENT` *(scoped)* |
| `GET` | `/invoices/:id` | Auth | Staff + owning `PATIENT` |
| `POST` | `/invoices/:id/payments` | Auth | `SUPER_ADMIN`, `ADMIN`, `ACCOUNTANT`, `RECEPTIONIST` |
| `POST` | `/invoices/:id/refunds` | Auth | `SUPER_ADMIN`, `ADMIN`, `ACCOUNTANT`, `RECEPTIONIST` |
| `PATCH` | `/refunds/:refundId/review` | Auth | `SUPER_ADMIN`, `ADMIN`, `ACCOUNTANT` *(requester ≠ approver)* |

### Notifications (`/api/v1/notifications`)
| Method | Path | Access | Roles |
| --- | --- | --- | --- |
| `GET` | `/` | Auth | Own notifications + `meta.unreadCount` |
| `PATCH` | `/read-all` | Auth | Mark all own notifications read |
| `PATCH` | `/:id/read` | Auth | Mark single own notification read |

### Audit Logs (`/api/v1/audit-logs`) — Append-Only
| Method | Path | Access | Roles |
| --- | --- | --- | --- |
| `GET` | `/` | Auth | `SUPER_ADMIN`, `ADMIN` *(filterable & paginated)* |
| `GET` | `/:id` | Auth | `SUPER_ADMIN`, `ADMIN` |

---

## Security & Reliability Highlights

- **Zero double-booking:** `Appointment.activeSlotKey` (`UNIQUE`) holds `"${doctorId}:${branchId}:${YYYY-MM-DD}:${startTime}"` while active and `NULL` when cancelled/rescheduled/no-show. PostgreSQL allows multiple `NULL`s in a unique index, preventing race-condition double bookings without blocking rebooking.
- **Optimistic concurrency locking:** `version` field on `Appointment`, `LabOrder`, `LabOrderItem`, `DiagnosticReport`, and `Invoice` catches conflicting simultaneous edits with `409 Conflict`.
- **Separation of duties:** Lab technicians cannot approve reports they entered; staff cannot approve refund requests they submitted (`SUPER_ADMIN` exempt).
- **Private diagnostic file storage:** Reports are saved to `<UPLOAD_DIR>/private/reports/` with UUID filenames, strict MIME + extension checks, path-traversal protection (`resolveSafeUploadPath`), automatic cleanup on DB errors/replacements, and authenticated streaming (`res.download`) with `ACCESS_SENSITIVE` audit logging. Only `<UPLOAD_DIR>/public/` is exposed statically.
- **Idempotency & deduplication:** `idempotencyKey` on `Payment` & `Refund`; `dedupeKey` on `Notification`.
- **Password & token safety:** `bcrypt` hashing, explicit Prisma `select` excluding `password`, `HS256` JWT pinning, and single-use password-reset tokens invalidated automatically via a password-hash suffix (`pwdTag`).
- **Fail-fast DB check:** `server.ts` runs `SELECT 1` after `prisma.$connect()` because Prisma 7's PG driver adapter connects lazily.
- **Production-safe errors:** `globalErrorhandler.ts` hides stack traces, raw SQL/Prisma details, and internal errors outside `development`.

---

## Local Setup

### 1. Prerequisites
- Node.js `v22+` (tested on `v24.13.0`)
- PostgreSQL `14+` running locally (or hosted)

### 2. Install & configure
```powershell
npm install
copy .env.example .env
```

Update `.env` with your PostgreSQL credentials (note: default PostgreSQL username is usually `postgres`, **not** `postgresql`), strong random JWT secrets, and `INITIAL_ADMIN_PASSWORD`:

```powershell
# Generate a strong secret:
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### 3. Generate Prisma client & run migrations
```powershell
npm run prisma:generate
npm run prisma:migrate
```

### 4. Start the server
```powershell
# Development (auto-restart with visible logs)
npm run dev

# Production build & start
npm run build
npm start
```

Verify it's live:
- Status page: `http://localhost:5000/`
- Health check: `http://localhost:5000/health`

---

## Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `IP` | No | `0.0.0.0` | Server bind address |
| `NODE_ENV` | No | `development` | `development` \| `production` \| `test` |
| `PORT` | No | `5000` | HTTP server port |
| `SERVER_URL` | No | `http://localhost:5000` | Public backend URL |
| `DATABASE_URL` | **Yes** | — | PostgreSQL connection string |
| `REDIS_URL` | No | — | Optional Redis URL (for BullMQ / Socket.IO scaling) |
| `BCRYPT_SALT_ROUNDS` | No | `12` | `bcrypt` cost factor (`4`–`16`) |
| `CLIENT_URL` | No | `http://localhost:3000` | Frontend origin for CORS & email links |
| `UPLOAD_DIR` | No | `uploads` | Root directory for private & public uploads |
| `MAX_REPORT_SIZE_MB` | No | `10` | Max diagnostic report file size (MB) |
| `MAX_IMAGE_SIZE_MB` | No | `5` | Max public image file size (MB) |
| `JWT_ACCESS_SECRET` | **Yes** | — | Access token signing secret (min 16 chars) |
| `JWT_ACCESS_EXPIRE` | No | `1d` | Access token TTL |
| `JWT_REFRESH_SECRET` | **Yes** | — | Refresh token signing secret (min 16 chars) |
| `JWT_REFRESH_EXPIRE` | No | `30d` | Refresh token TTL |
| `JWT_PASSWORD_RESET_SECRET` | **Yes** | — | Action token signing secret (verify/reset/email update) |
| `MAIL` | No | `NODEMAILER` | `NODEMAILER` \| `RESEND` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_USER` / `SMTP_PASS` | No | — | SMTP settings when `MAIL=NODEMAILER` |
| `RESEND_API_KEY` / `RESEND_FROM_EMAIL` | No | — | Resend settings when `MAIL=RESEND` |
| `INITIAL_ADMIN_NAME` / `EMAIL` / `PASSWORD` / `PHONE` | No | — | Seeds initial `SUPER_ADMIN` on startup if no admin exists |

---

## Known Limitations & Future Improvements

- **Real-time WebSocket push:** `socket.io` is installed; live queue updates and in-app notifications currently work via REST polling and can be upgraded to Socket.IO room broadcasts.
- **Background email/reminder queue:** `bullmq` & `ioredis` are installed; emails currently send fire-and-forget and can be moved to retryable BullMQ workers.
- **Branch-scoped staff permissions:** Operational staff roles (`RECEPTIONIST`, `LAB_TECHNICIAN`, `ACCOUNTANT`) currently have role-level access across branches (supporting floating staff). Adding strict `branchId` scoping is straightforward for single-branch deployments.
- **Cloud object storage:** Diagnostic reports currently store securely on local disk (`uploads/private/reports/`); swap `upload.ts` to S3/R2 signed URLs for horizontally scaled cloud deployments.
- **Automated tests & OpenAPI docs:** Add Jest/Vitest integration tests (focusing on concurrent slot booking, partial payment math, and RBAC) and Swagger/OpenAPI spec generation.
- **Demo data:** All sample patient, appointment, and diagnostic data must remain fictional.

---

## License

ISC — Built for the **MediFlow** Healthcare & Diagnostic Center platform.
