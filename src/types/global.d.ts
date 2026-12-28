import type { UserRole, UserStatus } from "../generated/prisma/client";

export type AuthUser = {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    role: UserRole;
    status: UserStatus;
    branchId: string | null;
    isEmailVerified: boolean;
};

export type JwtUserPayload = {
    id: string;
    email: string;
    role: UserRole;
    branchId: string | null;
};

declare global {
    namespace Express {
        interface Request {
            user?: AuthUser;
        }
    }
}
