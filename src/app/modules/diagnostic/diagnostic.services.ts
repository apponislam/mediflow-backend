import crypto from "crypto";
import fs from "fs";
import httpStatus from "http-status";
import { z } from "zod";
import type { Prisma } from "../../../generated/prisma/client";
import ApiError from "../../../errors/ApiError";
import { sendReportReadyEmail } from "../../../utils/emailTemplates";
import config from "../../config";
import prisma from "../../lib/prisma";
import { ensureBranchAccess } from "../../lib/branchAccess";
import { deleteUploadedFile, PRIVATE_REPORTS_DIR, resolveSafeUploadPath } from "../../middlewares/upload";
import type { AuthUser } from "../../../types/global";
import { auditLogServices } from "../auditLog/auditLog.services";
import { diagnosticValidation } from "./diagnostic.validation";

type CreateTestInput = z.infer<typeof diagnosticValidation.createTestSchema>;
type CreateOrderInput = z.infer<typeof diagnosticValidation.createOrderSchema>;
type CreateSampleInput = z.infer<typeof diagnosticValidation.createSampleSchema>;
type UpdateSampleStatusInput = z.infer<typeof diagnosticValidation.updateSampleStatusSchema>;
type UpsertReportInput = z.infer<typeof diagnosticValidation.upsertReportSchema>;
type ReviewReportInput = z.infer<typeof diagnosticValidation.reviewReportSchema>;

const generateCode = (prefix: string) => {
    const year = new Date().getFullYear();
    const random = crypto.randomBytes(3).toString("hex").toUpperCase();
    return `${prefix}-${year}-${random}`;
};

// ============================================================================
// TEST CATALOG
// ============================================================================

export const generateUniqueTestCode = async (name: string): Promise<string> => {
    const prefix =
        name
            .replace(/[^a-zA-Z0-9]/g, "")
            .toUpperCase()
            .slice(0, 3)
            .padEnd(3, "X") || "TST";

    for (let num = 1; num <= 999; num++) {
        const candidate = `${prefix}-${String(num).padStart(2, "0")}`;
        const existing = await prisma.diagnosticTest.findUnique({
            where: { code: candidate },
            select: { id: true },
        });
        if (!existing) {
            return candidate;
        }
    }

    throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Could not generate a unique test code.");
};

const createTest = async (data: CreateTestInput, actor: AuthUser, ipAddress?: string) => {
    const code = data.code || (await generateUniqueTestCode(data.name));
    const test = await prisma.diagnosticTest.create({
        data: {
            code,
            name: data.name,
            category: data.category,
            sampleType: data.sampleType,
            description: data.description,
            price: data.price,
            turnaroundHours: data.turnaroundHours,
            referenceRanges: data.referenceRanges as Prisma.InputJsonValue | undefined,
        },
    });

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: actor.branchId,
        action: "CREATE",
        entity: "DiagnosticTest",
        entityId: test.id,
        newValues: { code: test.code, name: test.name, price: test.price.toString() },
        ipAddress,
    });

    return test;
};

const getTests = async (query: { category?: string; search?: string; activeOnly?: string }) => {
    const where: Prisma.DiagnosticTestWhereInput = {
        ...(query.activeOnly !== "false" && { isActive: true }),
        ...(query.category && { category: query.category }),
        ...(query.search && {
            OR: [{ name: { contains: query.search, mode: "insensitive" } }, { code: { contains: query.search, mode: "insensitive" } }],
        }),
    };

    return prisma.diagnosticTest.findMany({
        where,
        orderBy: [{ category: "asc" }, { name: "asc" }],
    });
};

// ============================================================================
// LAB ORDERS & SAMPLES
// ============================================================================

const createLabOrder = async (data: CreateOrderInput, actor: AuthUser, ipAddress?: string) => {
    const [patient, branch, tests] = await Promise.all([
        prisma.patient.findFirst({ where: { id: data.patientId, isDeleted: false }, select: { id: true } }),
        prisma.branch.findFirst({ where: { id: data.branchId, isActive: true }, select: { id: true } }),
        prisma.diagnosticTest.findMany({
            where: { id: { in: data.testIds }, isActive: true },
            select: { id: true, price: true, turnaroundHours: true },
        }),
    ]);

    if (!patient) throw new ApiError(httpStatus.NOT_FOUND, "Patient not found.");
    if (!branch) throw new ApiError(httpStatus.NOT_FOUND, "Branch not found.");
    if (tests.length !== new Set(data.testIds).size) {
        throw new ApiError(httpStatus.BAD_REQUEST, "One or more diagnostic tests are invalid or inactive.");
    }

    const maxHours = Math.max(...tests.map((t) => t.turnaroundHours));
    const expectedReadyAt = new Date(Date.now() + maxHours * 60 * 60 * 1000);

    const order = await prisma.labOrder.create({
        data: {
            orderCode: generateCode("LAB"),
            patientId: data.patientId,
            branchId: data.branchId,
            doctorId: data.doctorId,
            createdById: actor.id,
            priority: data.priority,
            status: "PENDING",
            notes: data.notes,
            expectedReadyAt,
            items: {
                create: tests.map((t) => ({
                    diagnosticTestId: t.id,
                    unitPrice: t.price, // Price snapshot at order time
                    status: "COLLECTED",
                })),
            },
        },
        include: {
            items: { include: { diagnosticTest: { select: { id: true, code: true, name: true, sampleType: true } } } },
            patient: { select: { id: true, patientCode: true, name: true } },
            branch: { select: { id: true, name: true, code: true } },
        },
    });

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: data.branchId,
        action: "CREATE",
        entity: "LabOrder",
        entityId: order.id,
        newValues: { orderCode: order.orderCode, patientId: data.patientId, testCount: tests.length },
        ipAddress,
    });

    return order;
};

const getLabOrderById = async (orderId: string, actor: AuthUser) => {
    const order = await prisma.labOrder.findUnique({
        where: { id: orderId },
        include: {
            patient: { select: { id: true, patientCode: true, name: true, phone: true, email: true, userId: true } },
            branch: { select: { id: true, name: true, code: true } },
            samples: true,
            items: {
                include: {
                    diagnosticTest: { select: { id: true, code: true, name: true, sampleType: true, turnaroundHours: true } },
                    sample: { select: { id: true, sampleCode: true, status: true } },
                    report: {
                        select: {
                            id: true,
                            reportCode: true,
                            status: true,
                            isAbnormal: true,
                            isCritical: true,
                            fileUrl: true,
                            approvedAt: true,
                            publishedAt: true,
                        },
                    },
                },
            },
        },
    });

    if (!order) throw new ApiError(httpStatus.NOT_FOUND, "Lab order not found.");
    ensureBranchAccess(actor, order.branchId);

    if (actor.role === "PATIENT" && order.patient.userId !== actor.id) {
        throw new ApiError(httpStatus.FORBIDDEN, "You are not authorized to view this lab order.");
    }
    ensureBranchAccess(actor, order.branchId);

    return {
        ...order,
        items: order.items.map((item) => ({
            ...item,
            report: item.report
                ? {
                      ...item.report,
                      hasFile: Boolean(item.report.fileUrl),
                      downloadUrl: item.report.fileUrl ? `/api/v1/diagnostics/reports/${item.report.id}/download` : null,
                      fileUrl: undefined,
                  }
                : null,
        })),
    };
};

const createSample = async (orderId: string, data: CreateSampleInput, actor: AuthUser, ipAddress?: string) => {
    const order = await prisma.labOrder.findUnique({
        where: { id: orderId },
        select: { id: true, branchId: true, items: { select: { id: true } } },
    });

    if (!order) throw new ApiError(httpStatus.NOT_FOUND, "Lab order not found.");
    ensureBranchAccess(actor, order.branchId);

    const validItemIds = new Set(order.items.map((item) => item.id));
    if (data.orderItemIds.some((id) => !validItemIds.has(id))) {
        throw new ApiError(httpStatus.BAD_REQUEST, "One or more order items do not belong to this lab order.");
    }

    const sample = await prisma.$transaction(async (tx) => {
        const created = await tx.sample.create({
            data: {
                sampleCode: generateCode("SMP"),
                labOrderId: order.id,
                branchId: order.branchId,
                sampleType: data.sampleType,
                status: "COLLECTED",
                collectedById: actor.id,
                collectedAt: new Date(),
            },
        });

        await tx.labOrderItem.updateMany({
            where: { id: { in: data.orderItemIds } },
            data: { sampleId: created.id, status: "COLLECTED" },
        });

        await tx.labOrder.update({
            where: { id: order.id },
            data: { status: "SAMPLE_COLLECTED", version: { increment: 1 } },
        });

        return created;
    });

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: order.branchId,
        action: "CREATE",
        entity: "Sample",
        entityId: sample.id,
        newValues: { sampleCode: sample.sampleCode, labOrderId: order.id, itemCount: data.orderItemIds.length },
        ipAddress,
    });

    return sample;
};

const updateSampleStatus = async (sampleId: string, data: UpdateSampleStatusInput, actor: AuthUser, ipAddress?: string) => {
    const sample = await prisma.sample.findUnique({ where: { id: sampleId } });
    if (!sample) throw new ApiError(httpStatus.NOT_FOUND, "Sample not found.");
    ensureBranchAccess(actor, sample.branchId);

    const updated = await prisma.$transaction(async (tx) => {
        const res = await tx.sample.update({
            where: { id: sampleId },
            data: {
                status: data.status,
                ...(data.status === "RECEIVED" && { receivedAt: new Date() }),
                ...(data.status === "REJECTED" && { rejectionReason: data.rejectionReason }),
            },
        });

        await tx.labOrderItem.updateMany({
            where: { sampleId },
            data: { status: data.status },
        });

        if (data.status === "PROCESSING") {
            await tx.labOrder.update({
                where: { id: sample.labOrderId },
                data: { status: "PROCESSING", version: { increment: 1 } },
            });
        }

        return res;
    });

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: sample.branchId,
        action: "STATUS_CHANGE",
        entity: "Sample",
        entityId: sampleId,
        oldValues: { status: sample.status },
        newValues: { status: updated.status, rejectionReason: data.rejectionReason },
        ipAddress,
    });

    return updated;
};

// ============================================================================
// REPORTS: ENTRY, APPROVAL, SECURE FILE UPLOAD & AUTHENTICATED DOWNLOAD
// ============================================================================

const upsertReport = async (orderItemId: string, data: UpsertReportInput, actor: AuthUser, ipAddress?: string) => {
    const orderItem = await prisma.labOrderItem.findUnique({
        where: { id: orderItemId },
        include: { labOrder: { select: { id: true, branchId: true } }, report: { select: { id: true, status: true } } },
    });

    if (!orderItem) throw new ApiError(httpStatus.NOT_FOUND, "Lab order item not found.");
    ensureBranchAccess(actor, orderItem.labOrder.branchId);

    if (orderItem.report?.status === "APPROVED" || orderItem.report?.status === "PUBLISHED") {
        throw new ApiError(httpStatus.CONFLICT, "Approved or published reports cannot be overwritten.");
    }

    const nextStatus = data.submitForApproval ? "PENDING_APPROVAL" : "DRAFT";

    const report = await prisma.diagnosticReport.upsert({
        where: { labOrderItemId: orderItemId },
        create: {
            reportCode: generateCode("RPT"),
            labOrderItemId: orderItemId,
            result: data.result as Prisma.InputJsonValue | undefined,
            remarks: data.remarks,
            isAbnormal: data.isAbnormal,
            isCritical: data.isCritical,
            status: nextStatus,
            enteredById: actor.id,
        },
        update: {
            result: data.result as Prisma.InputJsonValue | undefined,
            remarks: data.remarks,
            isAbnormal: data.isAbnormal,
            isCritical: data.isCritical,
            status: nextStatus,
            rejectionReason: null,
            enteredById: actor.id,
            version: { increment: 1 },
        },
    });

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: orderItem.labOrder.branchId,
        action: orderItem.report ? "UPDATE" : "CREATE",
        entity: "DiagnosticReport",
        entityId: report.id,
        newValues: { status: report.status, isAbnormal: report.isAbnormal, isCritical: report.isCritical },
        ipAddress,
    });

    return report;
};

const attachReportFile = async (reportId: string, filename: string, actor: AuthUser, ipAddress?: string) => {
    const existing = await prisma.diagnosticReport.findUnique({
        where: { id: reportId },
        include: {
            labOrderItem: {
                include: { labOrder: { select: { branchId: true } } },
            },
        },
    });

    if (!existing) {
        await deleteUploadedFile(PRIVATE_REPORTS_DIR, filename);
        throw new ApiError(httpStatus.NOT_FOUND, "Diagnostic report not found.");
    }
    try {
        ensureBranchAccess(actor, existing.labOrderItem.labOrder.branchId);
    } catch (err) {
        await deleteUploadedFile(PRIVATE_REPORTS_DIR, filename);
        throw err;
    }

    if (existing.status === "APPROVED" || existing.status === "PUBLISHED") {
        await deleteUploadedFile(PRIVATE_REPORTS_DIR, filename);
        throw new ApiError(httpStatus.CONFLICT, "Cannot replace file on an approved or published report.");
    }

    let updated;
    try {
        updated = await prisma.diagnosticReport.update({
            where: { id: reportId },
            data: {
                fileUrl: filename,
                version: { increment: 1 },
            },
            select: {
                id: true,
                reportCode: true,
                status: true,
                fileUrl: true,
                version: true,
                updatedAt: true,
            },
        });
    } catch (err) {
        await deleteUploadedFile(PRIVATE_REPORTS_DIR, filename);
        throw err;
    }

    if (existing.fileUrl && existing.fileUrl !== filename) {
        await deleteUploadedFile(PRIVATE_REPORTS_DIR, existing.fileUrl);
    }

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: existing.labOrderItem.labOrder.branchId,
        action: "UPDATE",
        entity: "DiagnosticReport",
        entityId: reportId,
        oldValues: { fileUrl: existing.fileUrl },
        newValues: { fileUrl: filename },
        reason: "Uploaded diagnostic report file",
        ipAddress,
    });

    return {
        ...updated,
        downloadUrl: `/api/v1/diagnostics/reports/${reportId}/download`,
    };
};

const reviewReport = async (reportId: string, data: ReviewReportInput, actor: AuthUser, ipAddress?: string) => {
    const existing = await prisma.diagnosticReport.findUnique({
        where: { id: reportId },
        include: {
            labOrderItem: {
                include: {
                    diagnosticTest: { select: { name: true } },
                    labOrder: {
                        include: {
                            patient: { select: { id: true, name: true, email: true, userId: true } },
                            items: { select: { id: true, report: { select: { status: true } } } },
                        },
                    },
                },
            },
        },
    });

    if (!existing) throw new ApiError(httpStatus.NOT_FOUND, "Diagnostic report not found.");
    ensureBranchAccess(actor, existing.labOrderItem.labOrder.branchId);

    // Optimistic concurrency guard
    if (data.version !== undefined && existing.version !== data.version) {
        throw new ApiError(httpStatus.CONFLICT, "This report was updated by another user. Please refresh and try again.");
    }

    // Separation of duties: the person who entered results cannot approve their own report
    if (data.action === "APPROVE" && existing.enteredById === actor.id && actor.role !== "SUPER_ADMIN") {
        throw new ApiError(httpStatus.FORBIDDEN, "You cannot approve a report that you entered yourself.");
    }

    const now = new Date();
    const nextStatus = data.action === "APPROVE" ? "PUBLISHED" : data.action === "REJECT" ? "REJECTED" : "REVISION_REQUESTED";

    const updated = await prisma.$transaction(async (tx) => {
        const report = await tx.diagnosticReport.update({
            where: { id: reportId },
            data: {
                status: nextStatus,
                approvedById: data.action === "APPROVE" ? actor.id : null,
                approvedAt: data.action === "APPROVE" ? now : null,
                publishedAt: data.action === "APPROVE" ? now : null,
                rejectionReason: data.action === "APPROVE" ? null : data.rejectionReason,
                version: { increment: 1 },
            },
        });

        if (data.action === "APPROVE") {
            const allItemsReady = existing.labOrderItem.labOrder.items.every((item) => {
                if (item.id === existing.labOrderItemId) return true;
                return item.report?.status === "APPROVED" || item.report?.status === "PUBLISHED";
            });

            await tx.labOrder.update({
                where: { id: existing.labOrderItem.labOrder.id },
                data: {
                    status: allItemsReady ? "READY" : "PARTIALLY_READY",
                    version: { increment: 1 },
                },
            });

            await tx.notification.create({
                data: {
                    userId: existing.labOrderItem.labOrder.patient.userId,
                    patientId: existing.labOrderItem.labOrder.patient.id,
                    channel: "IN_APP",
                    type: report.isCritical ? "REPORT_CRITICAL" : "REPORT_READY",
                    title: report.isCritical ? "Urgent: Diagnostic Report Ready" : "Diagnostic Report Ready",
                    message: `Your ${existing.labOrderItem.diagnosticTest.name} report (${report.reportCode}) is ready to view.`,
                    dedupeKey: `report-ready:${report.id}:${report.version}`,
                },
            });
        }

        return report;
    });

    if (data.action === "APPROVE" && existing.labOrderItem.labOrder.patient.email) {
        sendReportReadyEmail(existing.labOrderItem.labOrder.patient.email, existing.labOrderItem.labOrder.patient.name, {
            orderCode: existing.labOrderItem.labOrder.orderCode,
            testName: existing.labOrderItem.diagnosticTest.name,
            reportUrl: `${config.client_url}/reports/${reportId}`,
            isCritical: updated.isCritical,
        });
    }

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: existing.labOrderItem.labOrder.branchId,
        action: data.action === "APPROVE" ? "APPROVE" : "REJECT",
        entity: "DiagnosticReport",
        entityId: reportId,
        oldValues: { status: existing.status },
        newValues: { status: updated.status },
        reason: data.rejectionReason,
        ipAddress,
    });

    return updated;
};

const getReportFileForDownload = async (reportId: string, actor: AuthUser, ipAddress?: string) => {
    const report = await prisma.diagnosticReport.findUnique({
        where: { id: reportId },
        include: {
            labOrderItem: {
                include: {
                    labOrder: {
                        include: {
                            patient: { select: { id: true, userId: true } },
                        },
                    },
                },
            },
        },
    });

    if (!report) throw new ApiError(httpStatus.NOT_FOUND, "Diagnostic report not found.");
    if (!report.fileUrl) throw new ApiError(httpStatus.NOT_FOUND, "No file has been uploaded for this report yet.");

    const order = report.labOrderItem.labOrder;

    // Strict patient privacy enforcement
    if (actor.role === "PATIENT") {
        if (order.patient.userId !== actor.id) {
            throw new ApiError(httpStatus.FORBIDDEN, "You are not authorized to download this report.");
        }
        if (report.status !== "APPROVED" && report.status !== "PUBLISHED") {
            throw new ApiError(httpStatus.FORBIDDEN, "This report is not ready for download yet.");
        }
    } else if (actor.role === "DOCTOR") {
        const doctor = await prisma.doctor.findUnique({ where: { userId: actor.id }, select: { id: true } });
        const isOrderingDoctor = Boolean(doctor && order.doctorId === doctor.id);
        if (!isOrderingDoctor && doctor) {
            const hasRelationship = await prisma.appointment.findFirst({
                where: { doctorId: doctor.id, patientId: order.patient.id },
                select: { id: true },
            });
            if (!hasRelationship) {
                throw new ApiError(httpStatus.FORBIDDEN, "You can only download reports for your own patients.");
            }
        } else if (!doctor) {
            throw new ApiError(httpStatus.FORBIDDEN, "Doctor profile not found.");
        }
    } else {
        ensureBranchAccess(actor, order.branchId);
    }

    const filePath = resolveSafeUploadPath(PRIVATE_REPORTS_DIR, report.fileUrl);
    if (!fs.existsSync(filePath)) {
        throw new ApiError(httpStatus.NOT_FOUND, "Report file is missing from storage.");
    }

    await auditLogServices.createAuditLog({
        userId: actor.id,
        branchId: order.branchId,
        action: "ACCESS_SENSITIVE",
        entity: "DiagnosticReport",
        entityId: reportId,
        reason: "Downloaded diagnostic report file",
        ipAddress,
    });

    return {
        filePath,
        downloadName: `${report.reportCode}${report.fileUrl.slice(report.fileUrl.lastIndexOf("."))}`,
    };
};

const getMyReports = async (actor: AuthUser) => {
    const patient = await prisma.patient.findFirst({
        where: { userId: actor.id, isDeleted: false },
        select: { id: true },
    });

    if (!patient) {
        return [];
    }

    const reports = await prisma.diagnosticReport.findMany({
        where: {
            status: { in: ["APPROVED", "PUBLISHED"] },
            labOrderItem: {
                labOrder: { patientId: patient.id },
            },
        },
        orderBy: { publishedAt: "desc" },
        select: {
            id: true,
            reportCode: true,
            status: true,
            isAbnormal: true,
            isCritical: true,
            remarks: true,
            result: true,
            fileUrl: true,
            publishedAt: true,
            labOrderItem: {
                select: {
                    diagnosticTest: { select: { code: true, name: true, category: true } },
                    labOrder: { select: { orderCode: true, branch: { select: { name: true, code: true } } } },
                },
            },
        },
    });

    return reports.map((r) => ({
        ...r,
        hasFile: Boolean(r.fileUrl),
        downloadUrl: r.fileUrl ? `/api/v1/diagnostics/reports/${r.id}/download` : null,
        fileUrl: undefined,
    }));
};

export const diagnosticServices = {
    createTest,
    getTests,
    createLabOrder,
    getLabOrderById,
    createSample,
    updateSampleStatus,
    upsertReport,
    attachReportFile,
    reviewReport,
    getReportFileForDownload,
    getMyReports,
};
