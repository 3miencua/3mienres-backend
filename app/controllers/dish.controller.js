const dishService = require("../services/dish.service");
const { ok, created, paginated } = require("../utils/response");

exports.list = async (req, res) => {
  const { items, ...page } = await dishService.list(req.query);
  return paginated(res, items, page);
};

exports.getBySlug = async (req, res) => ok(res, await dishService.getBySlug(req.params.slug));

exports.getById = async (req, res) => ok(res, await dishService.getById(req.params.id));

exports.create = async (req, res) =>
  created(res, await dishService.create(req.body), { message: "Thêm món ăn mới thành công" });

exports.update = async (req, res) =>
  ok(res, await dishService.update(req.params.id, req.body), { message: "Cập nhật món ăn thành công" });

exports.toggleAvailability = async (req, res) => {
  const dish = await dishService.toggleAvailability(req.params.id);
  return ok(res, dish, {
    message: `Đã đổi trạng thái món '${dish.name}' thành ${dish.availability ? "CÒN HÀNG" : "HẾT HÀNG"}`,
  });
};

exports.remove = async (req, res) => {
  const dish = await dishService.remove(req.params.id);
  return ok(res, null, { message: `Đã xóa món '${dish.name}' thành công` });
};
