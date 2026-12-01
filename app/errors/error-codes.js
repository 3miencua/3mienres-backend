// Danh mục mã lỗi dùng chung cho toàn bộ API.
// FE xử lý theo `error.code`, hiển thị `error.message`.
// Quy ước tên: DOMAIN_REASON. Mỗi mã có HTTP status và thông báo mặc định.

const ERROR_CODES = {
  // Chung
  BAD_REQUEST: { status: 400, message: "Yêu cầu không hợp lệ" },
  VALIDATION_ERROR: { status: 400, message: "Dữ liệu gửi lên không hợp lệ" },
  INVALID_ID: { status: 400, message: "Mã định danh không hợp lệ" },
  NOT_FOUND: { status: 404, message: "Không tìm thấy dữ liệu" },
  ROUTE_NOT_FOUND: { status: 404, message: "Không tìm thấy tài nguyên API này trên hệ thống" },
  CONFLICT: { status: 409, message: "Dữ liệu bị xung đột, vui lòng tải lại và thử lại" },
  DUPLICATE_VALUE: { status: 409, message: "Giá trị này đã tồn tại" },
  PAYLOAD_TOO_LARGE: { status: 413, message: "Dữ liệu gửi lên quá lớn" },
  RATE_LIMITED: { status: 429, message: "Quá nhiều yêu cầu, vui lòng thử lại sau 15 phút" },
  INTERNAL_ERROR: { status: 500, message: "Lỗi máy chủ nội bộ" },
  SERVICE_UNAVAILABLE: { status: 503, message: "Dịch vụ tạm thời không khả dụng" },

  // Xác thực & phân quyền
  AUTH_REQUIRED: { status: 401, message: "Bạn chưa đăng nhập! Vui lòng đăng nhập để tiếp tục." },
  AUTH_TOKEN_INVALID: { status: 401, message: "Token không hợp lệ. Vui lòng đăng nhập lại." },
  AUTH_TOKEN_EXPIRED: { status: 401, message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." },
  AUTH_INVALID_CREDENTIALS: { status: 401, message: "Email hoặc mật khẩu không chính xác" },
  AUTH_REFRESH_INVALID: { status: 401, message: "Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại." },
  AUTH_ACCOUNT_LOCKED: { status: 403, message: "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên." },
  AUTH_RATE_LIMITED: { status: 429, message: "Quá nhiều lần đăng nhập, vui lòng thử lại sau 15 phút" },
  FORBIDDEN: { status: 403, message: "Bạn không có quyền thực hiện hành động này." },
  CSRF_ORIGIN_INVALID: { status: 403, message: "Nguồn yêu cầu không hợp lệ" },

  // Đặt bàn
  RESERVATION_NOT_FOUND: { status: 404, message: "Không tìm thấy đơn đặt bàn" },
  RESERVATION_NO_TABLE_AVAILABLE: { status: 409, message: "Nhà hàng đã hết bàn đủ chỗ trong khung giờ bạn chọn" },
  RESERVATION_TABLE_UNAVAILABLE: { status: 409, message: "Một số bàn đã chọn không khả dụng trong khung giờ này" },
  RESERVATION_TABLE_HELD: { status: 409, message: "Bàn này được giữ dự phòng giờ cao điểm" },
  RESERVATION_TABLES_NOT_ADJACENT: { status: 400, message: "Các bàn đã chọn không nằm cạnh nhau nên không thể ghép" },
  RESERVATION_INSUFFICIENT_CAPACITY: { status: 400, message: "Sức chứa các bàn đã chọn không đủ cho số khách" },
  RESERVATION_INVALID_TIME: { status: 400, message: "Thời gian đặt bàn không hợp lệ" },
  RESERVATION_INVALID_STATUS: { status: 409, message: "Trạng thái hiện tại của đơn không cho phép thao tác này" },

  // Phiên ăn & bàn
  TABLE_NOT_FOUND: { status: 404, message: "Không tìm thấy bàn" },
  TABLE_OCCUPIED: { status: 409, message: "Bàn đang có khách" },
  SESSION_NOT_FOUND: { status: 404, message: "Không tìm thấy phiên dùng bữa" },
  SESSION_CONFLICT: { status: 409, message: "Thao tác xung đột với lịch đặt bàn kế tiếp" },
  SESSION_CLOSED: { status: 409, message: "Lượt dùng bữa này đã kết thúc" },

  // Gọi món
  ORDER_NOT_FOUND: { status: 404, message: "Không tìm thấy đợt gọi món" },

  // Món ăn
  DISH_NOT_FOUND: { status: 404, message: "Không tìm thấy món ăn" },
  DISH_SOLD_OUT: { status: 400, message: "Món này hiện đã hết" },

  // Voucher
  VOUCHER_INVALID: { status: 400, message: "Mã giảm giá không hợp lệ hoặc đã hết hạn" },

  // Thanh toán
  PAYMENT_NOT_FOUND: { status: 404, message: "Không tìm thấy giao dịch" },
  PAYMENT_INVALID_SIGNATURE: { status: 400, message: "Chữ ký không hợp lệ" },
  PAYMENT_AMOUNT_MISMATCH: { status: 400, message: "Số tiền không khớp" },
  PAYMENT_ALREADY_PROCESSED: { status: 409, message: "Giao dịch đã được xử lý" },
  PAYMENT_IDEMPOTENCY_KEY_REQUIRED: { status: 400, message: "Thiếu header Idempotency-Key" },
  PAYMENT_IDEMPOTENCY_KEY_REUSED: { status: 422, message: "Idempotency-Key này đã dùng cho một yêu cầu khác" },
  PAYMENT_CARD_LIMIT: { status: 409, message: "Đã đạt số thẻ lưu tối đa" },
  PAYMENT_GATEWAY_ERROR: { status: 502, message: "Cổng thanh toán đang gặp sự cố, vui lòng thử lại" },

  // Upload
  UPLOAD_INVALID_FILE: { status: 400, message: "File tải lên không hợp lệ" },
  UPLOAD_FILE_TOO_LARGE: { status: 413, message: "File tải lên quá lớn" },
};

// Mã mặc định khi chỉ biết HTTP status (dùng cho `new AppError(message, status)` chưa gắn mã riêng)
const DEFAULT_CODE_BY_STATUS = {
  400: "BAD_REQUEST",
  401: "AUTH_REQUIRED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  413: "PAYLOAD_TOO_LARGE",
  429: "RATE_LIMITED",
  500: "INTERNAL_ERROR",
  502: "PAYMENT_GATEWAY_ERROR",
  503: "SERVICE_UNAVAILABLE",
};

module.exports = { ERROR_CODES, DEFAULT_CODE_BY_STATUS };
