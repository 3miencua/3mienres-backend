const setMenuService = require("../services/set-menu.service");
const { ok } = require("../utils/response");

exports.list = async (req, res) => {
    const activeOnly = req.query.activeOnly === "true";
    const items = await setMenuService.list({ activeOnly });
    return ok(res, items);
};

exports.create = async (req, res) => {
    const item = await setMenuService.create(req.body);
    return ok(res, item, { status: 201, message: "Tạo mâm cơm thành công" });
};

exports.update = async (req, res) => {
    const item = await setMenuService.update(req.params.id, req.body);
    return ok(res, item, { message: "Cập nhật mâm cơm thành công" });
};

exports.remove = async (req, res) => {
    await setMenuService.remove(req.params.id);
    return ok(res, null, { message: "Đã xóa mâm cơm" });
};