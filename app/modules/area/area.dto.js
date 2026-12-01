const { z, requiredString, booleanish, idParams } = require("../../core/validation/common");

exports.idParams = idParams;

exports.createArea = z.object({
  name: requiredString("Tên khu vực"),
  description: z.string().trim().optional(),
});

exports.updateArea = z.object({
  name: z.string().trim().min(1, "Tên khu vực không được để trống").optional(),
  description: z.string().trim().optional(),
  isActive: booleanish.optional(),
});
