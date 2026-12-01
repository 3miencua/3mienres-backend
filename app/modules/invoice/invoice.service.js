// Hóa đơn: chốt tiền một phiên dùng bữa, đóng phiên, giải phóng bàn và tích lũy hạng thành viên.
const Invoice = require("./invoice.model");
const DiningSession = require("../dining-session/dining-session.model");
const Reservation = require("../reservation/reservation.model");
const Order = require("../order/order.model");
const Table = require("../table/table.model");
const User = require("../user/user.model");
const Rank = require("../rank/rank.model");
const voucherService = require("../voucher/voucher.service");
const auditService = require("../audit/audit.service");
const AppError = require("../../core/errors/app-error");
const { emitEvent } = require("../../core/realtime/socket");
const { generateInvoiceCode } = require("../../utils/code-generator");
const { roundMoney, toNonNegative, toPercent } = require("../../utils/money");
const { getPagination } = require("../../utils/pagination");
const { escapeRegex } = require("../../utils/escapeRegex");
const config = require("../../config");
const vnpay = require("../../integrations/vnpay/vnpay");
const momo = require("../../integrations/momo/momo");
const { buildPaymentRef } = require("../payment/payment-ref");

const STAFF_ROLES = ["staff", "manager", "admin"];
const ONLINE_METHODS = ["VNPAY", "MOMO"];

const DETAIL_POPULATE = [
  {
    path: "diningSession",
    populate: [
      { path: "tables", select: "tableNumber capacity area" },
      { path: "reservation", select: "reservationCode startAt endAt depositAmount user" },
    ],
  },
  { path: "orders", populate: { path: "items.dish", select: "name image price category" } },
  { path: "cashier", select: "name role" },
];

// Cộng dồn chi tiêu và xét thăng hạng thành viên
async function updateCustomerRank(userId, paidAmount) {
  const user = await User.findById(userId);
  if (!user) return;
  user.totalSpent = (user.totalSpent || 0) + paidAmount;
  const rank = await Rank.findOne({ isActive: true, minSpent: { $lte: user.totalSpent } }).sort({ minSpent: -1 });
  if (rank) user.rank = rank._id;
  await user.save();
}

/**
 * Hoàn tất hóa đơn đã thu tiền: đóng phiên, giải phóng bàn, hoàn tất đơn đặt bàn, tích lũy hạng.
 * Dùng khi thu tiền trực tiếp và khi cổng thanh toán báo thành công.
 */
async function finalizeSession(session, finalAmount) {
  session.status = "COMPLETED";
  session.checkOutTime = new Date();
  await session.save();

  await Table.updateMany({ _id: { $in: session.tables } }, { status: "AVAILABLE" });

  const reservationId = session.reservation ? session.reservation._id || session.reservation : null;
  if (reservationId) {
    await Reservation.findByIdAndUpdate(reservationId, { status: "COMPLETED" });
    emitEvent("reservations:changed");
  }

  const loyaltyUserId = (session.reservation && session.reservation.user) || session.customer;
  if (loyaltyUserId) await updateCustomerRank(loyaltyUserId, finalAmount);

  emitEvent("sessions:changed");
  emitEvent("tables:changed");
  emitEvent("invoices:changed");
}
exports.finalizeSession = finalizeSession;

async function createPaymentUrl(method, invoice) {
  const ref = buildPaymentRef("invoice", invoice._id);
  if (method === "VNPAY") {
    return vnpay.createPaymentUrl(config.vnpay, {
      amount: invoice.finalAmount,
      txnRef: ref,
      orderInfo: `THANH TOAN ${invoice.invoiceCode}`,
      orderType: "billpayment",
      returnUrl: config.vnpay.returnUrl,
    });
  }
  try {
    return await momo.createPaymentUrl(config.momo, {
      amount: invoice.finalAmount,
      orderId: ref,
      orderInfo: `THANH TOAN HOA DON ${invoice.invoiceCode}`,
      redirectUrl: config.momo.redirectUrl,
      ipnUrl: config.momo.ipnUrl,
    });
  } catch (err) {
    // Môi trường dev chưa có khóa MoMo: trả mã QR giả để vẫn demo được luồng
    if (process.env.NODE_ENV === "production") throw AppError.of("PAYMENT_GATEWAY_ERROR", "Không tạo được liên kết thanh toán MoMo");
    return `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(`MOMO_PAYMENT_${invoice.invoiceCode}`)}`;
  }
}

/**
 * Xuất hóa đơn cho một phiên. Thu trực tiếp thì hoàn tất ngay; VNPay/MoMo thì trả kèm paymentUrl,
 * phiên chỉ đóng khi cổng thanh toán báo thành công (xem webhooks).
 * Trả { invoice, paymentUrl }.
 */
exports.create = async (actor, { diningSessionId, paymentMethod, discountAmount, taxPercent, voucherCode, notes }) => {
  const session = await DiningSession.findById(diningSessionId).populate("reservation");
  if (!session) throw AppError.of("SESSION_NOT_FOUND");
  if (await Invoice.exists({ diningSession: session._id })) {
    throw AppError.of("CONFLICT", "Lượt dùng bữa này đã được thanh toán xuất hóa đơn từ trước!");
  }

  const orders = await Order.find({ diningSession: session._id, status: { $ne: "CANCELLED" } });
  if (orders.length === 0) throw AppError.of("BAD_REQUEST", "Bàn ăn này chưa gọi bất kỳ món nào, không thể xuất hóa đơn!");

  const subtotal = orders.reduce((sum, o) => sum + o.subtotal, 0);
  const vatPercent = toPercent(taxPercent);
  const taxAmount = (subtotal * vatPercent) / 100;

  // Kiểm tra voucher trước (báo lỗi rõ ràng), rồi trừ lượt nguyên tử
  let voucherDiscount = 0;
  let usedVoucher = null;
  if (voucherCode) {
    const code = voucherCode.trim().toUpperCase();
    await voucherService.check({ code, orderValue: subtotal });
    const redeemed = await voucherService.redeem(code, subtotal);
    if (!redeemed) throw AppError.of("VOUCHER_INVALID", "Voucher đã hết lượt sử dụng");
    voucherDiscount = redeemed.discount;
    usedVoucher = redeemed.code;
  }

  // Chỉ trừ cọc khi nhân viên đã xác nhận khách thực sự nộp (depositStatus = PAID)
  const r = session.reservation;
  const depositDeducted = r && r.depositAmount > 0 && r.depositStatus === "PAID" ? r.depositAmount : 0;

  const totalDiscount = toNonNegative(discountAmount) + voucherDiscount;
  const finalAmount = roundMoney(Math.max(0, subtotal - totalDiscount + taxAmount - depositDeducted));
  const isOnline = ONLINE_METHODS.includes(paymentMethod);
  const now = new Date();

  const invoice = await Invoice.create({
    invoiceCode: await generateInvoiceCode(Invoice, now),
    diningSession: session._id,
    orders: orders.map((o) => o._id),
    subtotal,
    discountAmount: totalDiscount,
    taxPercent: vatPercent,
    taxAmount,
    depositDeducted,
    finalAmount,
    paymentMethod,
    voucherCode: usedVoucher,
    paymentStatus: isOnline ? "UNPAID" : "PAID",
    paidAt: isOnline ? null : now,
    cashier: actor ? actor._id : null,
    notes: notes || "",
  });

  auditService.log(actor, "CREATE_INVOICE", "Invoice", invoice._id, {
    invoiceCode: invoice.invoiceCode,
    finalAmount,
    paymentMethod,
  });

  const paymentUrl = isOnline ? await createPaymentUrl(paymentMethod, invoice) : null;
  if (isOnline) emitEvent("invoices:changed");
  else await finalizeSession(session, finalAmount);

  return { invoice: await Invoice.findById(invoice._id).populate("diningSession").populate("orders"), paymentUrl };
};

exports.getBySession = async (sessionId) => {
  const invoice = await Invoice.findOne({ diningSession: sessionId })
    .populate({ path: "diningSession", populate: { path: "tables", select: "tableNumber" } })
    .populate({ path: "orders", populate: { path: "items.dish", select: "name price image" } })
    .populate("cashier", "name email");
  if (!invoice) throw AppError.of("NOT_FOUND", "Không tìm thấy hóa đơn cho lượt dùng bữa này");
  return invoice;
};

/** Danh sách hóa đơn + tổng doanh thu theo bộ lọc. Trả { items, page, limit, total, totalRevenue }. */
exports.list = async (query) => {
  const filter = {};
  if (query.paymentMethod) filter.paymentMethod = query.paymentMethod;
  if (query.date) {
    const start = new Date(query.date);
    start.setHours(0, 0, 0, 0);
    const end = new Date(query.date);
    end.setHours(23, 59, 59, 999);
    filter.paidAt = { $gte: start, $lte: end };
  }
  if (query.search && query.search.trim()) {
    filter.invoiceCode = { $regex: escapeRegex(query.search.trim()), $options: "i" };
  }

  const { page, limit, skip } = getPagination(query);
  const [total, items, revenue] = await Promise.all([
    Invoice.countDocuments(filter),
    Invoice.find(filter)
      .populate("diningSession", "sessionCode customerName customerPhone")
      .sort({ paidAt: -1 })
      .skip(skip)
      .limit(limit),
    Invoice.aggregate([{ $match: filter }, { $group: { _id: null, total: { $sum: "$finalAmount" } } }]),
  ]);
  return { items, page, limit, total, totalRevenue: revenue.length > 0 ? revenue[0].total : 0 };
};

// Các phiên dùng bữa thuộc về một khách (qua tài khoản, SĐT hoặc đơn đặt bàn)
async function sessionIdsOf(user) {
  const reservationIds = await Reservation.find({ user: user._id }).distinct("_id");
  const or = [{ customer: user._id }];
  if (user.phone) or.push({ customerPhone: user.phone });
  if (reservationIds.length > 0) or.push({ reservation: { $in: reservationIds } });
  return DiningSession.find({ $or: or }).distinct("_id");
}

/** Hóa đơn điện tử của khách đang đăng nhập. */
exports.listMine = async (user, query) => {
  const filter = { diningSession: { $in: await sessionIdsOf(user) } };
  const { page, limit, skip } = getPagination(query);
  const [total, items] = await Promise.all([
    Invoice.countDocuments(filter),
    Invoice.find(filter).populate(DETAIL_POPULATE).sort({ createdAt: -1 }).skip(skip).limit(limit),
  ]);
  return { items, page, limit, total };
};

/** Chi tiết một hóa đơn. Khách chỉ xem được hóa đơn của chính mình. */
exports.getDetail = async (actor, id) => {
  const invoice = await Invoice.findById(id).populate(DETAIL_POPULATE);
  if (!invoice) throw AppError.of("NOT_FOUND", "Không tìm thấy hóa đơn này");

  if (!STAFF_ROLES.includes(actor.role)) {
    const owned = (await sessionIdsOf(actor)).some((sid) => sid.equals(invoice.diningSession._id));
    if (!owned) throw AppError.of("NOT_FOUND", "Không tìm thấy hóa đơn này");
  }
  return invoice;
};
