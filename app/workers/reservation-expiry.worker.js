// Worker: chuyển các đơn CONFIRMED quá giờ hẹn + thời gian ân hạn sang NO_SHOW.
// Chạy theo 2 cách: setInterval trong server.js (khi chạy server thường trực)
// hoặc qua POST /internal/tick do cron bên ngoài gọi (khi deploy serverless).
const Reservation = require("../modules/reservation/reservation.model");
const RestaurantSetting = require("../modules/setting/setting.model");
const auditService = require("../modules/audit/audit.service");
const notifier = require("../integrations/email/notifier");
const { emitEvent } = require("../core/realtime/socket");

async function run(now = new Date()) {
  try {
    const settings = await RestaurantSetting.findOne();
    const gracePeriodMinutes = settings?.reservation?.gracePeriodMinutes ?? 15;
    const threshold = new Date(now.getTime() - gracePeriodMinutes * 60000);

    const expired = await Reservation.find({ status: "CONFIRMED", startAt: { $lt: threshold } });
    if (!expired || expired.length === 0) return { count: 0, reservations: [] };

    for (const r of expired) {
      r.status = "NO_SHOW";
      r.notes = (r.notes ? r.notes + " | " : "") + `[Hệ thống] Tự động hủy do khách không đến nhận bàn (Quá ${gracePeriodMinutes} phút)`;
      r.tables = []; // giải phóng bàn dự kiến
      await r.save();

      notifier.notifyReservationNoShow(r);
      auditService.log(null, "AUTO_NO_SHOW", "Reservation", r._id, { reservationCode: r.reservationCode, gracePeriodMinutes });
    }

    console.log(`[reservation-expiry] Đã chuyển ${expired.length} đơn quá hạn sang NO_SHOW.`);
    emitEvent("reservations:changed");
    emitEvent("tables:changed");
    return { count: expired.length, reservations: expired };
  } catch (error) {
    console.error("[reservation-expiry] Lỗi:", error.message);
    return { count: 0, error: error.message };
  }
}

let timer = null;

function start(intervalMs = 60000) {
  stop();
  run();
  timer = setInterval(run, intervalMs);
  console.log(`[reservation-expiry] Quét No-Show mỗi ${intervalMs / 1000}s.`);
  return timer;
}

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
}

module.exports = { name: "reservation-expiry", run, start, stop };
