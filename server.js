const http = require("http");
const mongoose = require("mongoose");
const app = require("./app");
const config = require("./app/config/index");
const { initSocket } = require("./app/realtime/socket");
const jobs = require("./app/jobs");

// Kết nối MongoDB rồi khởi chạy HTTP server (kèm Socket.io) và các job nền
async function startServer() {
  try {
    console.log("Đang kết nối tới MongoDB...");
    await mongoose.connect(config.mongoUri);
    console.log("Kết nối tới MongoDB thành công");

    const server = http.createServer(app);
    initSocket(server);

    // Server thường trực thì tự chạy job; khi deploy serverless đặt DISABLE_WORKERS=true và dùng POST /internal/tick
    if (process.env.DISABLE_WORKERS !== "true") jobs.startAll(); // tên biến env giữ nguyên để không phải sửa cấu hình deploy

    const PORT = config.port || 3000;
    server.listen(PORT, () => console.log(`Server đang chạy trên cổng ${PORT}`));
  } catch (error) {
    console.error("Lỗi kết nối tới MongoDB:", error);
    process.exit(1);
  }
}

startServer();
