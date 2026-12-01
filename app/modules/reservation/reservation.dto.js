const { z, requiredString, objectId, idParams, paginationQuery } = require("../../core/validation/common");

const STATUSES = ["PENDING", "CONFIRMED", "ARRIVED", "CANCELLED", "NO_SHOW", "COMPLETED"];
const DEPOSIT_METHODS = ["CASH", "TRANSFER", "BANK_TRANSFER", "VNPAY", "MOMO"];

const dateTime = (label) =>
  z.coerce.date({ required_error: `Vui lòng chọn ${label}`, invalid_type_error: `${label} không hợp lệ` });
const guestsCount = z.coerce
  .number({ required_error: "Vui lòng nhập số khách", invalid_type_error: "Số lượng khách phải là số" })
  .int()
  .min(1, "Số lượng khách phải là số dương hợp lệ");
const optionalText = z.string().trim().optional();
const tableIds = z.array(objectId).optional();

exports.idParams = idParams;
exports.codeParams = z.object({ code: requiredString("Mã đặt bàn") });
exports.trackQuery = z.object({ phone: requiredString("Số điện thoại đã dùng khi đặt bàn") });

// Khách đặt online: tên/SĐT lấy từ tài khoản nếu đã đăng nhập, nên ở đây là optional
exports.createReservation = z.object({
  customerName: optionalText,
  customerPhone: optionalText,
  customerEmail: z.string().trim().email("Email không hợp lệ").optional().or(z.literal("")),
  guestsCount,
  startAt: dateTime("thời gian bắt đầu"),
  type: z.enum(["NORMAL", "EVENT"]).optional(),
  durationMinutes: z.coerce.number().int().positive().optional(),
  tableIds,
  preOrderDishes: z
    .array(z.object({ dish: objectId, quantity: z.coerce.number().int().min(1).default(1) }))
    .optional(),
  voucherCode: optionalText,
  notes: optionalText,
});

exports.reason = z.object({ reason: optionalText });

exports.reschedule = z.object({ startAt: dateTime("thời gian dời lịch"), reason: optionalText });

exports.listQuery = paginationQuery.extend({
  status: z.enum(STATUSES).optional(),
  date: z.string().optional(),
});

exports.availabilityQuery = z.object({
  startAt: dateTime("thời gian cần kiểm tra"),
  guestsCount: guestsCount.default(2),
  excludeReservationId: objectId.optional(),
});

exports.assignTables = z.object({ tableIds: z.array(objectId).min(1, "Vui lòng cung cấp danh sách bàn hợp lệ") });

exports.confirmDeposit = z.object({ paymentMethod: z.enum(DEPOSIT_METHODS).default("CASH") });

exports.adminReschedule = z.object({ startAt: dateTime("thời gian dùng bữa mới"), tableIds, reason: optionalText });

exports.adminCreate = z.object({
  customerName: requiredString("Tên khách"),
  customerPhone: requiredString("Số điện thoại"),
  customerEmail: optionalText,
  guestsCount,
  startAt: dateTime("thời gian dùng bữa"),
  type: z.enum(["NORMAL", "EVENT"]).optional(),
  tableIds,
  depositAmount: z.coerce.number().min(0).default(0),
  depositStatus: z.enum(["UNPAID", "PAID", "NONE"]).optional(),
  depositMethod: z.enum(DEPOSIT_METHODS).default("CASH"),
  notes: optionalText,
});
