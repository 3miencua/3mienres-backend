const { z, requiredString, booleanish, objectId, idParams, paginationQuery } = require("../../core/validation/common");

const STATUSES = ["AVAILABLE", "OCCUPIED", "RESERVED", "MAINTENANCE"];
const capacity = z.coerce
  .number({ invalid_type_error: "Sức chứa phải là số" })
  .int()
  .min(1, "Sức chứa của bàn đơn phải từ 1 đến 20 người theo quy định")
  .max(20, "Sức chứa của bàn đơn phải từ 1 đến 20 người theo quy định");
const tableNumber = (label) => requiredString(label).transform((v) => v.toUpperCase());
const date = (label) => z.coerce.date({ invalid_type_error: `${label} không hợp lệ` });

exports.idParams = idParams;

exports.listQuery = paginationQuery.extend({
  area: objectId.optional(),
  status: z.enum(STATUSES).optional(),
});

exports.availabilityQuery = z
  .object({
    startAt: date("startAt"),
    endAt: date("endAt"),
    guestsCount: z.coerce.number().int().min(1, "Số lượng khách phải là số dương hợp lệ"),
  })
  .refine((q) => q.startAt < q.endAt, { message: "Thời gian bắt đầu phải nhỏ hơn thời gian kết thúc", path: ["endAt"] });

exports.createTable = z.object({
  tableNumber: tableNumber("Số bàn"),
  capacity,
  area: objectId,
});

exports.updateTable = z.object({
  tableNumber: tableNumber("Số bàn").optional(),
  capacity: capacity.optional(),
  area: objectId.optional(),
  status: z.enum(STATUSES).optional(),
  isActive: booleanish.optional(),
});

// Bàn có thể gửi bằng _id hoặc số bàn (B01)
exports.createConnection = z.object({
  tableA: requiredString("Bàn A"),
  tableB: requiredString("Bàn B"),
  note: z.string().trim().optional(),
});

exports.updateConnection = z.object({
  note: z.string().trim().optional(),
});
