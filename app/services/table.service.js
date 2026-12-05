const Table = require("../models/table.model");
const TableConnection = require("../models/table-connection.model");
const Area = require("../models/area.model");
const Reservation = require("../models/reservation.model");
const tableEngine = require("./table-engine");
const seatingPolicy = require("./seating-policy");
const AppError = require("../errors/app-error");
const { emitEvent } = require("../realtime/socket");
const { escapeRegex } = require("../utils/escapeRegex");
const { getPagination } = require("../utils/pagination");

const MIN = 60000;

const assertArea = async (areaId) => {
  if (!(await Area.exists({ _id: areaId }))) throw AppError.of("NOT_FOUND", "Khu vực được chọn không tồn tại trên hệ thống");
};

const findOrFail = async (id) => {
  const table = await Table.findById(id);
  if (!table) throw AppError.of("TABLE_NOT_FOUND");
  return table;
};

// Lịch đặt CONFIRMED gần nhất của từng bàn trong cửa sổ [now-15', now+45']
async function upcomingReservationByTable(now = new Date()) {
  const reservations = await Reservation.find({
    status: "CONFIRMED",
    startAt: { $gte: new Date(now.getTime() - 15 * MIN), $lte: new Date(now.getTime() + 45 * MIN) },
  }).select("reservationCode customerName customerPhone guestsCount startAt endAt tables");

  const map = new Map();
  for (const r of reservations) {
    for (const tableId of r.tables || []) {
      const key = tableId.toString();
      if (map.has(key) && map.get(key).startAt <= r.startAt) continue;
      map.set(key, {
        reservationId: r._id,
        reservationCode: r.reservationCode,
        customerName: r.customerName,
        customerPhone: r.customerPhone,
        guestsCount: r.guestsCount,
        startAt: r.startAt,
        endAt: r.endAt,
      });
    }
  }
  return map;
}

exports.list = async (query) => {
  const filter = { isActive: true };
  if (query.area) filter.area = query.area;
  if (query.status) filter.status = query.status;
  if (query.search) filter.tableNumber = { $regex: escapeRegex(query.search.trim()), $options: "i" };

  const { page, limit, skip } = getPagination(query);
  const [total, tables, upcoming] = await Promise.all([
    Table.countDocuments(filter),
    Table.find(filter).populate("area", "name description").sort({ tableNumber: 1 }).skip(skip).limit(limit),
    upcomingReservationByTable(),
  ]);

  const items = tables.map((t) => {
    const doc = t.toObject();
    const next = upcoming.get(t._id.toString());
    if (next) doc.upcomingReservation = next;
    return doc;
  });
  return { items, page, limit, total };
};

exports.getById = async (id) => {
  const table = await Table.findById(id).populate("area", "name description");
  if (!table) throw AppError.of("TABLE_NOT_FOUND");

  const connections = await TableConnection.find({ $or: [{ tableA: table._id }, { tableB: table._id }] })
    .populate("tableA", "tableNumber capacity")
    .populate("tableB", "tableNumber capacity");
  const adjacentTables = connections.map((c) => (c.tableA._id.equals(table._id) ? c.tableB : c.tableA));

  return { table, adjacentTables };
};

// Bàn trống trong khung giờ + gợi ý cụm bàn ghép khi không có bàn đơn đủ chỗ
exports.checkAvailability = async ({ startAt, endAt, guestsCount }) => {
  const [occupied, seating, tables] = await Promise.all([
    tableEngine.getOccupiedTableIds(startAt, endAt),
    seatingPolicy.loadSeatingPolicy(),
    Table.find({ isActive: true, status: { $ne: "MAINTENANCE" } }).populate("area", "name"),
  ]);

  const rawAvailable = tables.filter((t) => !occupied.has(t._id.toString()));
  const { bookable: availableTables, held } = seatingPolicy.holdSpareTables(rawAvailable, tables, startAt, seating);
  const heldTableIds = held.map((t) => t._id.toString());

  const singleMatches = availableTables.filter((t) => t.capacity >= guestsCount);
  const suggestedCombinations =
    singleMatches.length === 0 || guestsCount > 10 ? await tableEngine.findCombinations(availableTables, guestsCount) : [];

  return {
    query: { startAt, endAt, guestsCount },
    totalAvailableCount: availableTables.length,
    occupiedTableIds: [...new Set([...occupied, ...heldTableIds])],
    heldTableIds,
    availableTables,
    singleMatches,
    suggestedCombinations,
  };
};

exports.create = async ({ tableNumber, capacity, area }) => {
  if (await Table.exists({ tableNumber })) throw AppError.of("DUPLICATE_VALUE", `Bàn '${tableNumber}' đã tồn tại trên hệ thống`);
  await assertArea(area);

  const table = await Table.create({ tableNumber, capacity, area, status: "AVAILABLE", isActive: true });
  emitEvent("tables:changed");
  return table;
};

exports.update = async (id, { tableNumber, area, ...rest }) => {
  const table = await findOrFail(id);

  if (tableNumber && tableNumber !== table.tableNumber) {
    if (await Table.exists({ tableNumber, _id: { $ne: id } })) {
      throw AppError.of("DUPLICATE_VALUE", `Số bàn '${tableNumber}' đã được sử dụng`);
    }
    table.tableNumber = tableNumber;
  }
  if (area) {
    await assertArea(area);
    table.area = area;
  }
  Object.assign(table, rest);
  await table.save();

  emitEvent("tables:changed");
  return table;
};

exports.remove = async (id) => {
  const table = await findOrFail(id);
  if (table.status === "OCCUPIED") throw AppError.of("TABLE_OCCUPIED", "Bàn đang có khách ngồi dùng bữa, không thể xóa!");

  // Dọn luôn các liên kết ghép bàn dính tới bàn này
  await TableConnection.deleteMany({ $or: [{ tableA: id }, { tableB: id }] });
  await table.deleteOne();

  emitEvent("tables:changed");
  emitEvent("connections:changed");
};
