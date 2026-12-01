const service = require("../services/dashboard.service");
const { ok } = require("../utils/response");

exports.getStats = async (req, res) => {
  const { stats, filterRange } = await service.getStats(req.query);
  return ok(res, stats, { meta: { filterRange } });
};

// Tải file Excel: không dùng khuôn JSON, ghi thẳng workbook vào response
exports.exportReport = async (req, res) => {
  const { workbook, filename } = await service.buildExcelReport(req.query);
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  await workbook.xlsx.write(res);
  res.end();
};
