const rankService = require("../services/rank.service");
const { ok, created } = require("../utils/response");

exports.list = async (req, res) => ok(res, await rankService.list());

exports.getMine = async (req, res) => ok(res, await rankService.getMine(req.user._id));

exports.create = async (req, res) =>
  created(res, await rankService.create(req.body), { message: "Tạo hạng thành viên mới thành công" });

exports.update = async (req, res) =>
  ok(res, await rankService.update(req.params.id, req.body), { message: "Cập nhật hạng thành viên thành công" });

exports.remove = async (req, res) => {
  await rankService.remove(req.params.id);
  return ok(res, null, { message: "Xóa hạng thành viên thành công" });
};
