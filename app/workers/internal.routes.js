// Endpoint nội bộ cho cron bên ngoài gọi định kỳ: POST /internal/tick (Authorization: Bearer <CRON_SECRET>)
const express = require("express");
const cronSecret = require("../core/middlewares/cron-secret");
const { ok } = require("../core/http/response");
const workers = require("./index");

const router = express.Router();

router.post("/tick", cronSecret, async (req, res) => {
  const results = await workers.runAll();
  // Chỉ trả số lượng, không trả nguyên document
  const summary = Object.fromEntries(Object.entries(results).map(([name, r]) => [name, { count: r.count, error: r.error }]));
  return ok(res, summary);
});

module.exports = router;
