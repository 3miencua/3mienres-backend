const tableService = require("../services/table.service");
const connectionService = require("../services/table-connection.service");
const { ok, created, paginated } = require("../utils/response");

// --- Bàn ---
exports.list = async (req, res) => {
  const { items, ...page } = await tableService.list(req.query);
  return paginated(res, items, page);
};

exports.getById = async (req, res) => ok(res, await tableService.getById(req.params.id));

exports.checkAvailability = async (req, res) => ok(res, await tableService.checkAvailability(req.query));

exports.create = async (req, res) =>
  created(res, await tableService.create(req.body), { message: "Tạo bàn ăn mới thành công" });

exports.update = async (req, res) =>
  ok(res, await tableService.update(req.params.id, req.body), { message: "Cập nhật bàn ăn thành công" });

exports.remove = async (req, res) => {
  await tableService.remove(req.params.id);
  return ok(res, null, { message: "Đã xóa bàn ăn thành công" });
};

// --- Liên kết ghép bàn ---
exports.listConnections = async (req, res) => ok(res, await connectionService.list());

exports.createConnection = async (req, res) => {
  const { connection, tableA, tableB } = await connectionService.create(req.body);
  return created(res, connection, {
    message: `Đã liên kết ghép bàn thành công giữa ${tableA.tableNumber} và ${tableB.tableNumber}`,
  });
};

exports.updateConnection = async (req, res) =>
  ok(res, await connectionService.update(req.params.id, req.body), { message: "Đã cập nhật ghi chú cặp bàn ghép thành công" });

exports.removeConnection = async (req, res) => {
  await connectionService.remove(req.params.id);
  return ok(res, null, { message: "Đã xóa liên kết ghép bàn thành công" });
};
