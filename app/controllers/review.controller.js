const reviewService = require("../services/review.service");
const { ok, created, paginated } = require("../utils/response");

exports.upsert = async (req, res) =>
  created(res, await reviewService.upsert(req.user._id, req.body), { message: "Cảm ơn bạn đã gửi đánh giá cho món ăn!" });

exports.listByDish = async (req, res) => ok(res, await reviewService.listByDish(req.params.dishId));

exports.list = async (req, res) => {
  const { items, ...page } = await reviewService.list(req.query);
  return paginated(res, items, page);
};

exports.reply = async (req, res) =>
  ok(res, await reviewService.reply(req.params.id, req.user, req.body.replyComment), { message: "Đã gửi phản hồi đánh giá thành công!" });

exports.setStatus = async (req, res) => {
  const review = await reviewService.setStatus(req.params.id, req.body.status);
  return ok(res, review, {
    message: `Đã chuyển trạng thái đánh giá sang ${review.status === "VISIBLE" ? "HIỂN THỊ" : "ẨN"}`,
  });
};

exports.remove = async (req, res) => {
  await reviewService.remove(req.params.id);
  return ok(res, null, { message: "Đã xóa đánh giá thành công" });
};

exports.stats = async (req, res) => ok(res, await reviewService.stats());
