const TakeawayOrder = require("../models/takeaway-order.model");
const DeliveryZone = require("../models/delivery-zone.model");
const Dish = require("../models/dish.model");
const AppError = require("../errors/app-error");
const { generateUniqueCode } = require("../utils/code-generator");
const { calcTakeawayPricing, canGuestCancel } = require("./takeaway-policy");

exports.create = async (user, input) => {
    // 1. Kiểm tra từng món ăn & tính tạm tính (subtotal)
    const orderItems = [];
    let subtotal = 0;

    for (const item of input.items) {
        const dish = await Dish.findById(item.dish);
        if (!dish) throw AppError.of("DISH_NOT_FOUND", `Không tìm thấy món ID: ${item.dish}`);
        if (dish.status !== "AVAILABLE" && !dish.availability) {
            throw AppError.of("DISH_SOLD_OUT", `Món '${dish.name}' hiện đang hết hàng`);
        }
        // Chặn món chỉ bán tại quán (VD: Lẩu chỉ có channels: ["DINE_IN"])
        if (Array.isArray(dish.channels) && !dish.channels.includes("TAKEAWAY")) {
            throw AppError.of("VALIDATION_ERROR", `Món '${dish.name}' chỉ phục vụ tại quán, không hỗ trợ mang đi`);
        }

        subtotal += dish.price * item.qty;
        orderItems.push({ dish: dish._id, name: dish.name, qty: item.qty, price: dish.price, note: item.note || "" });
    }

    // 2. Lấy phí ship nếu chọn giao tận nơi (DELIVERY)
    let zoneShippingFee = 0;
    let zoneId = null;
    if (input.fulfillment === "DELIVERY") {
        const zone = await DeliveryZone.findOne({ _id: input.zone, isActive: true, deletedAt: null });
        if (!zone) throw AppError.of("VALIDATION_ERROR", "Khu vực giao hàng không hợp lệ hoặc đang tạm ngưng");
        zoneShippingFee = zone.shippingFee;
        zoneId = zone._id;
    }

    // 3. Tính tiền bằng Pure Policy (tự kiểm tra đơn tối thiểu 100k, freeship >= 250k, COD <= 1tr)
    const pricing = calcTakeawayPricing({
        subtotal,
        fulfillment: input.fulfillment,
        zoneShippingFee,
        payMethod: input.payMethod,
    });

    const initialStatus = input.payMethod === "COD" ? "PLACED" : "PENDING_PAYMENT";
    const code = await generateUniqueCode(TakeawayOrder, "DH", "code");

    return TakeawayOrder.create({
        code,
        user: user ? user._id : null,
        customerName: input.customerName,
        phone: input.phone,
        email: input.email || "",
        fulfillment: input.fulfillment,
        address: input.address || {},
        zone: zoneId,
        items: orderItems,
        ...pricing,
        payMethod: input.payMethod,
        status: initialStatus,
        statusHistory: [{ status: initialStatus, note: "Khách tạo đơn mang đi" }],
    });
};

exports.track = async (code, phone) => {
    const order = await TakeawayOrder.findOne({ code: String(code).trim().toUpperCase(), phone: String(phone).trim() })
        .populate("zone", "name district estimatedMinutes")
        .lean();
    if (!order) throw AppError.of("NOT_FOUND", "Không tìm thấy đơn hàng khớp mã và số điện thoại");
    return order;
};

exports.cancelByGuest = async (code, phone, reason = "") => {
    const order = await TakeawayOrder.findOne({ code: String(code).trim().toUpperCase(), phone: String(phone).trim() });
    if (!order) throw AppError.of("NOT_FOUND", "Không tìm thấy đơn hàng");

    if (!canGuestCancel(order.status)) {
        throw AppError.of("CONFLICT", "Đơn đã được bếp chuẩn bị, không thể tự hủy. Vui lòng gọi hotline nhà hàng!");
    }

    order.status = "CANCELLED";
    order.cancelReason = reason;
    order.statusHistory.push({ status: "CANCELLED", note: reason || "Khách hủy đơn" });
    await order.save();
    return order;
};