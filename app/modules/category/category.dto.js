const { z, requiredString, booleanish, idParams } = require("../../core/validation/common");

exports.idParams = idParams;

exports.createCategory = z.object({
  name: requiredString("Tên danh mục"),
  description: z.string().trim().optional(),
  image: z.string().trim().optional(),
});

exports.updateCategory = z.object({
  name: z.string().trim().min(1, "Tên danh mục không được để trống").optional(),
  description: z.string().trim().optional(),
  image: z.string().trim().optional(),
  isActive: booleanish.optional(),
});
