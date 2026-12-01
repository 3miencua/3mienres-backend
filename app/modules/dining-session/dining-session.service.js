// Phiên dùng bữa: check-in, walk-in, đổi/ghép bàn, gộp phiên, cảnh báo ngồi lố, gia hạn.
const DiningSession = require("./dining-session.model");
const Reservation = require("../reservation/reservation.model");
const Table = require("../table/table.model");
const Order = require("../order/order.model");
const User = require("../user/user.model");
const tableEngine = require("../table/table-engine");
const seatingPolicy = require("../reservation/seating-policy");
const auditService = require("../audit/audit.service");
const AppError = require("../../core/errors/app-error");
const { emitEvent } = require("../../core/realtime/socket");
const { generateUniqueCode } = require("../../utils/code-generator");

const MIN = 60000;
const appendNote = (current, note) => (current ? `${current} | ${note}` : note);
const ids = (list) => (list || []).map((t) => t.toString());

const populated = (id, reservationFields = "reservationCode startAt endAt") =>
  DiningSession.findById(id).populate("tables", "tableNumber capacity area").populate("reservation", reservationFields);

const findOrFail = async (id) => {
  const session = await DiningSession.findById(id);
  if (!session) throw AppError.of("SESSION_NOT_FOUND");
  return session;
};

const findActiveOrFail = async (id, message) => {
  const session = await findOrFail(id);
  if (session.status !== "ACTIVE") throw AppError.of("CONFLICT", message);
  return session;
};

async function findCheckInableReservation(id) {
  const reservation = await Reservation.findById(id);
  if (!reservation) throw AppError.of("RESERVATION_NOT_FOUND");
  if (["CANCELLED", "COMPLETED", "ARRIVED"].includes(reservation.status)) {
    throw AppError.of("RESERVATION_INVALID_STATUS", `Đơn đặt bàn đang ở trạng thái '${reservation.status}', không thể Check-in!`);
  }
  return reservation;
}

async function assertAdjacent(tableIds, message) {
  if (tableIds.length <= 1) return;
  const { isValid } = await tableEngine.validateMergeableTables(tableIds);
  if (!isValid) throw AppError.of("RESERVATION_TABLES_NOT_ADJACENT", message);
}

// Kiểm tra bàn tồn tại và chưa có khách (bỏ qua các bàn trong `skip`)
async function assertTablesFree(tableIds, { skip = [], rejectMaintenance = false } = {}) {
  let capacity = 0;
  for (const id of tableIds) {
    if (skip.includes(String(id))) continue;
    const table = await Table.findById(id);
    if (!table) throw AppError.of("TABLE_NOT_FOUND", `Bàn với ID '${id}' không tồn tại`);
    if (table.status === "OCCUPIED") throw AppError.of("TABLE_OCCUPIED", `Bàn '${table.tableNumber}' hiện đang có khách khác ngồi ăn!`);
    if (rejectMaintenance && table.status === "MAINTENANCE") {
      throw AppError.of("CONFLICT", `Bàn '${table.tableNumber}' đang trong quá trình bảo trì!`);
    }
    capacity += table.capacity || 0;
  }
  return capacity;
}

// Chiếm bàn nguyên tử: chỉ thành công khi chiếm được đủ tất cả, không thì trả lại
async function claimTables(tableIds, fromStatuses = ["AVAILABLE"]) {
  const result = await Table.updateMany({ _id: { $in: tableIds }, status: { $in: fromStatuses } }, { status: "OCCUPIED" });
  if (result.modifiedCount !== tableIds.length) {
    await Table.updateMany({ _id: { $in: tableIds }, status: "OCCUPIED" }, { status: "AVAILABLE" });
    throw AppError.of("TABLE_OCCUPIED", "Một số bàn vừa bị chiếm hoặc đang phục vụ khách khác. Vui lòng chọn lại bàn!");
  }
}

const releaseTables = (tableIds) =>
  tableIds.length > 0 ? Table.updateMany({ _id: { $in: tableIds } }, { status: "AVAILABLE" }) : null;

// Chuyển món đặt trước của đơn thành một đợt gọi món của phiên
async function createPreOrder(actor, sessionId, reservation, { itemNote, orderNote }) {
  if (!reservation.preOrderDishes || reservation.preOrderDishes.length === 0) return;
  let subtotal = 0;
  const items = reservation.preOrderDishes.map((item) => {
    subtotal += item.priceAtBooking * item.quantity;
    return { dish: item.dish, quantity: item.quantity, price: item.priceAtBooking, notes: itemNote };
  });
  await Order.create({
    orderCode: await generateUniqueCode(Order, "ORD", "orderCode"),
    diningSession: sessionId,
    items,
    subtotal,
    status: "PENDING",
    orderedBy: actor ? actor._id : null,
    notes: orderNote,
  });
}

// Khách đến lệch giờ hẹn quá 30 phút (hoặc khác ngày) thì cập nhật giờ thực tế vào đơn
function syncArrivalTime(reservation, now, label) {
  const duration =
    reservation.endAt && reservation.startAt
      ? Math.max(new Date(reservation.endAt) - new Date(reservation.startAt), 60 * MIN)
      : 120 * MIN;
  const start = new Date(reservation.startAt);
  if (now.toDateString() !== start.toDateString() || Math.abs((now - start) / MIN) > 30) {
    reservation.notes = appendNote(
      reservation.notes,
      `${label} (Dời lịch từ ${start.toLocaleString("vi-VN")} sang ${now.toLocaleString("vi-VN")})`,
    );
    reservation.startAt = now;
    reservation.endAt = new Date(now.getTime() + duration);
  }
  return new Date(now.getTime() + duration);
}

const emitAll = (...events) => events.forEach((e) => emitEvent(e));

/** Check-in cho khách đã đặt bàn. */
exports.checkIn = async (actor, { reservationId, actualGuestsCount, tableIds = [] }) => {
  const reservation = await findCheckInableReservation(reservationId);
  const tables = tableIds.length > 0 ? tableIds : ids(reservation.tables);
  if (tables.length === 0) throw AppError.of("BAD_REQUEST", "Vui lòng gán ít nhất 1 bàn cho lượt dùng bữa này");

  await assertTablesFree(tables);
  await assertAdjacent(tables, "Các bàn check-in không nằm cạnh nhau nên không thể ghép. Vui lòng chọn bàn kề nhau.");
  await claimTables(tables, ["AVAILABLE", "RESERVED"]);

  const now = new Date();
  const expectedEndTime = syncArrivalTime(reservation, now, "Khách đến sớm trực tiếp");
  const session = await DiningSession.create({
    sessionCode: await generateUniqueCode(DiningSession, "SES", "sessionCode"),
    type: "RESERVATION",
    reservation: reservation._id,
    customer: reservation.user || null,
    customerName: reservation.customerName,
    customerPhone: reservation.customerPhone,
    actualGuestsCount: actualGuestsCount || reservation.guestsCount,
    tables,
    checkInTime: now,
    expectedEndTime,
    status: "ACTIVE",
    servedBy: actor._id,
  });

  reservation.status = "ARRIVED";
  reservation.tables = tables;
  await reservation.save();

  await createPreOrder(actor, session._id, reservation, {
    itemNote: "Món đặt trước (Pre-order)",
    orderNote: "Tự động tạo từ món Pre-order của đơn đặt bàn",
  });

  emitAll("sessions:changed", "tables:changed", "reservations:changed", "orders:changed");
  auditService.log(actor, "CHECK_IN", "DiningSession", session._id, {
    sessionCode: session.sessionCode,
    reservationCode: reservation.reservationCode,
  });
  return populated(session._id);
};

/** Check-in đơn đặt bàn và ghép vào bàn người quen đang ngồi. */
exports.checkInMerge = async (actor, { reservationId, targetSessionId, actualGuestsCount, keepReservationTables }) => {
  const reservation = await findCheckInableReservation(reservationId);
  const target = await findActiveOrFail(targetSessionId, "Bàn người quen đã kết thúc hoặc không còn hoạt động để gộp!");

  const additionalGuests = actualGuestsCount || reservation.guestsCount;
  const reservationTables = ids(reservation.tables);

  if (keepReservationTables && reservationTables.length > 0) {
    // Kê thêm bàn đã đặt cạnh bàn người quen
    const combined = Array.from(new Set([...ids(target.tables), ...reservationTables]));
    await assertAdjacent(
      combined,
      "Bàn đã đặt và bàn người quen không nằm cạnh nhau hoặc khác khu vực trong sơ đồ nhà hàng nên không thể kê ghép bàn vật lý. Vui lòng chọn phương án 'Sang ngồi chung bàn' để giải phóng bàn cũ.",
    );
    target.tables = combined;
    await Table.updateMany({ _id: { $in: reservationTables } }, { status: "OCCUPIED" });
  } else {
    // Sang ngồi chung: giải phóng bàn đã đặt
    await releaseTables(reservationTables);
  }

  await createPreOrder(actor, target._id, reservation, {
    itemNote: `Món đặt trước của khách ${reservation.customerName} (ghép bàn)`,
    orderNote: `Tự động gộp từ món Pre-order của đơn đặt ${reservation.reservationCode} (${reservation.customerName})`,
  });

  target.actualGuestsCount = (target.actualGuestsCount || 0) + additionalGuests;
  target.notes = appendNote(
    target.notes,
    `Đã ghép khách ${reservation.customerName} (+${additionalGuests} người, đơn ${reservation.reservationCode})`,
  );
  await target.save();

  syncArrivalTime(reservation, new Date(), "Khách đến sớm ghép bàn");
  reservation.status = "ARRIVED";
  reservation.notes = appendNote(reservation.notes, `Đã check-in ghép vào bàn người quen ${target.sessionCode}`);
  await reservation.save();

  emitAll("sessions:changed", "tables:changed", "reservations:changed", "orders:changed");
  auditService.log(actor, "CHECK_IN_MERGE", "DiningSession", target._id, {
    sessionCode: target.sessionCode,
    reservationCode: reservation.reservationCode,
    customerName: reservation.customerName,
    additionalGuests,
  });
  return { session: await populated(target._id), customerName: reservation.customerName };
};

/** Khách vãng lai (walk-in). Trả { session, capacity }. */
exports.walkIn = async (actor, { customerName, customerPhone, guestsCount, tableIds, notes, customerId }) => {
  const capacity = await assertTablesFree(tableIds, { rejectMaintenance: true });
  await assertAdjacent(tableIds, "Các bàn được chọn không nằm kề nhau trong sơ đồ. Vui lòng chọn các bàn liền kề để ghép.");

  // Gắn tài khoản thành viên (theo id hoặc SĐT) để tích lũy chi tiêu
  let customer = null;
  if (customerId) {
    const user = await User.findById(customerId);
    if (user && user.role === "customer") customer = user._id;
  } else if (customerPhone) {
    const user = await User.findOne({ phone: customerPhone, role: "customer" });
    if (user) customer = user._id;
  }

  await claimTables(tableIds);

  // §9.8 lớp 1: thời lượng theo số khách + khung giờ
  const now = new Date();
  const durationMinutes = seatingPolicy.durationFor(guestsCount, now, await seatingPolicy.loadSeatingPolicy());
  const session = await DiningSession.create({
    sessionCode: await generateUniqueCode(DiningSession, "SES", "sessionCode"),
    type: "WALK_IN",
    reservation: null,
    customer,
    customerName,
    customerPhone: customerPhone || "",
    actualGuestsCount: guestsCount,
    tables: tableIds,
    checkInTime: now,
    expectedEndTime: new Date(now.getTime() + durationMinutes * MIN),
    status: "ACTIVE",
    servedBy: actor._id,
    notes: notes || "",
  });

  emitAll("sessions:changed", "tables:changed");
  auditService.log(actor, "WALK_IN", "DiningSession", session._id, {
    sessionCode: session.sessionCode,
    customerName,
    guests: guestsCount,
    tablesCount: tableIds.length,
  });
  return { session: await DiningSession.findById(session._id).populate("tables", "tableNumber capacity area"), capacity };
};

/** Các bàn đang có khách, kèm cờ quá giờ và số phút đã ngồi. */
exports.listActive = async () => {
  const sessions = await DiningSession.find({ status: "ACTIVE" })
    .populate("tables", "tableNumber capacity area")
    .populate("reservation", "reservationCode startAt endAt")
    .sort({ checkInTime: -1 });

  const now = new Date();
  return sessions.map((s) => {
    const doc = s.toObject();
    doc.tables = (doc.tables || []).filter(Boolean);
    doc.isOverTime = s.expectedEndTime ? now > new Date(s.expectedEndTime) : false;
    doc.elapsedMinutes = s.checkInTime ? Math.max(0, Math.floor((now - new Date(s.checkInTime)) / MIN)) : 0;
    return doc;
  });
};

exports.getById = async (id) => {
  const session = await populated(id, "reservationCode depositAmount");
  if (!session) throw AppError.of("SESSION_NOT_FOUND");
  return session;
};

/** Đổi bàn hoặc ghép thêm bàn cho khách đang ngồi. */
exports.changeTables = async (id, { newTableIds, reason }) => {
  const session = await findActiveOrFail(id, "Lượt dùng bữa này đã kết thúc, không thể đổi bàn");
  const oldIds = ids(session.tables);
  const newIds = newTableIds.map(String);

  await assertTablesFree(newIds, { skip: oldIds });

  const kept = oldIds.filter((t) => newIds.includes(t));
  const added = newIds.filter((t) => !oldIds.includes(t));
  if (kept.length > 0 && added.length > 0) {
    // Ghép thêm: cả cụm phải liên thông
    await assertAdjacent([...kept, ...added], "Bàn thêm vào phải nằm cạnh bàn khách đang ngồi để ghép được.");
  } else if (kept.length === 0) {
    await assertAdjacent(added, "Các bàn mới không nằm cạnh nhau nên không thể ghép.");
  }

  if (added.length > 0) await claimTables(added);
  await releaseTables(oldIds.filter((t) => !newIds.includes(t)));

  session.tables = newIds;
  if (reason) session.notes = appendNote(session.notes, `Đổi bàn: ${reason}`);
  await session.save();

  emitAll("sessions:changed", "tables:changed");
  return DiningSession.findById(session._id).populate("tables", "tableNumber capacity area");
};

/** Gộp phiên nguồn vào phiên đích (một hóa đơn). Trả { session, source }. */
exports.merge = async (actor, targetId, { sourceSessionId, keepSourceTable = true }) => {
  if (String(targetId) === String(sourceSessionId)) throw AppError.of("BAD_REQUEST", "Không thể tự gộp bàn vào chính nó!");

  const [target, source] = await Promise.all([DiningSession.findById(targetId), DiningSession.findById(sourceSessionId)]);
  if (!target || !source) throw AppError.of("SESSION_NOT_FOUND", "Không tìm thấy một trong hai lượt dùng bữa cần gộp");
  if (target.status !== "ACTIVE" || source.status !== "ACTIVE") {
    throw AppError.of("CONFLICT", "Cả 2 bàn phải đang ở trạng thái hoạt động (ACTIVE) mới có thể gộp bàn!");
  }

  const sourceTables = ids(source.tables);
  const targetTables = ids(target.tables);
  if (keepSourceTable) {
    const combined = Array.from(new Set([...targetTables, ...sourceTables]));
    // Kiểm tra trước khi chuyển đơn gọi món để không để lại dữ liệu nửa vời
    await assertAdjacent(
      combined,
      "Hai bàn này không nằm cạnh nhau hoặc khác khu vực trong sơ đồ nhà hàng nên không thể kê ghép bàn vật lý. Nếu khách bàn phụ chuyển sang ngồi chung bàn chính, vui lòng chọn phương án 'Khách sang ngồi chung bàn chính' để giải phóng bàn phụ.",
    );
    target.tables = combined;
    await Table.updateMany({ _id: { $in: combined } }, { status: "OCCUPIED" });
  } else {
    await releaseTables(sourceTables.filter((t) => !targetTables.includes(t)));
  }

  const moved = await Order.updateMany({ diningSession: source._id }, { diningSession: target._id });

  target.actualGuestsCount = (target.actualGuestsCount || 1) + (source.actualGuestsCount || 1);
  target.notes = appendNote(target.notes, `Đã gộp từ bàn ${source.sessionCode} (${source.customerName || "Khách vãng lai"})`);
  await target.save();

  source.status = "COMPLETED";
  source.notes = appendNote(source.notes, `Đã gộp vào bàn ${target.sessionCode} (${target.customerName || "Khách vãng lai"})`);
  await source.save();

  emitAll("sessions:changed", "tables:changed", "orders:changed");
  auditService.log(actor, "MERGE_SESSION", "DiningSession", target._id, {
    targetCode: target.sessionCode,
    sourceCode: source.sessionCode,
    movedOrdersCount: moved.modifiedCount,
  });
  return { session: await DiningSession.findById(target._id).populate("tables", "tableNumber capacity area"), source, target };
};

// ---------------------------------------------------------------------------
// §9.8 lớp 3: cảnh báo sớm bàn sắp hết giờ / ngồi lố và gia hạn có kiểm tra xung đột
// ---------------------------------------------------------------------------

// Đơn kế tiếp (PENDING/CONFIRMED) trên các bàn của phiên, trong khoảng [from, until]
const findNextReservations = (tableIds, from, until) =>
  Reservation.find({ status: { $in: ["PENDING", "CONFIRMED"] }, tables: { $in: tableIds }, startAt: { $gte: from, $lte: until } })
    .sort({ startAt: 1 })
    .select("reservationCode customerName customerPhone guestsCount startAt endAt tables");

// Bàn thay thế cho đơn kế tiếp để khách đang ngồi không phải đứng dậy
async function alternativesFor(reservation, sessionTableIds) {
  const occupied = await tableEngine.getOccupiedTableIds(reservation.startAt, reservation.endAt, reservation._id);
  const allTables = await Table.find({ isActive: { $ne: false }, status: { $ne: "MAINTENANCE" } }).select("tableNumber capacity area");
  const sessionIds = sessionTableIds.map(String);
  const firstTable = allTables.find((t) => sessionIds.includes(t._id.toString()));
  return seatingPolicy
    .suggestAlternativeTables(allTables, occupied, {
      guests: reservation.guestsCount,
      preferArea: firstTable ? firstTable.area : null,
      excludeIds: sessionTableIds,
    })
    .map((t) => ({ _id: t._id, tableNumber: t.tableNumber, capacity: t.capacity, area: t.area }));
}

exports.overrunAlerts = async () => {
  const now = new Date();
  const [policy, timing] = await Promise.all([seatingPolicy.loadSeatingPolicy(), tableEngine.loadTiming()]);
  const sessions = await DiningSession.find({ status: "ACTIVE" }).populate("tables", "tableNumber capacity area");
  const until = new Date(now.getTime() + policy.lookaheadMinutes * MIN);

  const alerts = [];
  for (const s of sessions) {
    const tableIds = (s.tables || []).filter(Boolean).map((t) => t._id);
    const [nextRes] = await findNextReservations(tableIds, now, until);
    const status = seatingPolicy.classifyOverrun(s, now, nextRes, policy, timing);
    if (status.state === "OK") continue;

    alerts.push({
      session: {
        _id: s._id,
        sessionCode: s.sessionCode,
        customerName: s.customerName,
        actualGuestsCount: s.actualGuestsCount,
        tables: s.tables,
        expectedEndTime: s.expectedEndTime,
      },
      ...status,
      nextReservation: nextRes || null,
      alternatives: nextRes && status.risk ? await alternativesFor(nextRes, tableIds) : [],
    });
  }

  // Bàn có rủi ro làm trễ khách sau lên đầu, rồi tới bàn quá giờ lâu nhất
  alerts.sort((a, b) => Number(b.risk) - Number(a.risk) || (a.minutesLeft ?? 0) - (b.minutesLeft ?? 0));
  return alerts;
};

/**
 * Gia hạn giờ ngồi. Vướng đơn kế tiếp thì ném SESSION_CONFLICT kèm đơn bị ảnh hưởng và bàn thay thế
 * để lễ tân chuyển đơn sau sang bàn khác rồi gia hạn lại.
 */
exports.extend = async (actor, id, requestedMinutes) => {
  const [policy, timing] = await Promise.all([seatingPolicy.loadSeatingPolicy(), tableEngine.loadTiming()]);
  const minutes = requestedMinutes === undefined ? policy.extendStepMinutes : requestedMinutes;
  if (!Number.isInteger(minutes) || minutes <= 0 || minutes > policy.maxExtendMinutes) {
    throw AppError.of("VALIDATION_ERROR", `Số phút gia hạn phải từ 1 đến ${policy.maxExtendMinutes}`);
  }

  const session = await findActiveOrFail(id, "Chỉ gia hạn được bàn đang có khách ngồi");
  const now = new Date();
  const newEnd = seatingPolicy.extendedEndTime(session, minutes, now);
  // Bàn phải dọn xong trước giờ khách sau đến
  const freeAt = new Date(newEnd.getTime() + timing.cleanupMinutes * MIN);
  const conflicts = await findNextReservations(session.tables, now, freeAt);

  if (conflicts.length > 0) {
    const details = [];
    for (const r of conflicts) details.push({ reservation: r, alternatives: await alternativesFor(r, session.tables) });
    throw AppError.of(
      "SESSION_CONFLICT",
      `Không gia hạn được: bàn đã có ${conflicts.length} đơn đặt trước trong khoảng này. Chuyển đơn đó sang bàn khác rồi gia hạn lại.`,
      { requestedEndTime: newEnd, conflicts: details },
    );
  }

  const previousEnd = session.expectedEndTime;
  session.expectedEndTime = newEnd;
  await session.save();

  emitAll("sessions:changed", "tables:changed");
  auditService.log(actor, "EXTEND_SESSION", "DiningSession", session._id, {
    sessionCode: session.sessionCode,
    minutes,
    from: previousEnd,
    to: newEnd,
  });
  return { session, minutes, newEnd };
};
