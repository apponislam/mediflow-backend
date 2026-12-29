import bcrypt from "bcrypt";
import type { DayOfWeek, UserRole } from "../../../generated/prisma/client";
import config from "../../config";
import prisma from "../../lib/prisma";

const DEMO_PASSWORD = process.env.DEMO_SEED_PASSWORD || "Demo@1234";

const GLOBAL_STAFF: Array<{
    name: string;
    email: string;
    phone: string;
    role: UserRole;
}> = [
    { name: "Farhan Karim", email: "admin@mediflow.com", phone: "+8801700100001", role: "ADMIN" },
    { name: "Tasnia Ahmed", email: "reception@mediflow.com", phone: "+8801700100002", role: "RECEPTIONIST" },
    { name: "Sabbir Hossain", email: "accountant@mediflow.com", phone: "+8801700100003", role: "ACCOUNTANT" },
    { name: "Dr. Mahbub Alam", email: "labmanager@mediflow.com", phone: "+8801700100004", role: "LAB_MANAGER" },
];

const BRANCH_STAFF: Array<{
    branchName: string;
    doctor: {
        name: string;
        email: string;
        phone: string;
        specialization: string;
        qualification: string;
        licenseNumber: string;
        consultationFee: number;
        roomNumber: string;
        days: DayOfWeek[];
        startTime: string;
        endTime: string;
    };
    labTech: {
        name: string;
        email: string;
        phone: string;
    };
}> = [
    {
        branchName: "MediFlow Dhanmondi Branch",
        doctor: {
            name: "Dr. Nadia Islam",
            email: "dr.dhanmondi@mediflow.com",
            phone: "+8801700200001",
            specialization: "Cardiology",
            qualification: "MBBS, FCPS (Cardiology)",
            licenseNumber: "BMDC-DEMO-1001",
            consultationFee: 1200,
            roomNumber: "201",
            days: ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY"],
            startTime: "09:00",
            endTime: "13:00",
        },
        labTech: {
            name: "Rafiqul Islam",
            email: "lab.dhanmondi@mediflow.com",
            phone: "+8801700300001",
        },
    },
    {
        branchName: "MediFlow Mirpur Branch",
        doctor: {
            name: "Dr. Kamrul Hasan",
            email: "dr.mirpur@mediflow.com",
            phone: "+8801700200002",
            specialization: "Internal Medicine",
            qualification: "MBBS, MD (Medicine)",
            licenseNumber: "BMDC-DEMO-1002",
            consultationFee: 900,
            roomNumber: "105",
            days: ["SUNDAY", "MONDAY", "WEDNESDAY", "THURSDAY"],
            startTime: "10:00",
            endTime: "14:00",
        },
        labTech: {
            name: "Nusrat Jahan",
            email: "lab.mirpur@mediflow.com",
            phone: "+8801700300002",
        },
    },
    {
        branchName: "MediFlow Uttara Branch",
        doctor: {
            name: "Dr. Shirin Akter",
            email: "dr.uttara@mediflow.com",
            phone: "+8801700200003",
            specialization: "Pediatrics",
            qualification: "MBBS, DCH",
            licenseNumber: "BMDC-DEMO-1003",
            consultationFee: 800,
            roomNumber: "302",
            days: ["SUNDAY", "TUESDAY", "WEDNESDAY", "THURSDAY"],
            startTime: "15:00",
            endTime: "19:00",
        },
        labTech: {
            name: "Mehedi Hasan",
            email: "lab.uttara@mediflow.com",
            phone: "+8801700300003",
        },
    },
    {
        branchName: "MediFlow Chattogram Branch",
        doctor: {
            name: "Dr. Tanvir Chowdhury",
            email: "dr.chattogram@mediflow.com",
            phone: "+8801700200004",
            specialization: "Orthopedics",
            qualification: "MBBS, MS (Ortho)",
            licenseNumber: "BMDC-DEMO-1004",
            consultationFee: 1000,
            roomNumber: "204",
            days: ["SUNDAY", "MONDAY", "TUESDAY", "THURSDAY"],
            startTime: "09:30",
            endTime: "13:30",
        },
        labTech: {
            name: "Farzana Yasmin",
            email: "lab.chattogram@mediflow.com",
            phone: "+8801700300004",
        },
    },
];

export const seedDemoStaff = async () => {
    try {
        const hashedPassword = await bcrypt.hash(DEMO_PASSWORD, config.bcrypt_salt_rounds);
        let createdCount = 0;

        // Global / floating staff (can operate across all branches)
        for (const staff of GLOBAL_STAFF) {
            const existing = await prisma.user.findUnique({ where: { email: staff.email }, select: { id: true } });
            if (!existing) {
                await prisma.user.create({
                    data: {
                        ...staff,
                        password: hashedPassword,
                        status: "ACTIVE",
                        isEmailVerified: true,
                    },
                });
                createdCount++;
            }
        }

        // Branch-assigned staff: 1 Doctor (with weekly schedule) + 1 Lab Technician per branch
        for (const group of BRANCH_STAFF) {
            const branch = await prisma.branch.findFirst({ where: { name: group.branchName }, select: { id: true } });
            if (!branch) continue;

            // Doctor
            const existingDoctor = await prisma.user.findUnique({
                where: { email: group.doctor.email },
                select: { id: true },
            });
            if (!existingDoctor) {
                await prisma.$transaction(async (tx) => {
                    const user = await tx.user.create({
                        data: {
                            name: group.doctor.name,
                            email: group.doctor.email,
                            phone: group.doctor.phone,
                            password: hashedPassword,
                            role: "DOCTOR",
                            status: "ACTIVE",
                            branchId: branch.id,
                            isEmailVerified: true,
                        },
                        select: { id: true },
                    });

                    const doctor = await tx.doctor.create({
                        data: {
                            userId: user.id,
                            specialization: group.doctor.specialization,
                            qualification: group.doctor.qualification,
                            licenseNumber: group.doctor.licenseNumber,
                            consultationFee: group.doctor.consultationFee,
                            avgConsultMinutes: 15,
                            isActive: true,
                        },
                        select: { id: true },
                    });

                    await tx.doctorSchedule.createMany({
                        data: group.doctor.days.map((dayOfWeek) => ({
                            doctorId: doctor.id,
                            branchId: branch.id,
                            dayOfWeek,
                            startTime: group.doctor.startTime,
                            endTime: group.doctor.endTime,
                            slotDuration: 15,
                            consultationFee: group.doctor.consultationFee,
                            roomNumber: group.doctor.roomNumber,
                            isActive: true,
                        })),
                    });
                });
                createdCount++;
            }

            // Lab Technician
            const existingLabTech = await prisma.user.findUnique({
                where: { email: group.labTech.email },
                select: { id: true },
            });
            if (!existingLabTech) {
                await prisma.user.create({
                    data: {
                        name: group.labTech.name,
                        email: group.labTech.email,
                        phone: group.labTech.phone,
                        password: hashedPassword,
                        role: "LAB_TECHNICIAN",
                        status: "ACTIVE",
                        branchId: branch.id,
                        isEmailVerified: true,
                    },
                });
                createdCount++;
            }
        }

        if (createdCount > 0) {
            console.log(`Seeded ${createdCount} active demo staff/doctor account(s).`);
        } else {
            console.log("Demo staff accounts already exist, skipping creation.");
        }
    } catch (error) {
        console.error("Error seeding demo staff:", error);
    }
};
