// Danh sách job chạy nền theo lịch. Job chỉ hẹn giờ và gọi service; logic + ghi DB nằm trong services/.
// Thêm job mới: tạo file *.job.js export { name, run, start, stop } rồi khai báo ở đây.
const reservationExpiry = require("./reservation-expiry.job");

const jobs = [reservationExpiry];

// Chạy một lượt tất cả job (dùng cho /internal/tick)
exports.runAll = async () => {
  const results = {};
  for (const j of jobs) results[j.name] = await j.run();
  return results;
};

// Bật setInterval cho tất cả job (dùng khi chạy server thường trực)
exports.startAll = () => jobs.forEach((j) => j.start());
exports.stopAll = () => jobs.forEach((j) => j.stop());

exports.reservationExpiry = reservationExpiry;
