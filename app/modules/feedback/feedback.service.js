const Feedback = require("./feedback.model");
const AppError = require("../../core/errors/app-error");
const { emitEvent } = require("../../core/realtime/socket");
const { getPagination, buildSearchFilter } = require("../../utils/pagination");
const { escapeRegex } = require("../../utils/escapeRegex");

const populateFull = (query) => query.populate("user", "name email phone").populate("resolvedBy", "name role");

// Khách (có thể chưa đăng nhập) gửi góp ý
exports.create = async (actor, data) => {
  const feedback = await Feedback.create({
    user: actor ? actor._id : null,
    name: data.name,
    phone: data.phone,
    email: data.email || undefined,
    category: data.category || "SERVICE",
    rating: data.rating || 5,
    subject: data.subject || "Góp ý chất lượng dịch vụ",
    content: data.content,
    status: "PENDING",
  });
  emitEvent("feedback:new", { feedbackId: feedback._id, name: feedback.name });
  return feedback;
};

exports.list = async (query) => {
  const filter = {};
  if (query.status) filter.status = query.status;
  if (query.category) filter.category = query.category;
  Object.assign(filter, buildSearchFilter(query.search && escapeRegex(query.search), ["name", "phone", "email", "content", "subject"]));

  const { page, limit, skip } = getPagination(query);
  const [total, items] = await Promise.all([
    Feedback.countDocuments(filter),
    populateFull(Feedback.find(filter)).sort({ createdAt: -1 }).skip(skip).limit(limit),
  ]);
  return { items, page, limit, total };
};

exports.updateStatus = async (id, actor, { status, adminNote }) => {
  const feedback = await Feedback.findById(id);
  if (!feedback) throw AppError.of("NOT_FOUND", "Không tìm thấy phản hồi này");

  if (status) feedback.status = status;
  if (adminNote !== undefined) feedback.adminNote = adminNote;
  if (status === "RESOLVED") {
    feedback.resolvedAt = new Date();
    feedback.resolvedBy = actor ? actor._id : null;
  }
  await feedback.save();
  return populateFull(Feedback.findById(feedback._id));
};

exports.remove = async (id) => {
  const deleted = await Feedback.findByIdAndDelete(id);
  if (!deleted) throw AppError.of("NOT_FOUND", "Không tìm thấy phản hồi để xóa");
};

exports.stats = async () => {
  const rows = await Feedback.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]);
  const by = Object.fromEntries(rows.map((r) => [r._id, r.count]));
  return {
    total: rows.reduce((s, r) => s + r.count, 0),
    pending: by.PENDING || 0,
    reviewed: by.REVIEWED || 0,
    resolved: by.RESOLVED || 0,
  };
};
