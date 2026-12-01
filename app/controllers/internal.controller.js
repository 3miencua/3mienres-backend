// Endpoint nội bộ cho cron bên ngoài (Vercel Cron) gọi định kỳ khi deploy serverless.
const { ok } = require("../utils/response");
const jobs = require("../jobs");

// POST /internal/tick: chạy một lượt mọi job, chỉ trả số lượng (không trả nguyên document)
exports.tick = async (req, res) => {
  const results = await jobs.runAll();
  const summary = Object.fromEntries(Object.entries(results).map(([name, r]) => [name, { count: r.count, error: r.error }]));
  return ok(res, summary);
};
