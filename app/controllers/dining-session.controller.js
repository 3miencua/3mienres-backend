const service = require("../services/dining-session.service");
const { ok, created } = require("../utils/response");

exports.checkIn = async (req, res) =>
  created(res, await service.checkIn(req.user, req.body), { message: "Check-in thành công! Bàn ăn đã sẵn sàng đón khách." });

exports.checkInMerge = async (req, res) => {
  const { session, customerName } = await service.checkInMerge(req.user, req.body);
  return ok(res, session, { message: `Đã Check-in và ghép khách '${customerName}' vào bàn người quen thành công!` });
};

exports.walkIn = async (req, res) => {
  const { session, capacity } = await service.walkIn(req.user, req.body);
  return created(res, session, { message: `Đã tiếp nhận khách Walk-in thành công và mở bàn (${capacity} chỗ)!` });
};

exports.listActive = async (req, res) => ok(res, await service.listActive());

exports.overrunAlerts = async (req, res) => ok(res, await service.overrunAlerts());

exports.getById = async (req, res) => ok(res, await service.getById(req.params.id));

exports.changeTables = async (req, res) =>
  ok(res, await service.changeTables(req.params.id, req.body), { message: "Chuyển bàn / Ghép bàn thành công!" });

exports.merge = async (req, res) => {
  const { session, source, target } = await service.merge(req.user, req.params.id, req.body);
  return ok(res, session, { message: `Đã gộp thành công bàn ${source.sessionCode} vào bàn ${target.sessionCode}!` });
};

exports.extend = async (req, res) => {
  const { session, minutes, newEnd } = await service.extend(req.user, req.params.id, req.body.minutes);
  const at = newEnd.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
  return ok(res, session, { message: `Đã gia hạn thêm ${minutes} phút, bàn dự kiến trống lúc ${at}.` });
};
