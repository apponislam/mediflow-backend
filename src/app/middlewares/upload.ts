import crypto from "crypto";
import fs from "fs";
import path from "path";
import httpStatus from "http-status";
import multer, { FileFilterCallback } from "multer";
import type { Request } from "express";
import ApiError from "../../errors/ApiError";
import config from "../config";

export const UPLOADS_ROOT = path.resolve(process.cwd(), config.upload.dir);
export const PRIVATE_REPORTS_DIR = path.join(UPLOADS_ROOT, "private", "reports");
export const PUBLIC_UPLOADS_DIR = path.join(UPLOADS_ROOT, "public");

const REPORT_MIME_EXT_MAP: Record<string, string[]> = {
    "application/pdf": [".pdf"],
    "image/jpeg": [".jpg", ".jpeg"],
    "image/png": [".png"],
    "image/webp": [".webp"],
};

const IMAGE_MIME_EXT_MAP: Record<string, string[]> = {
    "image/jpeg": [".jpg", ".jpeg"],
    "image/png": [".png"],
    "image/webp": [".webp"],
};

export const MAX_REPORT_SIZE_BYTES = config.upload.max_report_size_mb * 1024 * 1024;
export const MAX_IMAGE_SIZE_BYTES = config.upload.max_image_size_mb * 1024 * 1024;

const ensureDir = (dirPath: string) => {
    if (!fs.existsSync(dirPath)) {
        fs.mkdirSync(dirPath, { recursive: true });
    }
};

const createDiskStorage = (targetDir: string) => {
    ensureDir(targetDir);

    return multer.diskStorage({
        destination: (_req, _file, cb) => {
            ensureDir(targetDir);
            cb(null, targetDir);
        },
        filename: (_req, file, cb) => {
            const rawExt = path.extname(file.originalname).toLowerCase();
            const safeExt = /^[a-z0-9.]+$/.test(rawExt) ? rawExt : "";
            cb(null, `${crypto.randomUUID()}${safeExt}`);
        },
    });
};

const createFileFilter = (allowedMap: Record<string, string[]>, label: string) => {
    return (_req: Request, file: Express.Multer.File, cb: FileFilterCallback) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const allowedExts = allowedMap[file.mimetype];

        if (!allowedExts || !allowedExts.includes(ext)) {
            const allowedList = Array.from(new Set(Object.values(allowedMap).flat())).join(", ");
            return cb(new ApiError(httpStatus.BAD_REQUEST, `Invalid ${label} type. Allowed formats: ${allowedList}`));
        }

        cb(null, true);
    };
};

/**
 * Private upload middleware for sensitive patient diagnostic reports (PDF / images).
 * Stored in <UPLOAD_DIR>/private/reports — never exposed via express.static.
 */
export const uploadReport = multer({
    storage: createDiskStorage(PRIVATE_REPORTS_DIR),
    limits: { fileSize: MAX_REPORT_SIZE_BYTES, files: 1 },
    fileFilter: createFileFilter(REPORT_MIME_EXT_MAP, "report file"),
});

/**
 * Public upload middleware for non-sensitive images (avatars / branch photos).
 * Stored in <UPLOAD_DIR>/public and served at /uploads/public.
 */
export const uploadImage = multer({
    storage: createDiskStorage(PUBLIC_UPLOADS_DIR),
    limits: { fileSize: MAX_IMAGE_SIZE_BYTES, files: 1 },
    fileFilter: createFileFilter(IMAGE_MIME_EXT_MAP, "image file"),
});

/**
 * Safely resolves a stored filename inside baseDir, blocking path traversal (e.g. "../").
 */
export const resolveSafeUploadPath = (baseDir: string, storedName: string): string => {
    const resolvedBase = path.resolve(baseDir);
    const safeName = path.basename(storedName);
    const fullPath = path.resolve(resolvedBase, safeName);

    if (!fullPath.startsWith(`${resolvedBase}${path.sep}`)) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Invalid file path.");
    }

    return fullPath;
};

/**
 * Best-effort file cleanup (e.g. when a DB write fails or a file is replaced).
 */
export const deleteUploadedFile = async (baseDir: string, storedName?: string | null): Promise<void> => {
    if (!storedName) return;
    try {
        const filePath = resolveSafeUploadPath(baseDir, storedName);
        if (fs.existsSync(filePath)) {
            await fs.promises.unlink(filePath);
        }
    } catch (error) {
        console.error("Failed to remove uploaded file:", error);
    }
};
