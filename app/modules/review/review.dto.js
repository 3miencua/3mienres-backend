const { z, objectId, idParams, paginationQuery } = require("../../core/validation/common");

exports.idParams = idParams;
exports.dishParams = z.object({ dishId: objectId });

exports.createReview = z.object({
  dishId: objectId,
  rating: z.coerce
    .number({ required_error: "Vui lòng chọn số sao đánh giá (từ 1 đến 5 sao)" })
    .int("Số sao đánh giá phải là số nguyên từ 1 đến 5")
    .min(1, "Số sao đánh giá phải là số nguyên từ 1 đến 5")
    .max(5, "Số sao đánh giá phải là số nguyên từ 1 đến 5"),
  comment: z.string().trim().optional(),
});

exports.listQuery = paginationQuery.extend({
  rating: z.coerce.number().int().min(1).max(5).optional(),
  status: z.enum(["VISIBLE", "HIDDEN"]).optional(),
  dishId: objectId.optional(),
});

exports.reply = z.object({
  replyComment: z.string({ required_error: "Nội dung phản hồi không được để trống" }).trim().min(1, "Nội dung phản hồi không được để trống"),
});

exports.setStatus = z.object({ status: z.enum(["VISIBLE", "HIDDEN"]).optional() });
