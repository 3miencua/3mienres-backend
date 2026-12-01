// Xếp bàn cho đơn đặt bàn: tính giờ kết thúc, tìm bàn trống, tự chọn bàn / kiểm tra bàn chỉ định.
// Dùng chung cho luồng khách đặt online và luồng quản lý (hotline, dời lịch, duyệt dời lịch).
const Table = require("../table/table.model");
const Reservation = require("./reservation.model");
const tableEngine = require("../table/table-engine");
const seatingPolicy = require("./seating-policy");
const AppError = require("../../core/errors/app-error");

const MIN = 60000;
const ACTIVE_STATUSES = ["PENDING", "CONFIRMED", "ARRIVED"];

// Thời lượng ngồi theo số khách + khung giờ (§9.8 lớp 1)
exports.endTimeFor = async (guests, startAt, overrideMinutes) => {
  const minutes = overrideMinutes || seatingPolicy.durationFor(guests, startAt, await seatingPolicy.loadSeatingPolicy());
  return { endAt: new Date(startAt.getTime() + minutes * MIN), durationMinutes: minutes };
};

// Bàn đang hoạt động, tách thành trống / bận trong khung giờ
exports.tablesInWindow = async (startAt, endAt, { excludeReservationId = null, leadBufferMinutes = 0, populateArea = false } = {}) => {
  const occupied = await tableEngine.getOccupiedTableIds(startAt, endAt, excludeReservationId, { leadBufferMinutes });
  let query = Table.find({ isActive: { $ne: false }, status: { $ne: "MAINTENANCE" } });
  if (populateArea) query = query.populate("area", "name");
  const all = await query;
  return {
    all,
    occupied,
    available: all.filter((t) => !occupied.has(t._id.toString())),
    busy: all.filter((t) => occupied.has(t._id.toString())),
  };
};

// Gợi ý: bàn đơn vừa đủ chỗ nhỏ nhất, sau đó các cụm bàn ghép nhỏ nhất
exports.suggest = async (availableTables, guests, { combineFrom = Infinity } = {}) => {
  const singleMatches = availableTables.filter((t) => t.capacity >= guests).sort((a, b) => a.capacity - b.capacity);
  let combinations = [];
  if (singleMatches.length === 0 || guests >= combineFrom) {
    combinations = await tableEngine.findCombinations(availableTables, guests);
    combinations.sort((a, b) => a.totalCapacity - b.totalCapacity);
  }
  return { singleMatches, combinations };
};

// Tự chọn bàn; trả { tables: [], isCombined } — tables rỗng nghĩa là hết chỗ
exports.autoPick = async (availableTables, guests) => {
  const { singleMatches, combinations } = await exports.suggest(availableTables, guests);
  if (singleMatches.length > 0) return { tables: [singleMatches[0]._id], isCombined: false };
  if (combinations.length > 0) return { tables: combinations[0].tables.map((t) => t._id), isCombined: true };
  return { tables: [], isCombined: false };
};

// Bàn chỉ định (quản lý chọn) phải trống và kề nhau nếu ghép
exports.assertPickedTables = async (tableIds, occupied) => {
  for (const id of tableIds) {
    if (occupied.has(String(id))) {
      const table = await Table.findById(id).select("tableNumber");
      throw AppError.of(
        "RESERVATION_TABLE_UNAVAILABLE",
        `Bàn ${table ? table.tableNumber : id} đã có khách sử dụng hoặc đặt trước trong khung giờ này. Vui lòng chọn bàn khác!`,
      );
    }
  }
  await exports.assertAdjacent(tableIds);
};

exports.assertAdjacent = async (tableIds) => {
  if (tableIds.length <= 1) return;
  const { isValid } = await tableEngine.validateMergeableTables(tableIds);
  if (!isValid) throw AppError.of("RESERVATION_TABLES_NOT_ADJACENT", "Các bàn đã chọn không nằm cạnh nhau hoặc không cùng khu vực. Vui lòng chọn bàn kề nhau!");
};

// Kiểm tra lần cuối ngay trước khi lưu: có đơn khác vừa chiếm cùng bàn không
exports.assertNoConflict = async (tables, startAt, endAt, excludeReservationId = null) => {
  const filter = {
    status: { $in: ACTIVE_STATUSES },
    tables: { $in: tables },
    ...tableEngine.overlapWithCleanup(startAt, endAt, await tableEngine.loadTiming()),
  };
  if (excludeReservationId) filter._id = { $ne: excludeReservationId };
  if (await Reservation.exists(filter)) {
    throw AppError.of("RESERVATION_TABLE_UNAVAILABLE", "Bàn vừa được khách khác đặt trước một khoảnh khắc. Vui lòng chọn lại khung giờ hoặc bàn khác!");
  }
};
