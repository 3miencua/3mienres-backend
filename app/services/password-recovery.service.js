const User = require("../models/user.model");
const OtpCode = require("../models/otp-code.model");
const AppError = require("../errors/app-error");
const { generateOtpCode, hashOtp, verifyOtpHash, canResendOtp } = require("./auth-security.service");
const emailOutboxService = require("./email-outbox.service");
const refreshTokenService = require("./refresh-token.service");

const OTP_TTL_MS = 5 * 60 * 1000; // 5 phút
const GENERIC_ACCEPT = { accepted: true, message: "Nếu email hợp lệ, mã OTP đã được gửi." };

/** Bước 1: Yêu cầu gửi OTP quên mật khẩu (chống User Enumeration + Cooldown 60s). */
const requestPasswordResetOtp = async (rawEmail, { now = new Date() } = {}) => {
    const email = String(rawEmail || "").trim().toLowerCase();
    const user = await User.findOne({ email });

    // Chống User Enumeration: không tiết lộ email có tồn tại trong hệ thống hay không
    if (!user) return GENERIC_ACCEPT;

    const existingOtp = await OtpCode.findOne({ email, purpose: "RESET_PASSWORD" });
    if (existingOtp && !canResendOtp(existingOtp.lastSentAt, now, 60)) {
        throw AppError.of("VALIDATION_ERROR", "Vui lòng đợi 60 giây trước khi yêu cầu mã OTP mới");
    }

    const code = generateOtpCode();
    const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

    await OtpCode.findOneAndUpdate(
        { email, purpose: "RESET_PASSWORD" },
        {
            $set: {
                codeHash: hashOtp(code),
                attempts: 0,
                maxAttempts: 5,
                lastSentAt: now,
                expiresAt,
            },
        },
        { upsert: true, new: true },
    );

    // Đẩy vào EmailOutbox (priority: 1 - cao nhất) thay vì gửi trực tiếp
    await emailOutboxService.enqueueEmail({
        to: email,
        subject: "Mã OTP đặt lại mật khẩu - 3 Miền Cua",
        html: `<p>Mã OTP của bạn là <strong>${code}</strong>. Mã có hiệu lực trong 5 phút.</p>`,
        template: "RESET_OTP",
        priority: 1,
        idempotencyKey: `reset-otp:${email}:${now.getTime()}`,
    });

    return GENERIC_ACCEPT;
};

/** Bước 2: Xác thực OTP -> đổi mật khẩu -> thu hồi toàn bộ phiên đăng nhập cũ. */
const verifyAndResetPassword = async ({ email: rawEmail, code, newPassword, now = new Date() }) => {
    const email = String(rawEmail || "").trim().toLowerCase();
    const otp = await OtpCode.findOne({ email, purpose: "RESET_PASSWORD" });

    // Chặn ngay lập tức nếu quá hạn (không chờ tiến trình TTL 60s của MongoDB)
    if (!otp || otp.expiresAt < now) {
        throw AppError.of("VALIDATION_ERROR", "Mã OTP không tồn tại hoặc đã hết hạn");
    }

    if (otp.attempts >= otp.maxAttempts) {
        await OtpCode.deleteOne({ _id: otp._id });
        throw AppError.of("VALIDATION_ERROR", "Bạn đã nhập sai OTP quá số lần cho phép, vui lòng lấy mã mới");
    }

    if (!verifyOtpHash(code, otp.codeHash)) {
        otp.attempts += 1;
        await otp.save();
        throw AppError.of("VALIDATION_ERROR", "Mã OTP không chính xác");
    }

    const user = await User.findOne({ email });
    if (!user) {
        throw AppError.of("NOT_FOUND", "Không tìm thấy tài khoản");
    }

    user.password = newPassword;
    await user.save();
    await OtpCode.deleteOne({ _id: otp._id });
    await refreshTokenService.revokeAllForUser(user._id);

    return { reset: true };
};

module.exports = { requestPasswordResetOtp, verifyAndResetPassword };