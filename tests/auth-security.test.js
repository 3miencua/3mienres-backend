const {
    generateOtpCode,
    hashOtp,
    verifyOtpHash,
    canResendOtp,
    computeLockoutPolicy,
} = require("../app/services/auth-security.service");

describe("Module 12A - OTP Security & Escalating Account Lockout", () => {
    test("generateOtpCode luôn sinh chuỗi đúng 6 chữ số", () => {
        for (let i = 0; i < 20; i += 1) {
            const otp = generateOtpCode();
            expect(otp).toMatch(/^\d{6}$/);
        }
    });

    test("hashOtp và verifyOtpHash khớp đúng mã và từ chối mã sai", () => {
        const hash = hashOtp("042819", "test-pepper");

        expect(hash).not.toBe("042819");
        expect(verifyOtpHash("042819", hash, "test-pepper")).toBe(true);
        expect(verifyOtpHash("042818", hash, "test-pepper")).toBe(false);
        expect(verifyOtpHash("123", hash, "test-pepper")).toBe(false);
    });

    test("canResendOtp chặn spam trước 60s và cho phép sau 60s", () => {
        const sentAt = new Date("2026-01-01T10:00:00.000Z");

        expect(canResendOtp(sentAt, new Date("2026-01-01T10:00:30.000Z"))).toBe(false);
        expect(canResendOtp(sentAt, new Date("2026-01-01T10:01:00.000Z"))).toBe(true);
    });

    test("computeLockoutPolicy áp dụng khóa leo thang 15p -> 60p -> khóa cứng bằng email", () => {
        const now = new Date("2026-01-01T10:00:00.000Z");

        expect(computeLockoutPolicy(4, now)).toEqual({
            locked: false,
            lockedUntil: null,
            requiresEmailUnlock: false,
        });

        expect(computeLockoutPolicy(5, now)).toEqual({
            locked: true,
            lockedUntil: new Date("2026-01-01T10:15:00.000Z"),
            requiresEmailUnlock: false,
        });

        expect(computeLockoutPolicy(10, now)).toEqual({
            locked: true,
            lockedUntil: new Date("2026-01-01T11:00:00.000Z"),
            requiresEmailUnlock: false,
        });

        expect(computeLockoutPolicy(15, now)).toEqual({
            locked: true,
            lockedUntil: null,
            requiresEmailUnlock: true,
        });
    });
});