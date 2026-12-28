import { Router } from "express";
import auth from "../../middlewares/auth";
import authorize from "../../middlewares/authorized";
import checkAuth from "../../middlewares/checkAuth";
import validateRequest from "../../middlewares/validateRequest";
import { branchControllers } from "./branch.controllers";
import { branchValidation } from "./branch.validation";

const router = Router();

// Public branch directory (for booking); includeInactive requires admin auth
router.get("/", checkAuth, branchControllers.getBranches);
router.get("/:id", branchControllers.getBranchById);

// Management analytics summary (admin / accountant)
router.get(
    "/:id/summary",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN", "ACCOUNTANT"]),
    branchControllers.getBranchSummary
);

// Admin-only branch management
router.post(
    "/",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN"]),
    validateRequest(branchValidation.createBranchSchema),
    branchControllers.createBranch
);
router.patch(
    "/:id",
    auth,
    authorize(["SUPER_ADMIN", "ADMIN"]),
    validateRequest(branchValidation.updateBranchSchema),
    branchControllers.updateBranch
);

export const branchRoutes = router;
