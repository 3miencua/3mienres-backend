// Đợt gọi món tại bàn: nhân viên ghi món (POS), khách tự gọi qua QR, màn hình bếp.
const Order = require("./order.model");
const DiningSession = require("../dining-session/dining-session.model");
const Reservation = require("../reservation/reservation.model");
const Dish = require("../dish/dish.model");
const AppError = require("../../core/errors/app-error");
const { emitEvent } = require("../../core/realtime/socket");
const { generateUniqueCode } = require("../../utils/code-generator");

const DISH_FIELDS = "name image price";

// Kiểm tra món còn bán và chốt giá tại thời điểm gọi
async function buildItems(items) {
  const dishes = await Dish.find({ _id: { $in: items.map((i) => i.dish) } });
  const byId = new Map(dishes.map((d) => [d._id.toString(), d]));

  let subtotal = 0;
  const formatted = items.map((item) => {
    const dish = byId.get(String(item.dish));
    if (!dish) throw AppError.of("DISH_NOT_FOUND", `Món ăn với ID '${item.dish}' không tồn tại`);
    if (!dish.availability) throw AppError.of("DISH_SOLD_OUT", `Món '${dish.name}' hiện tại đã hết hàng!`);
    subtotal += dish.price * item.quantity;
    return { dish: dish._id, quantity: item.quantity, price: dish.price, notes: item.notes || "" };
  });
  return { subtotal, items: formatted };
}

async function place(session, { items, notes, orderedBy }) {
  if (session.status !== "ACTIVE") {
    throw AppError.of("SESSION_CLOSED", "Lượt dùng bữa này đã kết thúc, không thể gọi thêm món!");
  }
  const built = await buildItems(items);
  const order = await Order.create({
    orderCode: await generateUniqueCode(Order, "ORD", "orderCode"),
    diningSession: session._id,
    items: built.items,
    subtotal: built.subtotal,
    status: "PENDING",
    orderedBy,
    notes,
  });
  emitEvent("orders:changed");
  return Order.findById(order._id).populate("items.dish", DISH_FIELDS);
}

/** Nhân viên ghi món cho một phiên. */
exports.create = async (actor, { diningSessionId, items, notes }) => {
  const session = await DiningSession.findById(diningSessionId);
  if (!session) throw AppError.of("SESSION_NOT_FOUND");
  return place(session, { items, notes: notes || "", orderedBy: actor ? actor._id : null });
};

/** Khách tự gọi qua QR bàn: nhận mã phiên (SES-…) hoặc mã đặt bàn (RES-…). */
exports.createAsGuest = async ({ sessionCode, items, notes }) => {
  const code = sessionCode.trim().toUpperCase();
  let session = await DiningSession.findOne({ sessionCode: code });
  if (!session) {
    const reservation = await Reservation.findOne({ reservationCode: code });
    if (reservation) session = await DiningSession.findOne({ reservation: reservation._id, status: "ACTIVE" });
  }
  if (!session) throw AppError.of("SESSION_NOT_FOUND", "Không tìm thấy lượt dùng bữa với mã này hoặc bàn đã đóng");
  return place(session, { items, notes: notes || "Khách tự gọi qua QR bàn", orderedBy: null });
};

exports.listBySession = (sessionId) =>
  Order.find({ diningSession: sessionId }).populate("items.dish", DISH_FIELDS).sort({ createdAt: 1 });

/** Màn hình bếp: món chưa hủy của các bàn đang ăn. */
exports.listForKitchen = async () => {
  const sessionIds = await DiningSession.find({ status: "ACTIVE" }).distinct("_id");
  return Order.find({ diningSession: { $in: sessionIds }, status: { $ne: "CANCELLED" } })
    .populate("items.dish", DISH_FIELDS)
    .populate({ path: "diningSession", select: "sessionCode customerName", populate: { path: "tables", select: "tableNumber" } })
    .sort({ createdAt: 1 });
};

exports.updateStatus = async (id, status) => {
  const order = await Order.findByIdAndUpdate(id, { status }, { new: true, runValidators: true });
  if (!order) throw AppError.of("ORDER_NOT_FOUND");
  emitEvent("orders:changed");
  return order;
};
