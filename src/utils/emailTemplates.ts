import { sendMail } from "./sendMail";

const escapeHtml = (value: string): string =>
    value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

export const buildEmailHtml = (
    title: string,
    greeting: string,
    body: string,
    buttonText?: string,
    buttonUrl?: string
): string => `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px; border: 1px solid #d5e0dd; border-radius: 12px; background: #faf9f6;">
        <h2 style="color: #134a42; margin: 0 0 6px; letter-spacing: 0.02em;">MediFlow</h2>
        <p style="color: #5c706b; font-size: 13px; margin: 0 0 24px;">${escapeHtml(title)}</p>
        <p style="color: #134a42; font-size: 15px; font-weight: 600;">Hello ${escapeHtml(greeting)},</p>
        <div style="color: #2d443f; font-size: 14px; line-height: 1.65;">${body}</div>
        ${
            buttonText && buttonUrl
                ? `<div style="margin: 28px 0; text-align: center;">
                       <a href="${buttonUrl}" style="background: #134a42; color: #faf9f6; padding: 12px 28px; border-radius: 8px; text-decoration: none; font-weight: 600; display: inline-block;">${escapeHtml(buttonText)}</a>
                   </div>`
                : ""
        }
        <p style="color: #5c706b; font-size: 12px; margin-top: 28px; border-top: 1px solid #e3ebe9; padding-top: 16px;">
            If you did not expect this email, you can safely ignore it.<br/>
            &copy; ${new Date().getFullYear()} MediFlow Healthcare &amp; Diagnostics
        </p>
    </div>
`;

// ============================================================================
// AUTH EMAILS
// ============================================================================

export const sendVerificationEmail = (email: string, name: string, verifyUrl: string, patientCode?: string) => {
    const idLine = patientCode
        ? `<p>Welcome to MediFlow! Your unified Patient ID is <strong>${escapeHtml(patientCode)}</strong>.</p>`
        : "";
    const body = `${idLine}<p>Please verify your email address within <strong>24 hours</strong> to activate all account features.</p>`;

    sendMail(
        email,
        "Verify Your Email - MediFlow",
        buildEmailHtml("Email Verification", name, body, "Verify Email", verifyUrl)
    );
};

export const sendWelcomeEmail = (email: string, name: string, patientCode?: string) => {
    const idLine = patientCode
        ? `<p>Your global Patient ID is <strong>${escapeHtml(patientCode)}</strong>. You can use this ID at any MediFlow branch.</p>`
        : "";
    const body = `<p>Your MediFlow account is ready.</p>${idLine}<p>Book appointments, track live queues, and download diagnostic reports anytime.</p>`;

    sendMail(email, "Welcome to MediFlow", buildEmailHtml("Welcome", name, body));
};

export const sendPasswordResetEmail = (email: string, name: string, resetUrl: string) => {
    const body = `<p>We received a request to reset your password.</p><p>Click the button below to choose a new password. This link expires in <strong>15 minutes</strong> and can only be used once.</p>`;

    sendMail(
        email,
        "Reset Your Password - MediFlow",
        buildEmailHtml("Password Reset Request", name, body, "Reset Password", resetUrl)
    );
};

export const sendEmailUpdateVerificationEmail = (email: string, name: string, verifyUrl: string) => {
    const body = `<p>Please confirm your new email address by clicking the button below. This link expires in <strong>24 hours</strong>.</p>`;

    sendMail(
        email,
        "Confirm Your New Email - MediFlow",
        buildEmailHtml("Email Address Update", name, body, "Confirm New Email", verifyUrl)
    );
};

// ============================================================================
// HEALTHCARE & DIAGNOSTIC EMAILS
// ============================================================================

export const sendAppointmentConfirmedEmail = (
    email: string,
    name: string,
    details: { appointmentCode: string; doctorName: string; branchName: string; date: string; time: string; serialNumber?: number | null }
) => {
    const serial = details.serialNumber ? `<br/><strong>Serial:</strong> #${details.serialNumber}` : "";
    const body = `
        <p>Your appointment has been confirmed.</p>
        <p style="background: #f0f4f2; border-left: 3px solid #134a42; padding: 12px 16px; border-radius: 6px;">
            <strong>Appointment Code:</strong> ${escapeHtml(details.appointmentCode)}<br/>
            <strong>Doctor:</strong> ${escapeHtml(details.doctorName)}<br/>
            <strong>Branch:</strong> ${escapeHtml(details.branchName)}<br/>
            <strong>Date &amp; Time:</strong> ${escapeHtml(details.date)} at ${escapeHtml(details.time)}${serial}
        </p>
    `;

    sendMail(email, `Appointment Confirmed (${details.appointmentCode}) - MediFlow`, buildEmailHtml("Appointment Confirmation", name, body));
};

export const sendScheduleChangedEmail = (
    email: string,
    name: string,
    details: { doctorName: string; branchName: string; date: string; reason?: string; rescheduleUrl?: string }
) => {
    const reasonLine = details.reason ? `<br/><strong>Reason:</strong> ${escapeHtml(details.reason)}` : "";
    const body = `
        <p>An urgent change has been made to your doctor's schedule.</p>
        <p style="background: #f0f4f2; border-left: 3px solid #134a42; padding: 12px 16px; border-radius: 6px;">
            <strong>Doctor:</strong> ${escapeHtml(details.doctorName)}<br/>
            <strong>Branch:</strong> ${escapeHtml(details.branchName)}<br/>
            <strong>Affected Date:</strong> ${escapeHtml(details.date)}${reasonLine}
        </p>
        <p>Please reschedule your appointment or contact reception for assistance.</p>
    `;

    sendMail(
        email,
        "Important: Doctor Schedule Updated - MediFlow",
        buildEmailHtml("Schedule Change Notice", name, body, details.rescheduleUrl ? "Reschedule Appointment" : undefined, details.rescheduleUrl)
    );
};

export const sendReportReadyEmail = (
    email: string,
    name: string,
    details: { orderCode: string; testName: string; reportUrl?: string; isCritical?: boolean }
) => {
    const criticalNote = details.isCritical
        ? `<p style="color: #991b1b; font-weight: 600;">Please review this report promptly and consult your doctor.</p>`
        : "";
    const body = `
        <p>Your diagnostic test report is approved and ready to view.</p>
        <p style="background: #f0f4f2; border-left: 3px solid #134a42; padding: 12px 16px; border-radius: 6px;">
            <strong>Order Code:</strong> ${escapeHtml(details.orderCode)}<br/>
            <strong>Test:</strong> ${escapeHtml(details.testName)}
        </p>
        ${criticalNote}
    `;

    sendMail(
        email,
        `Your Lab Report Is Ready (${details.orderCode}) - MediFlow`,
        buildEmailHtml("Diagnostic Report Ready", name, body, details.reportUrl ? "View Report" : undefined, details.reportUrl)
    );
};

export const sendPaymentReceiptEmail = (
    email: string,
    name: string,
    details: { invoiceNumber: string; paymentNumber: string; amountPaid: string; dueAmount: string; method: string }
) => {
    const body = `
        <p>We have received your payment. Here is your summary:</p>
        <p style="background: #f0f4f2; border-left: 3px solid #134a42; padding: 12px 16px; border-radius: 6px;">
            <strong>Invoice:</strong> ${escapeHtml(details.invoiceNumber)}<br/>
            <strong>Payment #:</strong> ${escapeHtml(details.paymentNumber)}<br/>
            <strong>Amount Paid:</strong> ${escapeHtml(details.amountPaid)} (${escapeHtml(details.method)})<br/>
            <strong>Remaining Due:</strong> ${escapeHtml(details.dueAmount)}
        </p>
    `;

    sendMail(email, `Payment Receipt (${details.paymentNumber}) - MediFlow`, buildEmailHtml("Payment Receipt", name, body));
};
