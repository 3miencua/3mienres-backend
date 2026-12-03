const { z, requiredString, objectId } = require("./common");

exports.createTakeaway = z.object({
    customerName: requiredString("Tên khách hàng"),
    phone: requiredString("Số điện thoại"),
    email: z.string().trim().email("Email không hợp lệ").optional().or(z.literal("")),
    fulfillment: z.enum(["PICKUP", "DELIVERY"]),
    zone: objectId.optional().nullable(),
    address: z
        .object({
            line: z.string().trim().optional(),
            ward: z.string().trim().optional(),
            district: z.string().trim().optional(),
            note: z.string().trim().optional(),
        })
        .optional(),
    items: z
        .array(
            z.object({
                dish: objectId,
                qty: z.coerce.number().int().min(1),
                note: z.string().trim().optional(),
            }),
        )
        .min(1, "Đơn hàng phải có ít nhất 1 món"),
    payMethod: z.enum(["VIETQR", "VNPAY", "MOMO", "COD"]),
    voucherCode: z.string().trim().optional(),
});