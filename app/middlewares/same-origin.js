// Chống CSRF cho endpoint dựa vào cookie (refresh/logout): trình duyệt luôn gửi header Origin
// với POST cross-site, nên từ chối khi Origin có mặt mà không nằm trong danh sách cho phép.
const config = require("../config/index");
const AppError = require("../errors/app-error");

module.exports = (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && !config.isAllowedOrigin(origin)) return next(AppError.of("CSRF_ORIGIN_INVALID"));
  next();
};
