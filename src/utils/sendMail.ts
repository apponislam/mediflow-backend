import config from "../app/config";
import { sendNodemailerMail } from "./nodemailer";

const sendResendMail = async (to: string | string[], subject: string, html: string, from?: string) => {
    const apiKey = config.mail.resend_api_key;
    if (!apiKey) {
        throw new Error("Missing RESEND_API_KEY in environment variables.");
    }

    const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            from: from || config.mail.from_email,
            to: Array.isArray(to) ? to : [to],
            subject,
            html,
        }),
    });

    if (!response.ok) {
        const body = await response.text();
        throw new Error(`Resend API error (${response.status}): ${body}`);
    }
};

export const sendMail = (to: string | string[], subject: string, html: string, from?: string) => {
    if (config.mail.driver === "RESEND") {
        sendResendMail(to, subject, html, from).catch((error: unknown) => {
            console.error("Resend email error:", error);
        });
    } else {
        sendNodemailerMail(to, subject, html, from);
    }
};
