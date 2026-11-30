// Phương thức thanh toán đã lưu của khách (thẻ VNPay Token)
const mongoose = require("mongoose");
const SavedCard = require("../models/saved-card.model");
const AppError = require("../app-error");
const config = require("../config");
const vnpayToken = require("../utils/vnpay-token");

const frontendUrl = config.frontendUrl || "http://localhost:5173";
const MAX_CARDS = 5;

// GET /api/payment-methods
exports.listMine = async (req, res, next) => {
  try {
    const cards = await SavedCard.find({ user: req.user._id, status: "ACTIVE" }).sort({ isDefault: -1, createdAt: -1 });
    res.status(200).json({
      status: "success",
      tokenEnabled: Boolean(config.vnpay.tokenEnabled),
      cards: cards.map((c) => c.toPublic()),
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/payment-methods/vnpay  { cardType: "DOMESTIC" | "INTERNATIONAL" } → { url } để chuyển sang VNPay nhập thẻ
exports.startAddCard = async (req, res, next) => {
  try {
    if (!config.vnpay.tokenEnabled) return next(new AppError("Chức năng lưu thẻ chưa được bật", 503));
    const cardType = req.body.cardType === "INTERNATIONAL" ? "INTERNATIONAL" : "DOMESTIC";
    const count = await SavedCard.countDocuments({ user: req.user._id, status: "ACTIVE" });
    if (count >= MAX_CARDS) return next(new AppError(`Bạn chỉ lưu được tối đa ${MAX_CARDS} thẻ. Xóa bớt thẻ cũ rồi thử lại.`, 409));

    const url = vnpayToken.createTokenUrl(config.vnpay, {
      appUserId: req.user._id,
      txnRef: `T-${req.user._id}-${Date.now()}`,
      cardType: vnpayToken.CARD_TYPES[cardType],
      ipAddr: req.ip,
    });
    res.status(200).json({ status: "success", url });
  } catch (error) {
    next(error);
  }
};

// GET /api/payment-methods/vnpay/callback — VNPay đưa trình duyệt về sau khi khách lưu thẻ
exports.addCardCallback = async (req, res) => {
  const back = (result) => res.redirect(`${frontendUrl}/ho-so?tab=payment&card=${result}`);
  try {
    const q = { ...req.query };
    if (!vnpayToken.verify(config.vnpay, q)) return back("invalid");
    if (q.vnp_response_code !== "00") return back("cancelled");
    const userId = String(q.vnp_app_user_id || "");
    if (!mongoose.isValidObjectId(userId)) return back("invalid");
    const card = vnpayToken.readCard(q);
    if (!card.token) return back("failed");
    await SavedCard.upsertFromGateway(userId, card);
    return back("added");
  } catch (error) {
    return back("failed");
  }
};

// PATCH /api/payment-methods/:id/default
exports.setDefault = async (req, res, next) => {
  try {
    const card = await findMine(req);
    await SavedCard.updateMany({ user: req.user._id, isDefault: true }, { isDefault: false });
    card.isDefault = true;
    await card.save();
    res.status(200).json({ status: "success", card: card.toPublic() });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/payment-methods/:id — xóa phía mình ngay, báo VNPay hủy token nếu đã cấu hình
exports.remove = async (req, res, next) => {
  try {
    const card = await findMine(req, true);
    const token = card.token;
    card.status = "REMOVED";
    card.token = `removed:${card._id}`; // giữ unique index, token thật không còn trong DB
    const wasDefault = card.isDefault;
    card.isDefault = false;
    await card.save();

    if (wasDefault) {
      const next1 = await SavedCard.findOne({ user: req.user._id, status: "ACTIVE" }).sort({ createdAt: -1 });
      if (next1) {
        next1.isDefault = true;
        await next1.save();
      }
    }
    vnpayToken
      .removeToken(config.vnpay, { appUserId: req.user._id, token, txnRef: `R-${card._id}-${Date.now()}`, ipAddr: req.ip })
      .catch(() => {});
    res.status(200).json({ status: "success" });
  } catch (error) {
    next(error);
  }
};

async function findMine(req, withToken = false) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new AppError("Không tìm thấy thẻ", 404);
  const q = SavedCard.findOne({ _id: req.params.id, user: req.user._id, status: "ACTIVE" });
  const card = await (withToken ? q.select("+token") : q);
  if (!card) throw new AppError("Không tìm thấy thẻ", 404);
  return card;
}
