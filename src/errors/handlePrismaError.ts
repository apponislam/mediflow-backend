import httpStatus from "http-status";
import { TErrorSources, TGenericErrorResponse } from "../types/error";

type PrismaLikeError = Error & {
    code?: string;
    meta?: {
        target?: string[] | string;
        field_name?: string;
        column?: string;
        cause?: string;
        modelName?: string;
        driverAdapterError?: {
            cause?: {
                constraint?: {
                    fields?: string[];
                };
            };
        };
    };
};

const PRISMA_ERROR_NAMES = new Set([
    "PrismaClientKnownRequestError",
    "PrismaClientValidationError",
    "PrismaClientInitializationError",
    "PrismaClientRustPanicError",
    "PrismaClientUnknownRequestError",
]);

export const isPrismaError = (err: unknown): err is PrismaLikeError => {
    if (!err || typeof err !== "object") return false;
    const name = (err as { name?: unknown }).name;
    return typeof name === "string" && PRISMA_ERROR_NAMES.has(name);
};

const extractTargetFields = (meta?: PrismaLikeError["meta"]): string[] => {
    if (!meta) return [];
    if (Array.isArray(meta.target)) return meta.target;
    if (typeof meta.target === "string") return [meta.target];
    const adapterFields = meta.driverAdapterError?.cause?.constraint?.fields;
    if (Array.isArray(adapterFields)) return adapterFields;
    return [];
};

const handlePrismaError = (err: PrismaLikeError): TGenericErrorResponse => {
    if (err.name === "PrismaClientValidationError") {
        return {
            statusCode: httpStatus.BAD_REQUEST,
            message: "Invalid request data for database operation.",
            errorSources: [
                {
                    path: "",
                    message: "One or more fields have an invalid type or missing required value.",
                },
            ],
        };
    }

    if (err.name === "PrismaClientInitializationError") {
        return {
            statusCode: httpStatus.SERVICE_UNAVAILABLE,
            message: "Database connection failed. Please try again later.",
            errorSources: [
                {
                    path: "",
                    message: "Database service is temporarily unavailable.",
                },
            ],
        };
    }

    if (err.name === "PrismaClientRustPanicError" || err.name === "PrismaClientUnknownRequestError") {
        return {
            statusCode: httpStatus.INTERNAL_SERVER_ERROR,
            message: "An unexpected database error occurred.",
            errorSources: [
                {
                    path: "",
                    message: "Database request could not be completed.",
                },
            ],
        };
    }

    // PrismaClientKnownRequestError
    switch (err.code) {
        case "P2002": {
            const fields = extractTargetFields(err.meta);
            const path = fields.join(", ");

            // Friendly message for MediFlow double-booking guard
            if (fields.includes("activeSlotKey")) {
                return {
                    statusCode: httpStatus.CONFLICT,
                    message: "This appointment slot is already booked. Please choose another time.",
                    errorSources: [
                        {
                            path: "slot",
                            message: "Selected doctor time slot is no longer available.",
                        },
                    ],
                };
            }

            // Friendly message for idempotent payment/refund/notification retries
            if (fields.includes("idempotencyKey")) {
                return {
                    statusCode: httpStatus.CONFLICT,
                    message: "Duplicate request detected. This operation has already been processed.",
                    errorSources: [
                        {
                            path: "idempotencyKey",
                            message: "A record with this idempotency key already exists.",
                        },
                    ],
                };
            }

            const detail = path ? `Duplicate value for: ${path}` : "A record with this unique value already exists.";
            const errorSources: TErrorSources = [{ path, message: detail }];

            return {
                statusCode: httpStatus.CONFLICT,
                message: detail,
                errorSources,
            };
        }

        case "P2003": {
            const field = err.meta?.field_name || "";
            return {
                statusCode: httpStatus.BAD_REQUEST,
                message: "Invalid reference to a related record.",
                errorSources: [
                    {
                        path: field,
                        message: field
                            ? `Referenced record for '${field}' does not exist or is still in use.`
                            : "Foreign key constraint failed.",
                    },
                ],
            };
        }

        case "P2000": {
            const column = err.meta?.column || "";
            return {
                statusCode: httpStatus.BAD_REQUEST,
                message: "Input value is too long for the field.",
                errorSources: [
                    {
                        path: column,
                        message: column
                            ? `Value provided for '${column}' exceeds the maximum allowed length.`
                            : "Provided value exceeds the column limit.",
                    },
                ],
            };
        }

        case "P2006":
        case "P2007": {
            return {
                statusCode: httpStatus.BAD_REQUEST,
                message: "Invalid data provided.",
                errorSources: [{ path: "", message: "One or more field values are invalid." }],
            };
        }

        case "P2011": {
            const constraint = extractTargetFields(err.meta).join(", ");
            return {
                statusCode: httpStatus.BAD_REQUEST,
                message: "A required field cannot be empty.",
                errorSources: [
                    {
                        path: constraint,
                        message: constraint
                            ? `Field '${constraint}' is required and cannot be null.`
                            : "Null constraint violation.",
                    },
                ],
            };
        }

        case "P2014": {
            return {
                statusCode: httpStatus.BAD_REQUEST,
                message: "This change violates a required relationship between records.",
                errorSources: [{ path: "", message: "Required relation constraint violated." }],
            };
        }

        case "P2023": {
            return {
                statusCode: httpStatus.BAD_REQUEST,
                message: "Invalid ID or malformed value.",
                errorSources: [{ path: "id", message: "The provided identifier format is invalid." }],
            };
        }

        case "P2025": {
            const model = err.meta?.modelName;
            const detail = model
                ? `${model} record not found or was modified by another user.`
                : "Requested record was not found or has already been modified.";
            return {
                statusCode: httpStatus.NOT_FOUND,
                message: detail,
                errorSources: [{ path: "", message: detail }],
            };
        }

        case "P2034": {
            return {
                statusCode: httpStatus.CONFLICT,
                message: "Concurrent update conflict detected. Please refresh and try again.",
                errorSources: [
                    {
                        path: "",
                        message: "Transaction failed due to a write conflict or deadlock.",
                    },
                ],
            };
        }

        case "P1000":
        case "P1001":
        case "P1002":
        case "P1008":
        case "P1017": {
            return {
                statusCode: httpStatus.SERVICE_UNAVAILABLE,
                message: "Database is temporarily unavailable. Please try again shortly.",
                errorSources: [{ path: "", message: "Database connection or authentication error." }],
            };
        }

        default: {
            return {
                statusCode: httpStatus.BAD_REQUEST,
                message: "Database request failed.",
                errorSources: [
                    {
                        path: "",
                        message: err.code ? `Database error (${err.code}).` : "Database request could not be processed.",
                    },
                ],
            };
        }
    }
};

export default handlePrismaError;
