const { z, objectId, idParams, paginationQuery } = require("../../core/validation/common");

const METHODS = ["CASH", "CARD", "BANK_TRANSFER", "MOMO", "VNPAY"];

exports.idParams = idParams;
exports.sessionParams = z.object({ sessionId: objectId });

exports.createInvoice = z.object({
  diningSessionId: objectId,
  paymentMethod: z.enum(METHODS, { errorMap: () => ({ message: "Phương thức thanh toán không hợp lệ" }) }),
  discountAmount: z.coerce.number().min(0).optional(),
  taxPercent: z.coerce.number().min(0).max(100).optional(),
  voucherCode: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

exports.listQuery = paginationQuery.extend({
  paymentMethod: z.enum(METHODS).optional(),
  date: z.string().optional(),
});
