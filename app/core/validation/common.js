// Các schema zod dùng chung cho DTO của các module.
const { z } = require("zod");

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/, "Mã định danh không hợp lệ");

// Chuỗi bắt buộc, tự trim, không được rỗng
const requiredString = (label) =>
  z.string({ required_error: `${label} là bắt buộc`, invalid_type_error: `${label} phải là chuỗi` })
    .trim()
    .min(1, `${label} là bắt buộc và không được để trống`);

// Boolean nhận cả "true"/"false" từ query string
const booleanish = z.union([z.boolean(), z.enum(["true", "false"]).transform((v) => v === "true")]);

// Số nhận cả chuỗi số (form / query string)
const numberish = (label) =>
  z.coerce.number({ invalid_type_error: `${label} phải là số` }).refine((n) => !Number.isNaN(n), `${label} phải là số`);

const idParams = z.object({ id: objectId });

const paginationQuery = z
  .object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    search: z.string().optional(),
  })
  .passthrough();

module.exports = { z, objectId, requiredString, booleanish, numberish, idParams, paginationQuery };
