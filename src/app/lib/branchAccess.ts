import httpStatus from "http-status";
import ApiError from "../../errors/ApiError";
import type { AuthUser } from "../../types/global";

const BRANCH_SCOPED_ROLES = new Set<AuthUser["role"]>([
    "RECEPTIONIST",
    "LAB_TECHNICIAN",
    "LAB_MANAGER",
    "ACCOUNTANT",
]);

/**
 * Restricts branch-assigned operational staff to records belonging to their branch.
 * SUPER_ADMIN and ADMIN have cross-branch access. Staff without a branchId can float across branches.
 */
export const ensureBranchAccess = (actor: AuthUser, resourceBranchId: string): void => {
    if (actor.role === "SUPER_ADMIN" || actor.role === "ADMIN") return;
    if (!BRANCH_SCOPED_ROLES.has(actor.role)) return;
    if (!actor.branchId) return;

    if (actor.branchId !== resourceBranchId) {
        throw new ApiError(httpStatus.FORBIDDEN, "You are not authorized to access records from another branch.");
    }
};
