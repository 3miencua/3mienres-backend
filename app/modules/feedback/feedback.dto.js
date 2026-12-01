const { z, requiredString, idParams, paginationQuery } = require("../../core/validation/common");

const STATUSES = ["PENDING", "REVIEWED", "RESOLVED"];

exports.idParams = idParams;

exports.createFeedback = z.object({
  name: requiredString("Họ tên"),
  phone: requiredString("Số điện thoại"),
  email: z.string().trim().email("Email không hợp lệ").optional().or(z.literal("")),
  category: z.string().trim().optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  subject: z.string().trim().optional(),
  content: requiredString("Nội dung góp ý"),
});

exports.listQuery = paginationQuery.extend({
  status: z.enum(STATUSES).optional(),
  category: z.string().optional(),
});

exports.updateStatus = z.object({
  status: z.enum(STATUSES).optional(),
  adminNote: z.string().trim().optional(),
});
