import prisma from "../../lib/prisma";
import { generateUniqueBranchCode } from "./branch.services";

const DEMO_BRANCHES = [
    {
        name: "MediFlow Dhanmondi Branch",
        address: "House 25, Road 7, Dhanmondi, Dhaka, Bangladesh",
        phone: "+8801712345678",
        email: "dhanmondi@mediflow.com",
    },
    {
        name: "MediFlow Mirpur Branch",
        address: "Section 10, Mirpur, Dhaka, Bangladesh",
        phone: "+8801812345678",
        email: "mirpur@mediflow.com",
    },
    {
        name: "MediFlow Uttara Branch",
        address: "Sector 7, Uttara, Dhaka, Bangladesh",
        phone: "+8801912345678",
        email: "uttara@mediflow.com",
    },
    {
        name: "MediFlow Chattogram Branch",
        address: "GEC Circle, Chattogram, Bangladesh",
        phone: "+8801612345678",
        email: "chattogram@mediflow.com",
    },
];

export const seedBranches = async () => {
    try {
        let createdCount = 0;

        for (const branch of DEMO_BRANCHES) {
            const existing = await prisma.branch.findFirst({
                where: { name: branch.name },
                select: { id: true },
            });

            if (!existing) {
                const code = await generateUniqueBranchCode(branch.name);
                await prisma.branch.create({
                    data: {
                        ...branch,
                        code,
                        isActive: true,
                    },
                });
                createdCount++;
            }
        }

        if (createdCount > 0) {
            console.log(`Seeded ${createdCount} demo branch(es).`);
        } else {
            console.log("Demo branches already exist, skipping creation.");
        }
    } catch (error) {
        console.error("Error seeding branches:", error);
    }
};
