const { z, objectId, requiredString, idParams } = require("../../core/validation/common");

const items = z
  .array(
    z.object({
      dish: objectId,
      quantity: z.coerce.number().int().min(1, "Số lượng món gọi tối thiểu là 1"),
      notes: z.string().trim().optional(),
    }),
    { required_error: "Vui lòng cung cấp danh sách món gọi (items)" },
  )
  .min(1, "Vui lòng chọn ít nhất 1 món");
const notes = z.string().trim().optional();

exports.idParams = idParams;
exports.sessionParams = z.object({ sessionId: objectId });

exports.createOrder = z.object({ diningSessionId: objectId, items, notes });
exports.createGuestOrder = z.object({ sessionCode: requiredString("Mã bàn"), items, notes });
exports.updateStatus = z.object({ status: z.enum(["PENDING", "PREPARING", "SERVED", "CANCELLED"]) });
