const takeawayService = require("../services/takeaway.service");
const { ok } = require("../utils/response");

exports.create = async (req, res) => {
    const order = await takeawayService.create(req.user || null, req.body);
    return ok(res, order, { status: 201, message: "Đặt đơn mang đi thành công" });
};

exports.track = async (req, res) => {
    const order = await takeawayService.track(req.query.code, req.query.phone);
    return ok(res, order);
};

exports.cancelByGuest = async (req, res) => {
    const order = await takeawayService.cancelByGuest(req.body.code, req.body.phone, req.body.reason);
    return ok(res, order, { message: "Đã hủy đơn hàng thành công" });
};