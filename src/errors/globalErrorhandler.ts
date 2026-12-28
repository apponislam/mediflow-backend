import { ErrorRequestHandler } from "express";
import httpStatus from "http-status";
import { ZodError } from "zod";
import handleZodError from "./handleZodError";
import handlePrismaError, { isPrismaError } from "./handlePrismaError";
import ApiError from "./ApiError";
import config from "../app/config";
import { TErrorSources } from "../types/error";

const globalErrorHandler: ErrorRequestHandler = (err, _req, res, _next): void => {
    const isDev = config.node_env === "development";

    let statusCode: number = httpStatus.INTERNAL_SERVER_ERROR;
    let message = "Something went wrong!";
    let errorSources: TErrorSources = [
        {
            path: "",
            message: "Something went wrong",
        },
    ];

    if (err instanceof ZodError) {
        const simplified = handleZodError(err);
        statusCode = simplified.statusCode;
        message = simplified.message;
        errorSources = simplified.errorSources;
    } else if (isPrismaError(err)) {
        const simplified = handlePrismaError(err);
        statusCode = simplified.statusCode;
        message = simplified.message;
        errorSources = simplified.errorSources;
    } else if (err instanceof ApiError) {
        statusCode = err.statusCode;
        message = err.message;
        errorSources = [{ path: "", message: err.message }];
    } else if (err?.name === "TokenExpiredError") {
        statusCode = httpStatus.UNAUTHORIZED;
        message = "Your session has expired. Please login again.";
        errorSources = [{ path: "authorization", message }];
    } else if (err?.name === "JsonWebTokenError") {
        statusCode = httpStatus.UNAUTHORIZED;
        message = "Invalid authentication token.";
        errorSources = [{ path: "authorization", message }];
    } else if (err?.name === "MulterError") {
        statusCode = err.code === "LIMIT_FILE_SIZE" ? httpStatus.REQUEST_ENTITY_TOO_LARGE : httpStatus.BAD_REQUEST;
        message =
            err.code === "LIMIT_FILE_SIZE"
                ? "File is too large. Please upload a smaller file."
                : err.message || "File upload error.";
        errorSources = [{ path: err.field || "file", message }];
    } else if (err instanceof SyntaxError && "status" in err && (err as { status?: number }).status === 400) {
        statusCode = httpStatus.BAD_REQUEST;
        message = "Invalid JSON payload.";
        errorSources = [{ path: "body", message }];
    } else if (err instanceof Error) {
        message = isDev ? err.message : "Internal server error.";
        errorSources = [{ path: "", message }];
    }

    res.status(statusCode).json({
        success: false,
        message,
        errorSources,
        ...(isDev ? { err, stack: err?.stack ?? null } : { stack: null }),
    });
};

export default globalErrorHandler;
