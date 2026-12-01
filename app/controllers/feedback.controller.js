const feedbackService = require("../services/feedback.service");
const { ok, created, paginated } = require("../utils/response");

exports.create = async (req, res) =>
  created(res, await feedbackService.create(req.user, req.body), {
    message:
      "Cảm ơn bạn đã gửi ý kiến phản hồi! Nhà hàng 3 Miền Cua sẽ ghi nhận và không ngừng nâng cao chất lượng dịch vụ.",
  });

exports.list = async (req, res) => {
  const { items, ...page } = await feedbackService.list(req.query);
  return paginated(res, items, page);
};

exports.updateStatus = async (req, res) =>
  ok(res, await feedbackService.updateStatus(req.params.id, req.user, req.body), { message: "Cập nhật trạng thái phản hồi thành công!" });

exports.remove = async (req, res) => {
  await feedbackService.remove(req.params.id);
  return ok(res, null, { message: "Đã xóa phản hồi thành công" });
};

exports.stats = async (req, res) => ok(res, await feedbackService.stats());
