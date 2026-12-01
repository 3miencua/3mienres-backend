const mongoose = require("mongoose");
const TableConnection = require("./table-connection.model");
const Table = require("./table.model");
const AppError = require("../../core/errors/app-error");
const { emitEvent } = require("../../core/realtime/socket");

const POPULATE_FIELDS = "tableNumber capacity area";
const populated = (query) => query.populate("tableA", POPULATE_FIELDS).populate("tableB", POPULATE_FIELDS);

// Nhận cả _id lẫn số bàn ("B01")
async function findTableFlexible(identifier) {
  if (mongoose.Types.ObjectId.isValid(identifier)) {
    const byId = await Table.findById(identifier);
    if (byId) return byId;
  }
  return Table.findOne({ tableNumber: String(identifier).trim().toUpperCase() });
}

exports.list = () => populated(TableConnection.find());

exports.create = async ({ tableA, tableB, note }) => {
  const [a, b] = await Promise.all([findTableFlexible(tableA), findTableFlexible(tableB)]);
  if (!a || !b) throw AppError.of("TABLE_NOT_FOUND", "Một trong hai bàn không tồn tại trên hệ thống");
  if (a._id.equals(b._id)) throw AppError.of("BAD_REQUEST", "Không thể liên kết một bàn với chính nó");
  if (a.area && b.area && !a.area.equals(b.area)) {
    throw AppError.of("CONFLICT", "Hai bàn phải thuộc cùng một khu vực mới có thể ghép với nhau");
  }

  const exists = await TableConnection.exists({
    $or: [
      { tableA: a._id, tableB: b._id },
      { tableA: b._id, tableB: a._id },
    ],
  });
  if (exists) {
    throw AppError.of("DUPLICATE_VALUE", `Liên kết giữa hai bàn '${a.tableNumber}' và '${b.tableNumber}' đã tồn tại từ trước`);
  }

  const connection = await TableConnection.create({ tableA: a._id, tableB: b._id, note: note || "" });
  emitEvent("connections:changed");
  return { connection, tableA: a, tableB: b };
};

exports.update = async (id, { note }) => {
  const connection = await TableConnection.findById(id);
  if (!connection) throw AppError.of("NOT_FOUND", "Không tìm thấy liên kết ghép bàn này");
  if (note !== undefined) connection.note = note;
  await connection.save();

  emitEvent("connections:changed");
  return populated(TableConnection.findById(id));
};

exports.remove = async (id) => {
  const deleted = await TableConnection.findByIdAndDelete(id);
  if (!deleted) throw AppError.of("NOT_FOUND", "Không tìm thấy liên kết ghép bàn này để xóa");
  emitEvent("connections:changed");
};
