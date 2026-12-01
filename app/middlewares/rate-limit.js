// Giới hạn tốc độ. Trả lỗi theo khuôn JSON chung thay vì chuỗi text.
const rateLimit = require("express-rate-limit");
const AppError = require("../errors/app-error");

const limiter = (max, code) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res, next) => next(AppError.of(code)),
  });

exports.generalLimiter = limiter(500, "RATE_LIMITED"); // chống spam chung
exports.authLimiter = limiter(20, "AUTH_RATE_LIMITED"); // chống brute-force đăng nhập
