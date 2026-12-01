const { ERROR_CODES, DEFAULT_CODE_BY_STATUS } = require("./error-codes");

/**
 * Lỗi nghiệp vụ có kiểm soát. Hai cách dùng:
 *
 *   throw AppError.of("RESERVATION_TABLE_HELD")                       // thông báo mặc định
 *   throw AppError.of("RESERVATION_TABLE_HELD", "Bàn T05 đang giữ…")  // thông báo riêng
 *   throw new AppError("Thông báo", 400)                              // mã suy ra từ status: BAD_REQUEST
 *   throw new AppError("Thông báo", 409, "SESSION_CONFLICT")
 *
 * `details` (tùy chọn): mảng { field, message } để FE tô đỏ ô nhập, hoặc object dữ liệu bổ sung.
 */
class AppError extends Error {
  constructor(message, statusCode = 500, code = null, details = undefined) {
    const resolvedCode = code || DEFAULT_CODE_BY_STATUS[statusCode] || "INTERNAL_ERROR";
    super(message || ERROR_CODES[resolvedCode]?.message || "Lỗi máy chủ nội bộ");
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = resolvedCode;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }

  static of(code, message, details) {
    const def = ERROR_CODES[code];
    if (!def) throw new Error(`Mã lỗi chưa khai báo trong error-codes.js: ${code}`);
    return new AppError(message || def.message, def.status, code, details);
  }
}

module.exports = AppError;
