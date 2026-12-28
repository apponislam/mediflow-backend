import { Router } from "express";
import auth from "../../middlewares/auth";
import authorize from "../../middlewares/authorized";
import validateRequest from "../../middlewares/validateRequest";
import { authControllers } from "./auth.controllers";
import { authValidation } from "./auth.validation";

const router = Router();

// Public routes
router.post("/register", validateRequest(authValidation.registerSchema), authControllers.register);
router.post("/login", validateRequest(authValidation.loginSchema), authControllers.login);
router.get("/verify-email", authControllers.verifyEmail);
router.post("/verify-email", validateRequest(authValidation.verifyEmailSchema), authControllers.verifyEmail);
router.post("/resend-verification", validateRequest(authValidation.emailOnlySchema), authControllers.resendVerificationEmail);
router.post("/refresh-token", validateRequest(authValidation.refreshTokenSchema), authControllers.refreshAccessToken);
router.post("/forgot-password", validateRequest(authValidation.emailOnlySchema), authControllers.requestPasswordReset);
router.post("/reset-password", validateRequest(authValidation.resetPasswordSchema), authControllers.resetPassword);
router.get("/verify-new-email", authControllers.verifyNewEmail);

// Protected routes (require auth)
router.get("/me", auth, authControllers.getMe);
router.post("/logout", auth, authControllers.logout);
router.patch("/profile", auth, validateRequest(authValidation.updateProfileSchema), authControllers.updateProfile);
router.post("/change-password", auth, validateRequest(authValidation.changePasswordSchema), authControllers.changePassword);
router.post("/update-email", auth, validateRequest(authValidation.updateEmailSchema), authControllers.updateEmail);
router.delete("/me", auth, authControllers.deleteAccount);

// Admin only routes
router.post(
    "/staff",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN"]),
    validateRequest(authValidation.createStaffSchema),
    authControllers.createStaff
);
router.delete("/:userId", auth, authorize(["SUPER_ADMIN", "ADMIN"]), authControllers.deleteUserByAdmin);

export const authRoutes = router;
