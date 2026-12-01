const areaService = require("../services/area.service");
const { ok, created } = require("../utils/response");

exports.list = async (req, res) => ok(res, await areaService.list());

exports.create = async (req, res) =>
  created(res, await areaService.create(req.body), { message: "Tạo khu vực mới thành công" });

exports.update = async (req, res) =>
  ok(res, await areaService.update(req.params.id, req.body), { message: "Cập nhật khu vực thành công" });

exports.remove = async (req, res) => {
  await areaService.remove(req.params.id);
  return ok(res, null, { message: "Xóa khu vực thành công" });
};
