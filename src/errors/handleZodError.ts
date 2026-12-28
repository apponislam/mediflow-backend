import httpStatus from "http-status";
import { ZodError } from "zod";
import { TErrorSources, TGenericErrorResponse } from "../types/error";

const handleZodError = (err: ZodError): TGenericErrorResponse => {
    const errorSources: TErrorSources = err.issues.map((issue) => {
        const lastPath = issue.path[issue.path.length - 1];
        const path =
            lastPath === undefined
                ? ""
                : typeof lastPath === "symbol"
                  ? lastPath.toString()
                  : String(lastPath);

        return {
            path,
            message: issue.message,
        };
    });

    return {
        statusCode: httpStatus.BAD_REQUEST,
        message: err.issues[0]?.message || "Validation error",
        errorSources,
    };
};

export default handleZodError;
