import { Request, Response } from "express";
import httpStatus from "http-status";
import ApiError from "../../../errors/ApiError";
import catchAsync from "../../../utils/catchAsync";
import sendResponse from "../../../utils/sendResponse";
import config from "../../config";
import { authServices } from "./auth.services";

const COOKIE_BASE_OPTIONS = {
    httpOnly: true,
    secure: config.node_env === "production",
    sameSite: (config.node_env === "production" ? "none" : "lax") as "none" | "lax",
};

const REFRESH_COOKIE_OPTIONS = {
    ...COOKIE_BASE_OPTIONS,
    maxAge: 30 * 24 * 60 * 60 * 1000,
};

const register = catchAsync(async (req: Request, res: Response) => {
    const result = await authServices.registerUser(req.body, req.ip);

    res.cookie("refreshToken", result.refreshToken, REFRESH_COOKIE_OPTIONS);

    sendResponse(res, {
        statusCode: httpStatus.CREATED,
        success: true,
        message: "Account registered successfully. Please verify your email.",
        data: {
            user: result.user,
            accessToken: result.accessToken,
        },
    });
});

const login = catchAsync(async (req: Request, res: Response) => {
    const result = await authServices.loginUser(req.body, req.ip);

    res.cookie("refreshToken", result.refreshToken, REFRESH_COOKIE_OPTIONS);

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Login successful.",
        data: {
            user: result.user,
            accessToken: result.accessToken,
        },
    });
});

const verifyEmail = catchAsync(async (req: Request, res: Response) => {
    const token = (req.query.token as string) || (req.body?.token as string);
    const result = await authServices.verifyEmail(token);

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: result.message,
        data: null,
    });
});

const resendVerificationEmail = catchAsync(async (req: Request, res: Response) => {
    const result = await authServices.resendVerificationEmail(req.body.email);

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: result.message,
        data: null,
    });
});

const getMe = catchAsync(async (req: Request, res: Response) => {
    if (!req.user) {
        throw new ApiError(httpStatus.UNAUTHORIZED, "Authentication required.");
    }

    const user = await authServices.getUserById(req.user.id);

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "User retrieved successfully.",
        data: user,
    });
});

const logout = catchAsync(async (req: Request, res: Response) => {
    const refreshToken = req.cookies?.refreshToken || req.body?.refreshToken;
    authServices.logoutUser(refreshToken);

    res.clearCookie("refreshToken", COOKIE_BASE_OPTIONS);

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Logout successful.",
        data: null,
    });
});

const refreshAccessToken = catchAsync(async (req: Request, res: Response) => {
    const refreshToken = req.cookies?.refreshToken || req.body?.refreshToken;
    const result = await authServices.refreshAccessToken(refreshToken);

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Token refreshed successfully.",
        data: result,
    });
});

const requestPasswordReset = catchAsync(async (req: Request, res: Response) => {
    const result = await authServices.requestPasswordReset(req.body.email);

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: result.message,
        data: null,
    });
});

const resetPassword = catchAsync(async (req: Request, res: Response) => {
    const token = (req.query.token as string) || req.body.token;
    await authServices.resetPassword(token, req.body.newPassword, req.ip);

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Password reset successful.",
        data: null,
    });
});

const updateProfile = catchAsync(async (req: Request, res: Response) => {
    if (!req.user) {
        throw new ApiError(httpStatus.UNAUTHORIZED, "Authentication required.");
    }

    const updatedUser = await authServices.updateProfile(req.user.id, req.body, req.ip);

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Profile updated successfully.",
        data: updatedUser,
    });
});

const changePassword = catchAsync(async (req: Request, res: Response) => {
    if (!req.user) {
        throw new ApiError(httpStatus.UNAUTHORIZED, "Authentication required.");
    }

    await authServices.changePassword(req.user.id, req.body.currentPassword, req.body.newPassword, req.ip);

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Password changed successfully.",
        data: null,
    });
});

const updateEmail = catchAsync(async (req: Request, res: Response) => {
    if (!req.user) {
        throw new ApiError(httpStatus.UNAUTHORIZED, "Authentication required.");
    }

    await authServices.requestEmailUpdate(req.user.id, req.body.email, req.body.password);

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Email update requested. Please verify your new email.",
        data: null,
    });
});

const verifyNewEmail = catchAsync(async (req: Request, res: Response) => {
    const token = (req.query.token as string) || (req.body?.token as string);
    const updated = await authServices.verifyNewEmail(token, req.ip);

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "New email verified successfully.",
        data: updated,
    });
});

const deleteAccount = catchAsync(async (req: Request, res: Response) => {
    if (!req.user) {
        throw new ApiError(httpStatus.UNAUTHORIZED, "Authentication required.");
    }

    await authServices.deleteUser(req.user.id, req.user.id, req.ip);
    res.clearCookie("refreshToken", COOKIE_BASE_OPTIONS);

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Account deleted successfully.",
        data: null,
    });
});

const getStaff = catchAsync(async (req: Request, res: Response) => {
    const result = await authServices.getStaffUsers(req.query as Record<string, string>);

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "Staff accounts retrieved successfully.",
        data: result.data,
        meta: result.meta,
    });
});

const createStaff = catchAsync(async (req: Request, res: Response) => {
    if (!req.user) {
        throw new ApiError(httpStatus.UNAUTHORIZED, "Authentication required.");
    }

    const result = await authServices.createStaffUser(req.body, req.user, req.ip);

    sendResponse(res, {
        statusCode: httpStatus.CREATED,
        success: true,
        message: "Staff account created successfully.",
        data: result,
    });
});

const deleteUserByAdmin = catchAsync(async (req: Request, res: Response) => {
    if (!req.user) {
        throw new ApiError(httpStatus.UNAUTHORIZED, "Authentication required.");
    }

    const userId = req.params.userId as string;
    await authServices.deleteUser(userId, req.user.id, req.ip, req.user.role);

    sendResponse(res, {
        statusCode: httpStatus.OK,
        success: true,
        message: "User deleted successfully.",
        data: null,
    });
});

export const authControllers = {
    register,
    login,
    verifyEmail,
    resendVerificationEmail,
    getMe,
    logout,
    refreshAccessToken,
    requestPasswordReset,
    resetPassword,
    updateProfile,
    changePassword,
    updateEmail,
    verifyNewEmail,
    deleteAccount,
    getStaff,
    createStaff,
    deleteUserByAdmin,
};
