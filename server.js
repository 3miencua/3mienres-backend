const http = require("http");
const mongoose = require("mongoose");
const app = require("./app");
const config = require("./app/config");
const { initSocket } = require("./app/core/realtime/socket");
const workers = require("./app/workers");

// Kết nối MongoDB rồi khởi chạy HTTP server (kèm Socket.io) và các worker nền
async function startServer() {
  try {
    console.log("Đang kết nối tới MongoDB...");
    await mongoose.connect(config.mongoUri);
    console.log("Kết nối tới MongoDB thành công");

    const server = http.createServer(app);
    initSocket(server);

    // Server thường trực thì tự chạy worker; khi deploy serverless đặt DISABLE_WORKERS=true và dùng POST /internal/tick
    if (process.env.DISABLE_WORKERS !== "true") workers.startAll();

    const PORT = config.port || 3000;
    server.listen(PORT, () => console.log(`Server đang chạy trên cổng ${PORT}`));
  } catch (error) {
    console.error("Lỗi kết nối tới MongoDB:", error);
    process.exit(1);
  }
}

startServer();
