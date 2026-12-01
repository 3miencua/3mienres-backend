// Thẻ đã lưu của khách (VNPay Token).
const mongoose = require("mongoose");
const SavedCard = require("./saved-card.model");
const AppError = require("../../core/errors/app-error");
const config = require("../../config");
const vnpayToken = require("../../integrations/vnpay/vnpay-token");

const MAX_CARDS = 5;

async function findMine(user, id, withToken = false) {
  if (!mongoose.isValidObjectId(id)) throw AppError.of("NOT_FOUND", "Không tìm thấy thẻ");
  const q = SavedCard.findOne({ _id: id, user: user._id, status: "ACTIVE" });
  const card = await (withToken ? q.select("+token") : q);
  if (!card) throw AppError.of("NOT_FOUND", "Không tìm thấy thẻ");
  return card;
}

/** { tokenEnabled, cards } */
exports.listMine = async (user) => {
  const cards = await SavedCard.find({ user: user._id, status: "ACTIVE" }).sort({ isDefault: -1, createdAt: -1 });
  return { tokenEnabled: Boolean(config.vnpay.tokenEnabled), cards: cards.map((c) => c.toPublic()) };
};

/** Trả URL VNPay để khách nhập thẻ cần lưu. */
exports.startAdd = async (user, cardType, ip) => {
  if (!config.vnpay.tokenEnabled) throw AppError.of("SERVICE_UNAVAILABLE", "Chức năng lưu thẻ chưa được bật");
  const count = await SavedCard.countDocuments({ user: user._id, status: "ACTIVE" });
  if (count >= MAX_CARDS) {
    throw AppError.of("PAYMENT_CARD_LIMIT", `Bạn chỉ lưu được tối đa ${MAX_CARDS} thẻ. Xóa bớt thẻ cũ rồi thử lại.`);
  }
  return vnpayToken.createTokenUrl(config.vnpay, {
    appUserId: user._id,
    txnRef: `T-${user._id}-${Date.now()}`,
    cardType: vnpayToken.CARD_TYPES[cardType === "INTERNATIONAL" ? "INTERNATIONAL" : "DOMESTIC"],
    ipAddr: ip,
  });
};

/**
 * VNPay báo kết quả lưu thẻ (đã qua trình duyệt khách). Trả mã kết quả cho trang hồ sơ:
 * "added" | "cancelled" | "invalid" | "failed".
 */
exports.saveFromCallback = async (query) => {
  if (!vnpayToken.verify(config.vnpay, query)) return "invalid";
  if (query.vnp_response_code !== "00") return "cancelled";
  const userId = String(query.vnp_app_user_id || "");
  if (!mongoose.isValidObjectId(userId)) return "invalid";
  const card = vnpayToken.readCard(query);
  if (!card.token) return "failed";
  await SavedCard.upsertFromGateway(userId, card);
  return "added";
};

exports.setDefault = async (user, id) => {
  const card = await findMine(user, id);
  await SavedCard.updateMany({ user: user._id, isDefault: true }, { isDefault: false });
  card.isDefault = true;
  await card.save();
  return card.toPublic();
};

/** Xóa phía mình ngay, báo VNPay hủy token (không chờ). */
exports.remove = async (user, id, ip) => {
  const card = await findMine(user, id, true);
  const token = card.token;
  const wasDefault = card.isDefault;
  card.status = "REMOVED";
  card.token = `removed:${card._id}`; // giữ unique index, token thật không còn trong DB
  card.isDefault = false;
  await card.save();

  if (wasDefault) {
    const nextCard = await SavedCard.findOne({ user: user._id, status: "ACTIVE" }).sort({ createdAt: -1 });
    if (nextCard) {
      nextCard.isDefault = true;
      await nextCard.save();
    }
  }
  vnpayToken
    .removeToken(config.vnpay, { appUserId: user._id, token, txnRef: `R-${card._id}-${Date.now()}`, ipAddr: ip })
    .catch(() => {});
};
