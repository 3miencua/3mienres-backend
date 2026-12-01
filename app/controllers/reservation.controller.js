const reservationService = require("../services/reservation.service");
const adminService = require("../services/reservation-admin.service");
const { ok, created, paginated } = require("../utils/response");

const vnd = (n) => `${Math.round(n || 0).toLocaleString("vi-VN")}đ`;

// --- Khách ---
exports.create = async (req, res) => {
  const result = await reservationService.create(req.user, req.body);
  return created(res, result, {
    message: result.isCombinedTable
      ? `Đặt bàn thành công. Hệ thống đã ghép cụm bàn cho đoàn ${result.reservation.guestsCount} người.`
      : "Đặt bàn thành công. Nhà hàng đã giữ chỗ cho bạn.",
  });
};

exports.track = async (req, res) => ok(res, await reservationService.track(req.params.code, req.query.phone));

exports.listMine = async (req, res) => ok(res, await reservationService.listMine(req.user));

exports.cancel = async (req, res) =>
  ok(res, await reservationService.cancel(req.user, req.params.id, req.body.reason), { message: "Đã hủy đơn đặt bàn thành công" });

exports.reschedule = async (req, res) => {
  const result = await reservationService.reschedule(req.user, req.params.id, req.body);
  return ok(res, result, {
    message: result.requiresApproval
      ? "Yêu cầu dời lịch đã được gửi thành công. Quản lý nhà hàng sẽ kiểm tra bàn và xác nhận trong ít phút."
      : "Dời lịch đặt bàn thành công",
  });
};

exports.demoConfirmDeposit = async (req, res) => {
  const reservation = await adminService.demoConfirmDeposit(req.user, req.params.id);
  return ok(res, reservation, { message: `[DEMO TEST] Đã giả lập thanh toán nộp cọc ${vnd(reservation.depositAmount)} thành công!` });
};

// --- Nhân viên / quản lý ---
exports.list = async (req, res) => {
  const { items, ...page } = await adminService.list(req.query);
  return paginated(res, items, page);
};

exports.checkAvailability = async (req, res) => ok(res, await adminService.checkAvailability(req.query));

exports.adminCreate = async (req, res) => {
  const reservation = await adminService.adminCreate(req.user, req.body);
  return created(res, reservation, { message: `Tạo đơn đặt bàn ${reservation.reservationCode} thành công!` });
};

exports.scanNoShow = async (req, res) => {
  const result = await adminService.scanNoShow();
  return ok(res, result, { message: `Đã hoàn tất quét No-Show. Tổng số đơn quá hạn chuyển sang No-Show: ${result.count}` });
};

exports.assignTables = async (req, res) =>
  ok(res, await adminService.assignTables(req.params.id, req.body.tableIds), { message: "Gán bàn dự kiến thành công" });

exports.confirmDeposit = async (req, res) => {
  const { paymentMethod } = req.body;
  const reservation = await adminService.confirmDeposit(req.user, req.params.id, paymentMethod);
  const methodName = paymentMethod === "CASH" ? "Tiền mặt tại quầy" : "Chuyển khoản VietQR";
  return ok(res, reservation, { message: `Đã xác nhận thu cọc ${vnd(reservation.depositAmount)} (${methodName}) thành công!` });
};

exports.approveReschedule = async (req, res) => {
  const reservation = await adminService.approveReschedule(req.user, req.params.id);
  return ok(res, reservation, { message: `Đã duyệt dời lịch thành công cho đơn ${reservation.reservationCode}` });
};

exports.rejectReschedule = async (req, res) => {
  const reservation = await adminService.rejectReschedule(req.user, req.params.id, req.body.reason);
  return ok(res, reservation, { message: `Đã từ chối yêu cầu dời lịch của đơn ${reservation.reservationCode}` });
};

exports.adminReschedule = async (req, res) => {
  const reservation = await adminService.adminReschedule(req.user, req.params.id, req.body);
  return ok(res, reservation, {
    message: `Đã dời lịch đơn đặt bàn ${reservation.reservationCode} sang ${reservation.startAt.toLocaleString("vi-VN")} thành công!`,
  });
};

exports.adminCancel = async (req, res) => {
  const reservation = await adminService.adminCancel(req.user, req.params.id, req.body.reason);
  return ok(res, reservation, { message: `Đã hủy đơn đặt bàn ${reservation.reservationCode} thành công!` });
};

exports.markNoShow = async (req, res) => {
  const reservation = await adminService.markNoShow(req.user, req.params.id, req.body.reason);
  return ok(res, reservation, {
    message: `Đã đánh dấu đơn đặt bàn ${reservation.reservationCode} là Khách vắng mặt (No-Show)`,
  });
};
