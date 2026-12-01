// Bảo vệ endpoint nội bộ (POST /internal/tick) gọi từ cron ngoài (cron-job.org / GitHub Actions).
// Gửi header: Authorization: Bearer <CRON_SECRET>
const crypto = require("crypto");
const AppError = require("../errors/app-error");

module.exports = (req, res, next) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) return next(AppError.of("SERVICE_UNAVAILABLE", "CRON_SECRET chưa được cấu hình"));
  const given = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return next(AppError.of("FORBIDDEN"));
  return next();
};
