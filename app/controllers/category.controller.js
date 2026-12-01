const categoryService = require("../services/category.service");
const { ok, created } = require("../utils/response");

exports.list = async (req, res) => ok(res, await categoryService.list());

exports.getBySlug = async (req, res) => ok(res, await categoryService.getBySlug(req.params.slug));

exports.create = async (req, res) =>
  created(res, await categoryService.create(req.body), { message: "Tạo danh mục mới thành công" });

exports.update = async (req, res) =>
  ok(res, await categoryService.update(req.params.id, req.body), { message: "Cập nhật danh mục thành công" });

exports.remove = async (req, res) => {
  await categoryService.remove(req.params.id);
  return ok(res, null, { message: "Xóa danh mục thành công" });
};
