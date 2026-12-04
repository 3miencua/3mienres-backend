const EmailOutbox = require("../app/models/email-outbox.model");
const { computeNextRetry, processNextBatch } = require("../app/services/email-outbox.service");

describe("Module 11A - Email Outbox & Quota Guard", () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    test("computeNextRetry tính đúng Exponential Backoff (+1m, +5m, +15m)", () => {
        const base = new Date("2026-01-01T00:00:00.000Z");

        expect(computeNextRetry(1, base).toISOString()).toBe("2026-01-01T00:01:00.000Z");
        expect(computeNextRetry(2, base).toISOString()).toBe("2026-01-01T00:05:00.000Z");
        expect(computeNextRetry(3, base).toISOString()).toBe("2026-01-01T00:15:00.000Z");
    });

    test("Quota Guard: dừng gửi ngay khi số mail SENT hôm nay đạt dailyLimit", async () => {
        // Arrange
        jest.spyOn(EmailOutbox, "countDocuments").mockResolvedValue(100);
        const fakeSender = jest.fn();

        // Act
        const res = await processNextBatch({ dailyLimit: 100, sender: fakeSender });

        // Assert
        expect(res.quotaReached).toBe(true);
        expect(res.processed).toBe(0);
        expect(fakeSender).not.toHaveBeenCalled();
    });

    test("cập nhật SENT khi sender thành công và FAILED + backoff khi sender lỗi", async () => {
        // Arrange
        jest.spyOn(EmailOutbox, "countDocuments").mockResolvedValue(0);
        const okJob = { _id: "j1", to: "a@test.com", subject: "Hi", html: "<p>1</p>", attempts: 0, save: jest.fn() };
        const errJob = { _id: "j2", to: "b@test.com", subject: "Hi", html: "<p>2</p>", attempts: 0, save: jest.fn() };

        jest.spyOn(EmailOutbox, "find").mockReturnValue({
            sort: () => ({ limit: () => Promise.resolve([okJob, errJob]) }),
        });
        jest.spyOn(EmailOutbox, "findOneAndUpdate")
            .mockResolvedValueOnce(okJob)
            .mockResolvedValueOnce(errJob);

        const fakeSender = jest.fn()
            .mockResolvedValueOnce({ id: "re_ok_1" })
            .mockRejectedValueOnce(new Error("SMTP timeout"));

        // Act
        const res = await processNextBatch({ dailyLimit: 100, sender: fakeSender });

        // Assert
        expect(res.sent).toBe(1);
        expect(res.failed).toBe(1);
        expect(okJob.status).toBe("SENT");
        expect(okJob.providerMessageId).toBe("re_ok_1");
        expect(errJob.status).toBe("FAILED");
        expect(errJob.attempts).toBe(1);
        expect(errJob.lastError).toBe("SMTP timeout");
    });
});