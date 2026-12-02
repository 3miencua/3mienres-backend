const { z, requiredString, booleanish, objectId, idParams } = require("./common");

const REGIONS = ["Bắc", "Trung", "Nam", "3 Miền"];

const setMenuItem = z.object({
    dish: objectId,
    quantity: z.coerce.number().int().min(1, "Số lượng mỗi món phải >= 1").default(1),
});

exports.idParams = idParams;

exports.createSetMenu = z.object({
    name: requiredString("Tên mâm cơm"),
    description: z.string().trim().optional(),
    region: z.enum(REGIONS).default("3 Miền"),
    serves: z.coerce.number().int().min(1, "Số người ăn tối thiểu là 1").default(4),
    items: z.array(setMenuItem).min(2, "Mâm cơm phải có ít nhất 2 món ăn"),
    price: z.coerce.number().min(0, "Giá mâm cơm không được âm"),
    image: z.string().trim().optional(),
    isActive: booleanish.optional(),
});

// Mẹo Zod cực xịn: .partial() biến TẤT CẢ các trường của createSetMenu thành .optional() cho API update!
exports.updateSetMenu = exports.createSetMenu.partial().extend({
    version: z.coerce.number().int().min(0).optional(),
});