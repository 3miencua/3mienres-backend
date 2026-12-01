const settingService = require("../services/setting.service");
const { ok } = require("../utils/response");

exports.get = async (req, res) => ok(res, await settingService.get());

exports.update = async (req, res) =>
  ok(res, await settingService.update(req.body), { message: "Cập nhật cài đặt nhà hàng thành công" });
