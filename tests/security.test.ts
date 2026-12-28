import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { z } from "zod";
import { ensureBranchAccess } from "../src/app/lib/branchAccess";
import {
    clearRevokedTokens,
    hashToken,
    isRefreshTokenRevoked,
    revokeRefreshToken,
} from "../src/app/lib/tokenRevocation";
import { createRateLimiter } from "../src/app/middlewares/rateLimit";
import { PRIVATE_REPORTS_DIR, resolveSafeUploadPath } from "../src/app/middlewares/upload";
import handlePrismaError, { isPrismaError } from "../src/errors/handlePrismaError";
import handleZodError from "../src/errors/handleZodError";
import type { AuthUser } from "../src/types/global";

const makeUser = (overrides: Partial<AuthUser>): AuthUser => ({
    id: "00000000-0000-0000-0000-000000000001",
    name: "Test User",
    email: "test@mediflow.local",
    phone: null,
    role: "RECEPTIONIST",
    status: "ACTIVE",
    branchId: "branch-a",
    isEmailVerified: true,
    ...overrides,
});

test("refresh token revocation hashes tokens and blocks revoked values", () => {
    clearRevokedTokens();
    const token = "sample-refresh-token-value";
    assert.notEqual(hashToken(token), token);
    assert.equal(isRefreshTokenRevoked(token), false);

    revokeRefreshToken(token, Math.floor(Date.now() / 1000) + 60);
    assert.equal(isRefreshTokenRevoked(token), true);
    assert.equal(isRefreshTokenRevoked("other-token"), false);
});

test("branch access scoping enforces branch isolation for assigned staff", () => {
    assert.doesNotThrow(() => ensureBranchAccess(makeUser({ role: "SUPER_ADMIN", branchId: "branch-a" }), "branch-b"));
    assert.doesNotThrow(() => ensureBranchAccess(makeUser({ role: "ADMIN", branchId: "branch-a" }), "branch-b"));
    assert.doesNotThrow(() => ensureBranchAccess(makeUser({ role: "RECEPTIONIST", branchId: null }), "branch-b"));
    assert.doesNotThrow(() => ensureBranchAccess(makeUser({ role: "LAB_TECHNICIAN", branchId: "branch-a" }), "branch-a"));

    assert.throws(
        () => ensureBranchAccess(makeUser({ role: "RECEPTIONIST", branchId: "branch-a" }), "branch-b"),
        (err: any) => err.statusCode === 403
    );
    assert.throws(
        () => ensureBranchAccess(makeUser({ role: "ACCOUNTANT", branchId: "branch-a" }), "branch-b"),
        (err: any) => err.statusCode === 403
    );
});

test("resolveSafeUploadPath strips path traversal attempts", () => {
    const resolved = resolveSafeUploadPath(PRIVATE_REPORTS_DIR, "../../.env");
    assert.equal(path.dirname(resolved), path.resolve(PRIVATE_REPORTS_DIR));
    assert.equal(path.basename(resolved), ".env");
});

test("rate limiter allows requests within limit and blocks excess with 429", () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 2, message: "Blocked" });
    const headers = new Map<string, string>();
    const req = { ip: "127.0.0.1", socket: { remoteAddress: "127.0.0.1" } } as any;
    const res = {
        setHeader(k: string, v: string) {
            headers.set(k, v);
        },
    } as any;

    const results: unknown[] = [];
    const next = (err?: unknown) => results.push(err ?? "OK");

    limiter(req, res, next);
    limiter(req, res, next);
    limiter(req, res, next);

    assert.equal(results[0], "OK");
    assert.equal(results[1], "OK");
    assert.equal((results[2] as any).statusCode, 429);
    assert.ok(headers.has("Retry-After"));
});

test("handlePrismaError maps key MediFlow database errors cleanly", () => {
    const doubleBook = Object.assign(new Error("unique"), {
        name: "PrismaClientKnownRequestError",
        code: "P2002",
        meta: { target: ["activeSlotKey"] },
    });
    assert.equal(isPrismaError(doubleBook), true);
    assert.equal(handlePrismaError(doubleBook).statusCode, 409);
    assert.match(handlePrismaError(doubleBook).message, /already booked/i);

    const adapterIdemp = Object.assign(new Error("unique"), {
        name: "PrismaClientKnownRequestError",
        code: "P2002",
        meta: { driverAdapterError: { cause: { constraint: { fields: ["idempotencyKey"] } } } },
    });
    assert.equal(handlePrismaError(adapterIdemp).statusCode, 409);
    assert.match(handlePrismaError(adapterIdemp).message, /duplicate request/i);

    const notFound = Object.assign(new Error("missing"), {
        name: "PrismaClientKnownRequestError",
        code: "P2025",
        meta: { modelName: "Appointment" },
    });
    assert.equal(handlePrismaError(notFound).statusCode, 404);

    const authFail = Object.assign(new Error("auth"), {
        name: "PrismaClientKnownRequestError",
        code: "P1000",
    });
    assert.equal(handlePrismaError(authFail).statusCode, 503);

    const deadlock = Object.assign(new Error("conflict"), {
        name: "PrismaClientKnownRequestError",
        code: "P2034",
    });
    assert.equal(handlePrismaError(deadlock).statusCode, 409);
});

test("handleZodError uses empty path string for top-level refinements", () => {
    const parsed = z.object({ a: z.string() }).refine(() => false, "bad range").safeParse({ a: "ok" });
    assert.equal(parsed.success, false);
    const handled = handleZodError(parsed.error);
    assert.equal(handled.statusCode, 400);
    assert.equal(handled.errorSources[0].path, "");
    assert.equal(handled.message, "bad range");
});
