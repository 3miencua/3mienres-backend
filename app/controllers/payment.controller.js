const paymentService = require("../services/payment.service");
const cardService = require("../services/saved-card.service");
const { ok, created, noContent } = require("../utils/response");

// --- Thanh toán cọc ---
exports.create = async (req, res) => {
  const { payment, created: isNew, replayed } = await paymentService.createDeposit({
    actor: req.user,
    idempotencyKey: req.get("Idempotency-Key"),
    body: req.body,
    ip: req.ip,
  });
  if (replayed) res.set("Idempotent-Replayed", "true");
  const data = paymentService.toPublic(payment);
  return isNew ? created(res, data) : ok(res, data);
};

exports.getById = async (req, res) => ok(res, await paymentService.getPublic(req.params.id));

// --- Thẻ đã lưu ---
exports.listCards = async (req, res) => ok(res, await cardService.listMine(req.user));

exports.startAddCard = async (req, res) => ok(res, { url: await cardService.startAdd(req.user, req.body.cardType, req.ip) });

exports.setDefaultCard = async (req, res) => ok(res, await cardService.setDefault(req.user, req.params.id));

exports.removeCard = async (req, res) => {
  await cardService.remove(req.user, req.params.id, req.ip);
  return noContent(res);
};
