const crypto = require("crypto");

/** Sinh mã OTP 6 chữ số ngẫu nhiên an toàn (CSPRNG). */
const generateOtpCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, "0");

/** Băm OTP bằng SHA-256 kèm pepper (nếu có) trước khi lưu DB. */
const hashOtp = (code, pepper = process.env.OTP_SECRET || "3miencua-otp-secret") =>
    crypto.createHmac("sha256", pepper).update(String(code)).digest("hex");

/** So sánh mã OTP người dùng nhập với hash trong DB theo thời gian cố định (chống Timing Attack). */
const verifyOtpHash = (inputCode, storedHash, pepper) => {
    if (!inputCode || !storedHash) return false;
    const candidateHash = hashOtp(inputCode, pepper);
    const bufA = Buffer.from(candidateHash, "utf8");
    const bufB = Buffer.from(String(storedHash), "utf8");
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
};

/** Chống spam gửi lại OTP: phải chờ đủ cooldownSeconds (mặc định 60s). */
const canResendOtp = (lastSentAt, now = new Date(), cooldownSeconds = 60) => {
    if (!lastSentAt) return true;
    const elapsedMs = new Date(now).getTime() - new Date(lastSentAt).getTime();
    return elapsedMs >= cooldownSeconds * 1000;
};

/**
 * Chính sách khóa tài khoản leo thang khi nhập sai mật khẩu:
 * - < 5 lần: không khóa
 * - 5..9 lần: khóa 15 phút
 * - 10..14 lần: khóa 60 phút
 * - >= 15 lần: khóa cứng, bắt buộc mở khóa qua email
 */
const computeLockoutPolicy = (failedAttempts, now = new Date()) => {
    if (failedAttempts < 5) {
        return { locked: false, lockedUntil: null, requiresEmailUnlock: false };
    }
    if (failedAttempts >= 15) {
        return { locked: true, lockedUntil: null, requiresEmailUnlock: true };
    }
    const minutes = failedAttempts >= 10 ? 60 : 15;
    return {
        locked: true,
        lockedUntil: new Date(new Date(now).getTime() + minutes * 60 * 1000),
        requiresEmailUnlock: false,
    };
};

module.exports = {
    generateOtpCode,
    hashOtp,
    verifyOtpHash,
    canResendOtp,
    computeLockoutPolicy,
};