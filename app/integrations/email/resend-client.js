const EmailOutbox = require("../../models/email-outbox.model");
const { postJsonWithTimeout } = require("../payment/http-client");

const RESEND_ENDPOINT = "https://api.resend.com/emails";

/** Gửi email qua Resend REST API (luôn có timeout 8s). */
const sendViaResend = async (
    { to, subject, html, attachments = [] },
    {
        apiKey = process.env.RESEND_API_KEY,
        from = process.env.MAIL_FROM || "3 Miền Cua <no-reply@3miencua.vn>",
        httpPost = postJsonWithTimeout,
    } = {},
) => {
    if (!apiKey) {
        throw new Error("Thiếu cấu hình RESEND_API_KEY");
    }

    const payload = { from, to, subject, html };
    if (attachments.length > 0) payload.attachments = attachments;

    const res = await httpPost(RESEND_ENDPOINT, payload, {
        headers: { Authorization: `Bearer ${apiKey}` },
        timeoutMs: 8000,
    });

    if (!res.ok) {
        throw new Error(res.data?.message || `Resend lỗi HTTP ${res.status}`);
    }

    return { id: res.data?.id || null };
};

/** Xử lý sự kiện Webhook từ Resend (delivered / bounced). */
const handleResendWebhook = async (event, OutboxModel = EmailOutbox) => {
    const providerMessageId = event?.data?.email_id;
    if (!providerMessageId) return { updated: false };

    if (event.type === "email.bounced") {
        await OutboxModel.updateOne(
            { providerMessageId },
            { $set: { status: "BOUNCED", lastError: event.data?.bounce?.message || "Email bounced" } },
        );
        return { updated: true, status: "BOUNCED" };
    }

    if (event.type === "email.delivered") {
        await OutboxModel.updateOne({ providerMessageId }, { $set: { status: "SENT", lastError: null } });
        return { updated: true, status: "SENT" };
    }

    return { updated: false };
};

module.exports = { sendViaResend, handleResendWebhook };