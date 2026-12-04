const { buildReservationIcs } = require("../app/integrations/email/ics-builder");
const { sendViaResend, handleResendWebhook } = require("../app/integrations/email/resend-client");

describe("Module 11B - Resend Client, Webhook & ICS Calendar", () => {
    test("buildReservationIcs sinh đúng chuẩn VCALENDAR/VEVENT chứa mã đặt bàn", () => {
        const ics = buildReservationIcs({
            code: "BK-2026-001",
            guestName: "Nguyễn Văn A",
            startTime: "2026-12-20T11:00:00.000Z",
            endTime: "2026-12-20T13:00:00.000Z",
        });

        expect(ics).toContain("BEGIN:VCALENDAR");
        expect(ics).toContain("BEGIN:VEVENT");
        expect(ics).toContain("DTSTART:20261220T110000Z");
        expect(ics).toContain("DTEND:20261220T130000Z");
        expect(ics).toContain("SUMMARY:Đặt bàn 3 Miền Cua - BK-2026-001");
    });

    test("sendViaResend báo lỗi nếu thiếu API key và trả về id khi gửi thành công", async () => {
        await expect(
            sendViaResend({ to: "a@test.com", subject: "Hi", html: "<p>1</p>" }, { apiKey: "" }),
        ).rejects.toThrow("RESEND_API_KEY");

        const fakeHttpPost = jest.fn().mockResolvedValue({ ok: true, status: 200, data: { id: "msg_123" } });
        const result = await sendViaResend(
            { to: "a@test.com", subject: "Hi", html: "<p>1</p>" },
            { apiKey: "re_test_key", httpPost: fakeHttpPost },
        );

        expect(result).toEqual({ id: "msg_123" });
        expect(fakeHttpPost).toHaveBeenCalledTimes(1);
    });

    test("handleResendWebhook cập nhật trạng thái BOUNCED khi nhận email.bounced", async () => {
        const fakeModel = { updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }) };

        const res = await handleResendWebhook(
            { type: "email.bounced", data: { email_id: "msg_999", bounce: { message: "Mailbox not found" } } },
            fakeModel,
        );

        expect(res).toEqual({ updated: true, status: "BOUNCED" });
        expect(fakeModel.updateOne).toHaveBeenCalledWith(
            { providerMessageId: "msg_999" },
            { $set: { status: "BOUNCED", lastError: "Mailbox not found" } },
        );
    });
});