const service = require("../services/order.service");
const { ok, created } = require("../utils/response");

exports.create = async (req, res) =>
  created(res, await service.create(req.user, req.body), { message: "Ghi nhận đợt gọi món thành công!" });

exports.createAsGuest = async (req, res) =>
  created(res, await service.createAsGuest(req.body), { message: "Gửi món thành công! Nhà bếp sẽ chế biến ngay." });

exports.listBySession = async (req, res) => ok(res, await service.listBySession(req.params.sessionId));

exports.listForKitchen = async (req, res) => ok(res, await service.listForKitchen());

exports.updateStatus = async (req, res) =>
  ok(res, await service.updateStatus(req.params.id, req.body.status), { message: "Cập nhật trạng thái gọi món thành công" });
