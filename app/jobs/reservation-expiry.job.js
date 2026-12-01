// Job hẹn giờ: định kỳ gọi reservationService.markNoShows() (logic + ghi DB nằm ở service).
// Chạy theo 2 cách: setInterval trong server.js (khi chạy server thường trực)
// hoặc qua POST /internal/tick do cron bên ngoài gọi (khi deploy serverless).
const reservationService = require("../services/reservation.service");

async function run(now = new Date()) {
  try {
    const result = await reservationService.markNoShows(now);
    if (result.count) console.log(`[reservation-expiry] Đã chuyển ${result.count} đơn quá hạn sang NO_SHOW.`);
    return result;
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
