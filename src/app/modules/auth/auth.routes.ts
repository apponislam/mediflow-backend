import { Router } from "express";
import auth from "../../middlewares/auth";
import authorize from "../../middlewares/authorized";
import { authRateLimiter } from "../../middlewares/rateLimit";
import validateRequest from "../../middlewares/validateRequest";
import { authControllers } from "./auth.controllers";
import { authValidation } from "./auth.validation";

const router = Router();

// Public routes (rate-limited against brute-force & spam)
router.post("/register", authRateLimiter, validateRequest(authValidation.registerSchema), authControllers.register);
router.post("/login", authRateLimiter, validateRequest(authValidation.loginSchema), authControllers.login);
router.get("/verify-email", authControllers.verifyEmail);
router.post("/verify-email", authRateLimiter, validateRequest(authValidation.verifyEmailSchema), authControllers.verifyEmail);
router.post("/resend-verification", authRateLimiter, validateRequest(authValidation.emailOnlySchema), authControllers.resendVerificationEmail);
router.post("/refresh-token", authRateLimiter, validateRequest(authValidation.refreshTokenSchema), authControllers.refreshAccessToken);
router.post("/forgot-password", authRateLimiter, validateRequest(authValidation.emailOnlySchema), authControllers.requestPasswordReset);
router.post("/reset-password", authRateLimiter, validateRequest(authValidation.resetPasswordSchema), authControllers.resetPassword);
router.get("/verify-new-email", authControllers.verifyNewEmail);

// Protected routes (require auth)
router.get("/me", auth, authControllers.getMe);
router.post("/logout", auth, authControllers.logout);
router.patch("/profile", auth, validateRequest(authValidation.updateProfileSchema), authControllers.updateProfile);
router.post("/change-password", auth, validateRequest(authValidation.changePasswordSchema), authControllers.changePassword);
router.post("/update-email", auth, validateRequest(authValidation.updateEmailSchema), authControllers.updateEmail);
router.delete("/me", auth, authControllers.deleteAccount);

// Admin only routes
router.get("/staff", auth, authorize(["SUPER_ADMIN", "ADMIN"]), authControllers.getStaff);
router.post(
    "/staff",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN"]),
    validateRequest(authValidation.createStaffSchema),
    authControllers.createStaff
);
router.delete("/:userId", auth, authorize(["SUPER_ADMIN", "ADMIN"]), authControllers.deleteUserByAdmin);

export const authRoutes = router;
