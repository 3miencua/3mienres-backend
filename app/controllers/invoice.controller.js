const service = require("../services/invoice.service");
const { ok, created, paginated } = require("../utils/response");

const CREATE_MESSAGES = {
  VNPAY: "Đã tạo hóa đơn chờ thanh toán qua VNPay",
  MOMO: "Đã tạo hóa đơn chờ thanh toán qua MoMo",
};

exports.create = async (req, res) => {
  const result = await service.create(req.user, req.body);
  return created(res, result, {
    message: CREATE_MESSAGES[req.body.paymentMethod] || "Thanh toán thành công! Bàn ăn đã được giải phóng.",
  });
};

exports.getBySession = async (req, res) => ok(res, await service.getBySession(req.params.sessionId));

exports.list = async (req, res) => {
  const { items, totalRevenue, ...page } = await service.list(req.query);
  return paginated(res, items, page, { meta: { totalRevenue } });
};

exports.listMine = async (req, res) => {
  const { items, ...page } = await service.listMine(req.user, req.query);
  return paginated(res, items, page);
};

exports.getDetail = async (req, res) => ok(res, await service.getDetail(req.user, req.params.id));
