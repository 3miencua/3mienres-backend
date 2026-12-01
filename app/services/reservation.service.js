// Nghiệp vụ đặt bàn phía khách: đặt online, tra cứu, hủy, dời lịch, lịch sử.
const Reservation = require("../models/reservation.model");
const Dish = require("../models/dish.model");
const DiningSession = require("../models/dining-session.model");
const Order = require("../models/order.model");
const Invoice = require("../models/invoice.model");
const RestaurantSetting = require("../models/setting.model");
const voucherService = require("./voucher.service");
const auditService = require("./audit.service");
const assignment = require("./table-assignment");
const seatingPolicy = require("./seating-policy");
const { generateVietQRUrl, generateCheckInQRUrl } = require("../integrations/vietqr/vietqr");
const notifier = require("../integrations/email/notifier");
const AppError = require("../errors/app-error");
const { emitEvent } = require("../realtime/socket");
const { generateUniqueCode } = require("../utils/code-generator");
const { roundMoney } = require("../utils/money");
const { getRestaurantPaymentSettings, calculateRefundAmount, calcDeposit} = require("./reservation-policy");
const STAFF_ROLES = ["staff", "manager", "admin"];
const MIN = 60000;

const isStaff = (user) => Boolean(user && STAFF_ROLES.includes(user.role));
const isOwner = (reservation, user) => Boolean(user && reservation.user && reservation.user.toString() === user._id.toString());

exports.findOrFail = async (id) => {
  const reservation = await Reservation.findById(id);
  if (!reservation) throw AppError.of("RESERVATION_NOT_FOUND");
  return reservation;
};

exports.populated = (id, dishFields = "name price") =>
  Reservation.findById(id).populate("tables", "tableNumber capacity area").populate("preOrderDishes.dish", dishFields);

const depositInfo = (settings, reservation) => ({
  amount: reservation.depositAmount,
  status: reservation.depositStatus,
  bankInfo: settings.bankInfo,
  qrCodeUrl: generateVietQRUrl(
    settings.bankInfo.bankId,
    settings.bankInfo.accountNo,
    settings.bankInfo.accountName,
    reservation.depositAmount,
    `COC ${reservation.reservationCode}`,
  ),
});

async function pricePreOrder(preOrderDishes = []) {
  const items = [];
  let total = 0;
  for (const item of preOrderDishes) {
    const dish = await Dish.findById(item.dish);
    if (!dish) throw AppError.of("DISH_NOT_FOUND", `Không tìm thấy món ăn với ID: ${item.dish}`);
    if (!dish.availability) throw AppError.of("DISH_SOLD_OUT", `Món '${dish.name}' hiện tại đã hết hàng`);
    total += dish.price * item.quantity;
    items.push({ dish: dish._id, quantity: item.quantity, priceAtBooking: dish.price });
  }
  return { items, total };
}

// Đơn đã có hóa đơn / phiên đã đóng nhưng đơn còn ARRIVED thì chốt COMPLETED
async function syncCompleted(reservation, session, invoice) {
  if (session && (session.status === "COMPLETED" || invoice) && reservation.status === "ARRIVED") {
    reservation.status = "COMPLETED";
    await Reservation.updateOne({ _id: reservation._id }, { status: "COMPLETED" });
  }
}

/** Khách đặt bàn online (có thể chưa đăng nhập). */
exports.create = async (user, input) => {
  const name = user ? user.name : input.customerName;
  const phone = user ? user.phone : input.customerPhone;
  const email = user ? user.email : input.customerEmail;
  if (!name || !phone) throw AppError.of("VALIDATION_ERROR", "Vui lòng cung cấp đầy đủ tên và số điện thoại");

  const { guestsCount: guests, startAt, type = "NORMAL", tableIds = [] } = input;
  if (startAt < new Date()) throw AppError.of("RESERVATION_INVALID_TIME", "Thời gian bắt đầu phải là thời điểm hợp lệ trong tương lai");

  const settings = await getRestaurantPaymentSettings();
  const seating = await seatingPolicy.loadSeatingPolicy();
  const override = type === "EVENT" && input.durationMinutes > 0 ? input.durationMinutes : null;
  const { endAt, durationMinutes } = await assignment.endTimeFor(guests, startAt, override);

  // Lớp 2 (§9.8): khách tự chọn bàn thì cần thêm khoảng đệm trước giờ đến; giờ cao điểm giữ bàn dự phòng
  const guestPicked = tableIds.length > 0;
  const { all, available } = await assignment.tablesInWindow(startAt, endAt, {
    leadBufferMinutes: guestPicked ? seating.guestPickBufferMinutes : 0,
  });
  const { bookable, held } = seatingPolicy.holdSpareTables(available, all, startAt, seating);

  let tables;
  let isCombined;
  if (guestPicked) {
    let capacity = 0;
    for (const id of tableIds) {
      const table = bookable.find((t) => t._id.toString() === id);
      if (!table && held.some((t) => t._id.toString() === id)) {
        throw AppError.of("RESERVATION_TABLE_HELD", "Bàn này được giữ dự phòng giờ cao điểm. Bạn chọn bàn khác hoặc để nhà hàng xếp bàn giúp nhé.");
      }
      if (!table) throw AppError.of("RESERVATION_TABLE_UNAVAILABLE");
      capacity += table.capacity;
    }
    if (capacity < guests) {
      throw AppError.of("RESERVATION_INSUFFICIENT_CAPACITY", `Tổng sức chứa các bàn đã chọn (${capacity}) không đủ cho ${guests} khách`);
    }
    await assignment.assertAdjacent(tableIds);
    tables = tableIds;
    isCombined = tableIds.length > 1;
  } else {
    ({ tables, isCombined } = await assignment.autoPick(bookable, guests));
  }
  if (tables.length === 0) throw AppError.of("RESERVATION_NO_TABLE_AVAILABLE");

  // Cọc theo đơn: 50% món đặt trước + cọc mặc định; không đặt món mà từ 4 khách thì cọc mặc định
  const preOrder = await pricePreOrder(input.preOrderDishes);
  let depositAmount = calcDeposit({paymentMode: input.paymentMode,
    preOrderTotal: preOrder.total,
    defaultDeposit: settings.defaultDeposit,
  });

  await assignment.assertNoConflict(tables, startAt, endAt);

  let voucher = null;
  if (input.voucherCode) {
    voucher = await voucherService.redeem(input.voucherCode, preOrder.total > 0 ? preOrder.total : depositAmount);
    if (voucher) depositAmount = Math.max(0, depositAmount - voucher.discount);
  }

  const reservation = await Reservation.create({
    reservationCode: await generateUniqueCode(Reservation, "RES", "reservationCode"),
    user: user ? user._id : null,
    customerName: name.trim(),
    customerPhone: phone.trim(),
    customerEmail: email,
    guestsCount: guests,
    startAt,
    endAt,
    type,
    status: "CONFIRMED",
    tables,
    tableAssignment: guestPicked ? "GUEST_PICKED" : "AUTO",
    isCombined,
    preOrderDishes: preOrder.items,
    depositAmount,
    voucherCode: voucher ? voucher.code : null,
    voucherDiscount: voucher ? voucher.discount : 0,
    notes: input.notes,
  });

  emitEvent("reservations:changed");
  notifier.notifyReservationCreated(reservation);

  return {
    reservation: await exports.populated(reservation._id, "name price image"),
    isCombinedTable: isCombined,
    // Báo khách: giữ bàn tới mấy giờ và được ngồi bao lâu
    seating: {
      durationMinutes,
      holdUntil: new Date(startAt.getTime() + (settings.gracePeriodMinutes || 15) * MIN),
      tableAssignment: reservation.tableAssignment,
    },
    checkInQrUrl: generateCheckInQRUrl(reservation.reservationCode),
    deposit: depositInfo(settings, reservation),
  };
};

/** Tra cứu công khai bằng mã đặt bàn + SĐT. */
exports.track = async (code, phone) => {
  const reservation = await Reservation.findOne({ reservationCode: code.trim().toUpperCase() })
    .populate("user", "name email phone role")
    .populate("tables", "tableNumber capacity area")
    .populate("preOrderDishes.dish", "name price image description category");
  // Sai mã hay sai SĐT đều báo chung một lỗi để không lộ đơn của người khác
  if (!reservation || reservation.customerPhone !== phone.trim()) {
    throw AppError.of("RESERVATION_NOT_FOUND", "Mã đặt bàn hoặc số điện thoại không đúng");
  }

  const session = await DiningSession.findOne({ reservation: reservation._id }).populate("tables", "tableNumber capacity area");
  let orders = [];
  let invoice = null;
  if (session) {
    [orders, invoice] = await Promise.all([
      Order.find({ diningSession: session._id }).populate("items.dish", "name price image category").sort({ createdAt: 1 }),
      Invoice.findOne({ diningSession: session._id }).populate("cashier", "name"),
    ]);
    await syncCompleted(reservation, session, invoice);
  }

  const settings = await getRestaurantPaymentSettings();
  const preOrder = await pricePreOrder(input.preOrderDishes);
let depositAmount = calcDeposit({
  paymentMode: input.paymentMode,
  preOrderTotal: preOrder.total,
  defaultDeposit: settings.defaultDeposit,
});
  return {
    reservation,
    checkInQrUrl: generateCheckInQRUrl(reservation.reservationCode),
    deposit: depositInfo(settings, reservation),
    session,
    orders,
    invoice,
  };
};

/** Lịch sử đặt bàn của khách đang đăng nhập (khớp theo tài khoản hoặc SĐT). */
exports.listMine = async (user) => {
  const phone = user.phone ? user.phone.trim() : null;
  const reservations = await Reservation.find({ $or: [{ user: user._id }, ...(phone ? [{ customerPhone: phone }] : [])] })
    .populate("tables", "tableNumber capacity area")
    .populate("preOrderDishes.dish", "name price image description category")
    .sort({ startAt: -1 });

  const sessions = await DiningSession.find({ reservation: { $in: reservations.map((r) => r._id) } }).populate(
    "tables",
    "tableNumber capacity area",
  );
  const sessionIds = sessions.map((s) => s._id);
  const [orders, invoices] = await Promise.all([
    Order.find({ diningSession: { $in: sessionIds } }).populate("items.dish", "name price image category").sort({ createdAt: 1 }),
    Invoice.find({ diningSession: { $in: sessionIds } }).populate("cashier", "name"),
  ]);

  const sessionByReservation = new Map(sessions.map((s) => [s.reservation.toString(), s]));
  const invoiceBySession = new Map(invoices.map((inv) => [inv.diningSession.toString(), inv]));
  const ordersBySession = new Map();
  for (const o of orders) {
    const key = o.diningSession.toString();
    if (!ordersBySession.has(key)) ordersBySession.set(key, []);
    ordersBySession.get(key).push(o);
  }

  const result = [];
  for (const r of reservations) {
    const session = sessionByReservation.get(r._id.toString());
    if (session) {
      const invoice = invoiceBySession.get(session._id.toString()) || null;
      await syncCompleted(r, session, invoice);
      result.push({ ...r.toObject(), session, orders: ordersBySession.get(session._id.toString()) || [], invoice });
    } else {
      result.push(r.toObject());
    }
  }
  return result;
};

/** Hủy đơn — dùng chung cho khách (chủ đơn) và quản lý. */
exports.cancel = async (actor, id, reason, { defaultReason = "Khách hàng yêu cầu hủy", action = "CANCEL_RESERVATION" } = {}) => {
  const reservation = await exports.findOrFail(id);
  if (!isStaff(actor) && !isOwner(reservation, actor)) throw AppError.of("FORBIDDEN", "Bạn không có quyền hủy đơn đặt bàn này");
  if (["CANCELLED", "COMPLETED"].includes(reservation.status)) {
    throw AppError.of("RESERVATION_INVALID_STATUS", `Đơn đặt bàn đang ở trạng thái '${reservation.status}', không thể hủy`);
  }

  const settings = await RestaurantSetting.findOne();
  reservation.status = "CANCELLED";
  reservation.cancellationReason = reason || defaultReason;
  reservation.tables = [];
  reservation.refundAmount = calculateRefundAmount(reservation, settings?.refund);
  reservation.refundStatus = reservation.refundAmount > 0 ? "PENDING" : "NONE";
  await reservation.save();

  emitEvent("reservations:changed");
  emitEvent("tables:changed");
  notifier.notifyReservationCancelled(reservation);
  auditService.log(actor, action, "Reservation", reservation._id, {
    reservationCode: reservation.reservationCode,
    reason: reservation.cancellationReason,
    refundAmount: reservation.refundAmount,
  });
  return reservation;
};

/**
 * Dời lịch. Khách: tạo yêu cầu chờ quản lý duyệt. Nhân viên: dời ngay, tự xếp lại bàn.
 * Trả { reservation, requiresApproval }.
 */
exports.reschedule = async (actor, id, { startAt, reason }) => {
  const reservation = await exports.findOrFail(id);
  const staff = isStaff(actor);
  if (!staff && !isOwner(reservation, actor)) throw AppError.of("FORBIDDEN", "Bạn không có quyền dời lịch đơn đặt bàn này");
  if (["CANCELLED", "COMPLETED", "ARRIVED"].includes(reservation.status)) {
    throw AppError.of("RESERVATION_INVALID_STATUS", `Đơn đặt bàn đang ở trạng thái '${reservation.status}', không thể dời lịch`);
  }

  if (!staff) {
    if (startAt < new Date()) throw AppError.of("RESERVATION_INVALID_TIME", "Thời gian mới phải là thời điểm hợp lệ trong tương lai");
    reservation.rescheduleRequest = {
      requestedStartAt: startAt,
      reason: reason || "Khách yêu cầu dời giờ",
      requestedAt: new Date(),
      status: "PENDING",
    };
    await reservation.save();
    emitEvent("reservations:changed");
    auditService.log(actor, "REQUEST_RESCHEDULE", "Reservation", reservation._id, {
      reservationCode: reservation.reservationCode,
      requestedStartAt: startAt,
    });
    return { reservation, requiresApproval: true };
  }

  await exports.moveTo(actor, reservation, startAt);
  return { reservation, requiresApproval: false };
};

/**
 * Chuyển đơn sang khung giờ mới (tự xếp bàn hoặc dùng bàn chỉ định), đánh dấu yêu cầu dời lịch (nếu có) là đã duyệt.
 * Dùng chung cho nhân viên dời trực tiếp, quản lý duyệt yêu cầu, quản lý dời lịch.
 */
exports.moveTo = async (actor, reservation, startAt, tableIds = []) => {
  const { endAt } = await assignment.endTimeFor(reservation.guestsCount, startAt);
  const window = await assignment.tablesInWindow(startAt, endAt, { excludeReservationId: reservation._id });

  let tables;
  if (tableIds.length > 0) {
    await assignment.assertPickedTables(tableIds, window.occupied);
    tables = tableIds;
  } else {
    ({ tables } = await assignment.autoPick(window.available, reservation.guestsCount));
    if (tables.length === 0) throw AppError.of("RESERVATION_NO_TABLE_AVAILABLE", "Không còn bàn trống phù hợp trong khung giờ mới này");
  }
  await assignment.assertNoConflict(tables, startAt, endAt, reservation._id);

  reservation.startAt = startAt;
  reservation.endAt = endAt;
  reservation.tables = tables;
  reservation.status = "CONFIRMED";
  if (reservation.rescheduleRequest && reservation.rescheduleRequest.status === "PENDING") {
    reservation.rescheduleRequest.status = "APPROVED";
    reservation.rescheduleRequest.processedBy = actor ? actor._id : null;
    reservation.rescheduleRequest.processedAt = new Date();
  }
  await reservation.save();

  emitEvent("reservations:changed");
  emitEvent("tables:changed");
  return reservation;
};

exports.isStaff = isStaff;
exports.isOwner = isOwner;

// Chuyển các đơn CONFIRMED đã quá giờ hẹn + thời gian ân hạn sang NO_SHOW và giải phóng bàn.
// Được job reservation-expiry gọi định kỳ.
exports.markNoShows = async (now = new Date()) => {
  const settings = await RestaurantSetting.findOne();
  const gracePeriodMinutes = settings?.reservation?.gracePeriodMinutes ?? 15;
  const threshold = new Date(now.getTime() - gracePeriodMinutes * 60000);

  const expired = await Reservation.find({ status: "CONFIRMED", startAt: { $lt: threshold } });
  if (!expired || expired.length === 0) return { count: 0, reservations: [] };

  for (const r of expired) {
    r.status = "NO_SHOW";
    r.notes = (r.notes ? r.notes + " | " : "") + `[Hệ thống] Tự động hủy do khách không đến nhận bàn (Quá ${gracePeriodMinutes} phút)`;
    r.tables = []; // giải phóng bàn dự kiến
    await r.save();

    notifier.notifyReservationNoShow(r);
    auditService.log(null, "AUTO_NO_SHOW", "Reservation", r._id, { reservationCode: r.reservationCode, gracePeriodMinutes });
  }

  emitEvent("reservations:changed");
  emitEvent("tables:changed");
  return { count: expired.length, reservations: expired };
};
