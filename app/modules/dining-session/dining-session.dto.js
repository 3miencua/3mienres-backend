const { z, objectId, requiredString, booleanish, idParams } = require("../../core/validation/common");

const optionalText = z.string().trim().optional();
const guests = z.coerce
  .number({ invalid_type_error: "Số lượng khách phải là số" })
  .int()
  .min(1, "Số lượng khách phải là số dương hợp lệ");
const tableList = (msg) => z.array(objectId, { required_error: msg }).min(1, msg);

exports.idParams = idParams;

exports.checkIn = z.object({
  reservationId: objectId,
  actualGuestsCount: guests.optional(),
  tableIds: z.array(objectId).optional(),
});

exports.checkInMerge = z.object({
  reservationId: objectId,
  targetSessionId: objectId,
  actualGuestsCount: guests.optional(),
  keepReservationTables: booleanish.optional().default(false),
});

exports.walkIn = z.object({
  customerName: requiredString("Tên khách"),
  customerPhone: optionalText,
  guestsCount: guests,
  tableIds: tableList("Vui lòng chọn ít nhất 1 bàn ăn"),
  notes: optionalText,
  customerId: objectId.optional().or(z.literal("")).transform((v) => v || undefined),
});

exports.changeTables = z.object({
  newTableIds: tableList("Vui lòng cung cấp danh sách bàn mới (newTableIds)"),
  reason: optionalText,
});

exports.merge = z.object({
  sourceSessionId: objectId,
  keepSourceTable: booleanish.optional().default(true),
});

// Giới hạn số phút do cấu hình chính sách quyết định, service kiểm tra tiếp
exports.extend = z.object({ minutes: z.coerce.number().optional() });
