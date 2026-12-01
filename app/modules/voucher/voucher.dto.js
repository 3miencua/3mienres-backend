const { z, requiredString, paginationQuery } = require("../../core/validation/common");

exports.createVoucher = z.object({
  code: requiredString("Mã voucher").transform((s) => s.toUpperCase()),
  title: requiredString("Tiêu đề"),
  type: z.enum(["PERCENT", "FIXED"], { errorMap: () => ({ message: "Loại voucher phải là PERCENT hoặc FIXED" }) }),
  value: z.coerce.number({ required_error: "Giá trị là bắt buộc" }).min(0),
  minOrderValue: z.coerce.number().min(0).optional(),
  maxDiscount: z.coerce.number().min(0).optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date({ required_error: "Ngày hết hạn là bắt buộc" }),
  usageLimit: z.coerce.number().int().min(0).optional(),
});

exports.listQuery = paginationQuery;

exports.validateVoucher = z.object({
  code: requiredString("Mã voucher").transform((s) => s.toUpperCase()),
  orderValue: z.coerce.number().min(0).optional(),
});
