const { z, requiredString, booleanish, idParams } = require("../../core/validation/common");

exports.idParams = idParams;

exports.createRank = z.object({
  name: requiredString("Tên hạng"),
  minSpent: z.coerce.number({ required_error: "Mức chi tiêu tối thiểu là bắt buộc" }).min(0),
  discountPercent: z.coerce.number({ required_error: "Phần trăm giảm giá là bắt buộc" }).min(0).max(100),
  icon: z.string().trim().optional(),
  description: z.string().trim().optional(),
});

exports.updateRank = exports.createRank.partial().extend({ isActive: booleanish.optional() });
