const User = require("../app/models/user.model");
const OtpCode = require("../app/models/otp-code.model");
const emailOutboxService = require("../app/services/email-outbox.service");
const refreshTokenService = require("../app/services/refresh-token.service");
const { hashOtp } = require("../app/services/auth-security.service");
const { requestPasswordResetOtp, verifyAndResetPassword } = require("../app/services/password-recovery.service");

describe("Module 12B - Password Recovery OTP & Session Revocation", () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    test("chống User Enumeration: email không tồn tại vẫn trả accepted=true và không gửi mail", async () => {
        jest.spyOn(User, "findOne").mockResolvedValue(null);
        const enqueueSpy = jest.spyOn(emailOutboxService, "enqueueEmail").mockResolvedValue({});

        const res = await requestPasswordResetOtp("ghost@example.com");

        expect(res.accepted).toBe(true);
        expect(enqueueSpy).not.toHaveBeenCalled();
    });

    test("từ chối OTP đã quá hạn expiresAt ngay lập tức", async () => {
        const now = new Date("2026-01-01T10:10:00.000Z");
        jest.spyOn(OtpCode, "findOne").mockResolvedValue({
            _id: "otp1",
            codeHash: hashOtp("123456"),
            attempts: 0,
            maxAttempts: 5,
            expiresAt: new Date("2026-01-01T10:05:00.000Z"), // đã hết hạn 5 phút trước
        });

        await expect(
            verifyAndResetPassword({ email: "a@test.com", code: "123456", newPassword: "NewPass123", now }),
        ).rejects.toThrow("hết hạn");
    });

    test("nhập sai OTP sẽ tăng attempts và lưu lại vào DB", async () => {
        const now = new Date("2026-01-01T10:00:00.000Z");
        const fakeOtp = {
            _id: "otp1",
            codeHash: hashOtp("123456"),
            attempts: 0,
            maxAttempts: 5,
            expiresAt: new Date("2026-01-01T10:05:00.000Z"),
            save: jest.fn().mockResolvedValue(true),
        };
        jest.spyOn(OtpCode, "findOne").mockResolvedValue(fakeOtp);

        await expect(
            verifyAndResetPassword({ email: "a@test.com", code: "999999", newPassword: "NewPass123", now }),
        ).rejects.toThrow("không chính xác");

        expect(fakeOtp.attempts).toBe(1);
        expect(fakeOtp.save).toHaveBeenCalledTimes(1);
    });

    test("nhập đúng OTP sẽ đổi mật khẩu, xóa OTP và thu hồi toàn bộ Refresh Token", async () => {
        const now = new Date("2026-01-01T10:00:00.000Z");
        const fakeOtp = {
            _id: "otp1",
            codeHash: hashOtp("654321"),
            attempts: 0,
            maxAttempts: 5,
            expiresAt: new Date("2026-01-01T10:05:00.000Z"),
        };
        const fakeUser = { _id: "user1", email: "a@test.com", password: "old", save: jest.fn().mockResolvedValue(true) };

        jest.spyOn(OtpCode, "findOne").mockResolvedValue(fakeOtp);
        jest.spyOn(OtpCode, "deleteOne").mockResolvedValue({ deletedCount: 1 });
        jest.spyOn(User, "findOne").mockResolvedValue(fakeUser);
        const revokeSpy = jest.spyOn(refreshTokenService, "revokeAllForUser").mockResolvedValue();

        const res = await verifyAndResetPassword({
            email: "a@test.com",
            code: "654321",
            newPassword: "NewStrongPassword!",
            now,
        });

        expect(res).toEqual({ reset: true });
        expect(fakeUser.password).toBe("NewStrongPassword!");
        expect(fakeUser.save).toHaveBeenCalledTimes(1);
        expect(OtpCode.deleteOne).toHaveBeenCalledWith({ _id: "otp1" });
        expect(revokeSpy).toHaveBeenCalledWith("user1");
    });
});