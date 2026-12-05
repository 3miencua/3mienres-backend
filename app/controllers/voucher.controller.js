const voucherService = require("../services/voucher.service");
const { ok, created, paginated } = require("../utils/response");

exports.create = async (req, res) =>
  created(res, await voucherService.create(req.body), { message: "Tạo voucher thành công" });

exports.list = async (req, res) => {
  const { items, ...page } = await voucherService.list(req.query);
  return paginated(res, items, page);
};

exports.check = async (req, res) => ok(res, await voucherService.check(req.body));

exports.listPublic = async (req, res) =>
  ok(res, await voucherService.listPublic({ scope: req.query.scope }));
