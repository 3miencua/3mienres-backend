const userService = require("../services/user.service");
const { ok, created, paginated } = require("../utils/response");

exports.updateMe = async (req, res) =>
  ok(res, await userService.updateMe(req.user._id, req.body), { message: "Cập nhật hồ sơ thành công" });

exports.changePassword = async (req, res) => {
  await userService.changePassword(req.user._id, req.body);
  return ok(res, null, { message: "Đổi mật khẩu thành công" });
};

exports.listFavorites = async (req, res) => ok(res, await userService.listFavorites(req.user._id));

exports.toggleFavorite = async (req, res) => {
  const result = await userService.toggleFavorite(req.user._id, req.params.dishId);
  return ok(res, result, {
    message: result.isFavorite ? "Đã lưu món ăn vào danh sách yêu thích!" : "Đã bỏ món ăn khỏi danh sách yêu thích!",
  });
};

exports.list = async (req, res) => {
  const { items, ...page } = await userService.list(req.query);
  return paginated(res, items, page);
};

exports.createStaff = async (req, res) =>
  created(res, await userService.createStaff(req.body), { message: "Tạo tài khoản nhân sự mới thành công" });

exports.updateByAdmin = async (req, res) =>
  ok(res, await userService.updateByAdmin(req.params.id, req.body), { message: "Cập nhật thông tin tài khoản thành công" });

exports.resetPassword = async (req, res) => {
  const user = await userService.resetPassword(req.params.id, req.body.newPassword);
  return ok(res, null, { message: `Đã cấp lại mật khẩu mới cho ${user.name} thành công!` });
};

exports.remove = async (req, res) => {
  await userService.remove(req.params.id, req.user);
  return ok(res, null, { message: "Đã xóa tài khoản thành công" });
};

exports.staffStats = async (req, res) => ok(res, await userService.staffStats());

exports.customerStats = async (req, res) => ok(res, await userService.customerStats());
