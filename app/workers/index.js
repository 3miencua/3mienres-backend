// Danh sách worker chạy nền. Thêm worker mới: tạo file *.worker.js export { name, run, start, stop } rồi khai báo ở đây.
const reservationExpiry = require("./reservation-expiry.worker");

const workers = [reservationExpiry];

// Chạy một lượt tất cả worker (dùng cho /internal/tick)
exports.runAll = async () => {
  const results = {};
  for (const w of workers) results[w.name] = await w.run();
  return results;
};

// Bật setInterval cho tất cả worker (dùng khi chạy server thường trực)
exports.startAll = () => workers.forEach((w) => w.start());
exports.stopAll = () => workers.forEach((w) => w.stop());

exports.reservationExpiry = reservationExpiry;
