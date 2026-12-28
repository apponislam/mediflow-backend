import { NextFunction, Request, Response } from "express";
import httpStatus from "http-status";

const notFound = (req: Request, res: Response, _next: NextFunction): void => {
    res.status(httpStatus.NOT_FOUND).json({
        success: false,
        message: "API Not Found!",
        errorSources: [
            {
                path: req.originalUrl,
                message: `Route '${req.method} ${req.originalUrl}' does not exist.`,
            },
        ],
    });
};

export default notFound;
