import bcrypt from "bcrypt";
import config from "../../config";
import prisma from "../../lib/prisma";

export const seedAdmin = async () => {
    try {
        const { initial_admin_name, initial_admin_email, initial_admin_password, initial_admin_phone } = config;

        const missingFields: string[] = [];
        if (!initial_admin_name) missingFields.push("INITIAL_ADMIN_NAME");
        if (!initial_admin_email) missingFields.push("INITIAL_ADMIN_EMAIL");
        if (!initial_admin_password || initial_admin_password === "<INITIAL_ADMIN_PASSWORD>") {
            missingFields.push("INITIAL_ADMIN_PASSWORD");
        }
        if (!initial_admin_phone) missingFields.push("INITIAL_ADMIN_PHONE");

        if (missingFields.length > 0) {
            console.log(`Skipping initial admin seeding: missing environment variable(s) [${missingFields.join(", ")}]`);
            return;
        }

        const adminExists = await prisma.user.findFirst({
            where: {
                role: { in: ["SUPER_ADMIN", "ADMIN"] },
                isDeleted: false,
            },
            select: { id: true, email: true },
        });

        if (adminExists) {
            console.log(`Admin already exists (${adminExists.email}), skipping creation.`);
            return;
        }

        const hashedPassword = await bcrypt.hash(initial_admin_password as string, config.bcrypt_salt_rounds);

        const created = await prisma.user.create({
            data: {
                name: initial_admin_name as string,
                email: (initial_admin_email as string).trim().toLowerCase(),
                phone: initial_admin_phone as string,
                password: hashedPassword,
                role: "SUPER_ADMIN",
                status: "ACTIVE",
                isEmailVerified: true,
            },
            select: { id: true, email: true },
        });

        console.log("Super Admin created:", created.email);
    } catch (error) {
        console.error("Error seeding admin:", error);
    }
};
