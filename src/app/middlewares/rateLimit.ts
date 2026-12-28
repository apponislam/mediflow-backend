import { Request, Response, NextFunction } from "express";
import httpStatus from "http-status";
import ApiError from "../../errors/ApiError";

type RateLimitOptions = {
    windowMs: number;
    max: number;
    message?: string;
};

type Bucket = {
    count: number;
    resetAt: number;
};

const createRateLimiter = ({ windowMs, max, message }: RateLimitOptions) => {
    const store = new Map<string, Bucket>();

    // Periodically remove expired IP buckets so memory stays bounded.
    const cleanup = setInterval(() => {
        const now = Date.now();
        for (const [key, bucket] of store.entries()) {
            if (bucket.resetAt <= now) {
                store.delete(key);
            }
        }
    }, Math.min(windowMs, 5 * 60 * 1000));
    cleanup.unref();

    return (req: Request, res: Response, next: NextFunction) => {
        const key = req.ip || req.socket.remoteAddress || "unknown";
        const now = Date.now();
        let bucket = store.get(key);

        if (!bucket || bucket.resetAt <= now) {
            bucket = { count: 0, resetAt: now + windowMs };
            store.set(key, bucket);
        }

        bucket.count += 1;

        const remaining = Math.max(0, max - bucket.count);
        res.setHeader("X-RateLimit-Limit", String(max));
        res.setHeader("X-RateLimit-Remaining", String(remaining));
        res.setHeader("X-RateLimit-Reset", String(Math.ceil(bucket.resetAt / 1000)));

        if (bucket.count > max) {
            const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
            res.setHeader("Retry-After", String(retryAfterSec));
            return next(
                new ApiError(
                    httpStatus.TOO_MANY_REQUESTS,
                    message || "Too many requests. Please try again later."
                )
            );
        }

        next();
    };
};

export const authRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 15,
    message: "Too many authentication attempts. Please wait 15 minutes and try again.",
});

export const apiRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 300,
    message: "Rate limit exceeded. Please slow down and try again shortly.",
});

export { createRateLimiter };
