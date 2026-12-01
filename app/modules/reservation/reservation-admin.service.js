// Nghiệp vụ quản lý đặt bàn (nhân viên / quản lý): danh sách, gán bàn, cọc, no-show, dời lịch, tạo đơn hotline.
const Reservation = require("./reservation.model");
const Table = require("../table/table.model");
const reservationService = require("./reservation.service");
const assignment = require("./table-assignment");
const auditService = require("../audit/audit.service");
const reservationExpiry = require("../../workers/reservation-expiry.worker");
const notifier = require("../../integrations/email/notifier");
const AppError = require("../../core/errors/app-error");
const { emitEvent } = require("../../core/realtime/socket");
const { generateUniqueCode } = require("../../utils/code-generator");
const { getPagination, buildSearchFilter } = require("../../utils/pagination");
const { escapeRegex } = require("../../utils/escapeRegex");

const { findOrFail } = reservationService;

const assertStatusNotIn = (reservation, statuses, action) => {
  if (statuses.includes(reservation.status)) {
    throw AppError.of("RESERVATION_INVALID_STATUS", `Đơn đặt bàn đang ở trạng thái '${reservation.status}', không thể ${action}`);
  }
};

exports.list = async (query) => {
  const filter = {};
  if (query.status) filter.status = query.status;
  if (query.date) {
    const start = new Date(query.date);
    start.setHours(0, 0, 0, 0);
    const end = new Date(query.date);
    end.setHours(23, 59, 59, 999);
    filter.startAt = { $gte: start, $lte: end };
  }
  Object.assign(filter, buildSearchFilter(query.search && escapeRegex(query.search), ["reservationCode", "customerName", "customerPhone"]));

  const { page, limit, skip } = getPagination(query);
  const [total, items] = await Promise.all([
    Reservation.countDocuments(filter),
    Reservation.find(filter)
      .populate("user", "name email phone")
      .populate("tables", "tableNumber capacity area")
      .populate("preOrderDishes.dish", "name price")
      .sort({ startAt: -1 })
      .skip(skip)
      .limit(limit),
  ]);
  return { items, page, limit, total };
};

// Bàn trống / bận + gợi ý tại một thời điểm (lịch đặt bàn của quản lý)
exports.checkAvailability = async ({ startAt, guestsCount, excludeReservationId }) => {
  const { endAt } = await assignment.endTimeFor(guestsCount, startAt);
  const window = await assignment.tablesInWindow(startAt, endAt, { excludeReservationId, populateArea: true });
  const { singleMatches, combinations } = await assignment.suggest(window.available, guestsCount, { combineFrom: 6 });
  return {
    startTime: startAt,
    endTime: endAt,
    guestsCount,
    totalTables: window.all.length,
    availableTables: window.available,
    occupiedTables: window.busy,
    occupiedTableIds: Array.from(window.occupied),
    singleMatches,
    combinations,
  };
};

exports.assignTables = async (id, tableIds) => {
  const reservation = await findOrFail(id);
  const found = await Table.countDocuments({ _id: { $in: tableIds } });
  if (found !== new Set(tableIds).size) throw AppError.of("TABLE_NOT_FOUND", "Có bàn không tồn tại trên hệ thống");
  await assignment.assertAdjacent(tableIds);

  reservation.tables = tableIds;
  reservation.status = "CONFIRMED";
  await reservation.save();
  emitEvent("reservations:changed");
  return reservation;
};

exports.confirmDeposit = async (actor, id, paymentMethod) => {
  const reservation = await findOrFail(id);
  if (reservation.depositAmount <= 0) throw AppError.of("BAD_REQUEST", "Đơn đặt bàn này không yêu cầu tiền cọc");
  assertStatusNotIn(reservation, ["CANCELLED", "COMPLETED"], "xác nhận cọc");
  if (reservation.depositStatus === "PAID") throw AppError.of("CONFLICT", "Đơn đặt bàn này đã được xác nhận cọc");

  reservation.depositStatus = "PAID";
  reservation.depositMethod = paymentMethod;
  reservation.depositConfirmedAt = new Date();
  reservation.depositConfirmedBy = actor._id;
  await reservation.save();

  emitEvent("reservations:changed");
  notifier.notifyDepositConfirmed(reservation);
  auditService.log(actor, "CONFIRM_DEPOSIT", "Reservation", reservation._id, {
    reservationCode: reservation.reservationCode,
    amount: reservation.depositAmount,
    method: paymentMethod,
  });
  return reservation;
};

// Giả lập nộp cọc khi demo đồ án: chỉ bật khi DEMO_PAYMENT=true và không chạy production
exports.demoConfirmDeposit = async (actor, id) => {
  if (process.env.NODE_ENV === "production" || process.env.DEMO_PAYMENT !== "true") {
    throw AppError.of("NOT_FOUND", "Chức năng giả lập nộp cọc đang tắt");
  }
  const reservation = await findOrFail(id);
  if (!reservationService.isOwner(reservation, actor) && !reservationService.isStaff(actor)) throw AppError.of("RESERVATION_NOT_FOUND");
  assertStatusNotIn(reservation, ["CANCELLED", "COMPLETED"], "nộp cọc");

  reservation.depositStatus = "PAID";
  reservation.depositConfirmedAt = new Date();
  if (reservation.status === "PENDING") reservation.status = "CONFIRMED";
  await reservation.save();

  emitEvent("reservations:changed");
  notifier.notifyDepositConfirmed(reservation);
  return reservation;
};

exports.markNoShow = async (actor, id, reason) => {
  const reservation = await findOrFail(id);
  assertStatusNotIn(reservation, ["CANCELLED", "COMPLETED", "ARRIVED"], "đánh dấu No-Show");

  reservation.status = "NO_SHOW";
  reservation.tables = [];
  reservation.notes = (reservation.notes ? reservation.notes + " | " : "") + (reason || "Nhân viên xác nhận khách vắng mặt (No-Show)");
  await reservation.save();

  emitEvent("reservations:changed");
  emitEvent("tables:changed");
  notifier.notifyReservationNoShow(reservation);
  auditService.log(actor, "MANUAL_NO_SHOW", "Reservation", reservation._id, { reservationCode: reservation.reservationCode, reason });
  return reservation;
};

exports.scanNoShow = () => reservationExpiry.run();

exports.approveReschedule = async (actor, id) => {
  const reservation = await findOrFail(id);
  const request = reservation.rescheduleRequest;
  if (!request || request.status !== "PENDING" || !request.requestedStartAt) {
    throw AppError.of("BAD_REQUEST", "Đơn đặt bàn này không có yêu cầu dời lịch đang chờ duyệt");
  }

  const newStartAt = new Date(request.requestedStartAt);
  await reservationService.moveTo(actor, reservation, newStartAt);

  notifier.notifyReservationCreated(reservation);
  auditService.log(actor, "APPROVE_RESCHEDULE", "Reservation", reservation._id, {
    reservationCode: reservation.reservationCode,
    newStartAt,
    assignedTables: reservation.tables,
  });
  return reservationService.populated(reservation._id);
};

exports.rejectReschedule = async (actor, id, reason) => {
  const reservation = await findOrFail(id);
  if (!reservation.rescheduleRequest || reservation.rescheduleRequest.status !== "PENDING") {
    throw AppError.of("BAD_REQUEST", "Đơn đặt bàn này không có yêu cầu dời lịch đang chờ duyệt");
  }

  reservation.rescheduleRequest.status = "REJECTED";
  reservation.rescheduleRequest.reason = reason || "Nhà hàng kín bàn trong khung giờ này";
  reservation.rescheduleRequest.processedBy = actor._id;
  reservation.rescheduleRequest.processedAt = new Date();
  await reservation.save();

  emitEvent("reservations:changed");
  auditService.log(actor, "REJECT_RESCHEDULE", "Reservation", reservation._id, { reservationCode: reservation.reservationCode, reason });
  return reservation;
};

exports.adminReschedule = async (actor, id, { startAt, tableIds = [], reason }) => {
  const reservation = await findOrFail(id);
  assertStatusNotIn(reservation, ["CANCELLED", "COMPLETED", "ARRIVED"], "dời lịch");

  const oldStartAt = reservation.startAt;
  const note = `[Quản lý dời lịch sang ${startAt.toLocaleString("vi-VN")}${reason ? " - Lý do: " + reason : ""}]`;
  reservation.notes = reservation.notes ? `${reservation.notes} | ${note}` : note;
  await reservationService.moveTo(actor, reservation, startAt, tableIds);

  notifier.notifyReservationCreated(reservation);
  auditService.log(actor, "ADMIN_RESCHEDULE", "Reservation", reservation._id, {
    reservationCode: reservation.reservationCode,
    oldStartAt,
    newStartAt: startAt,
    assignedTables: reservation.tables,
    reason,
  });
  return reservationService.populated(reservation._id);
};

// Tạo đơn qua hotline / khách gọi điện
exports.adminCreate = async (actor, input) => {
  const { guestsCount: guests, startAt, tableIds = [], depositAmount = 0, depositMethod = "CASH" } = input;
  const { endAt } = await assignment.endTimeFor(guests, startAt);
  const window = await assignment.tablesInWindow(startAt, endAt);

  let tables;
  let isCombined;
  if (tableIds.length > 0) {
    await assignment.assertPickedTables(tableIds, window.occupied);
    tables = tableIds;
    isCombined = tableIds.length > 1;
  } else {
    ({ tables, isCombined } = await assignment.autoPick(window.available, guests));
    if (tables.length === 0) {
      throw AppError.of("RESERVATION_NO_TABLE_AVAILABLE", "Không tìm thấy bàn trống phù hợp cho số lượng khách trong khung giờ này");
    }
  }
  await assignment.assertNoConflict(tables, startAt, endAt);

  const paid = depositAmount > 0 && input.depositStatus === "PAID";
  const reservation = await Reservation.create({
    reservationCode: await generateUniqueCode(Reservation, "RES", "reservationCode"),
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    customerEmail: input.customerEmail || undefined,
    guestsCount: guests,
    startAt,
    endAt,
    type: input.type || "NORMAL",
    status: "CONFIRMED",
    tables,
    isCombined,
    depositAmount,
    depositStatus: paid ? "PAID" : "UNPAID",
    depositMethod: paid ? depositMethod : undefined,
    depositConfirmedAt: paid ? new Date() : undefined,
    depositConfirmedBy: paid ? actor._id : undefined,
    notes: input.notes || "Khách đặt bàn qua Hotline nhà hàng",
  });

  emitEvent("reservations:changed");
  emitEvent("tables:changed");
  notifier.notifyReservationCreated(reservation);
  auditService.log(actor, "ADMIN_CREATE_RESERVATION", "Reservation", reservation._id, {
    reservationCode: reservation.reservationCode,
    customerName: reservation.customerName,
    customerPhone: reservation.customerPhone,
    startAt,
    tables,
  });
  return Reservation.findById(reservation._id).populate("tables", "tableNumber capacity area");
};

exports.adminCancel = (actor, id, reason) =>
  reservationService.cancel(actor, id, reason, {
    defaultReason: "Quản lý hủy theo yêu cầu của khách qua hotline",
    action: "ADMIN_CANCEL_RESERVATION",
  });
