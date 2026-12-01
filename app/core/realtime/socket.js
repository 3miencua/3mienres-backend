// Khởi tạo Socket.io cho realtime (đồng bộ trạng thái bàn, phiên ăn, đơn món, đặt bàn, hóa đơn).
// Module giữ 1 instance `io` duy nhất, các controller gọi emitEvent() để phát sự kiện.
//
// Phân quyền:
// - Khi kết nối, client có thể gửi access token qua handshake `auth.token`.
//   Token hợp lệ của nhân viên (staff/manager/admin) → vào room "staff".
// - Chỉ các tín hiệu "có thay đổi" trong PUBLIC_EVENTS được phát cho mọi client,
//   và không kèm dữ liệu: client tự gọi lại API (đã có phân quyền) để lấy dữ liệu mới.
// - Mọi sự kiện khác (feedback, tồn kho, ...) mặc định chỉ gửi vào room "staff".

const jwt = require("jsonwebtoken");
const config = require("../../config");

const STAFF_ROLES = ["staff", "manager", "admin"];
const STAFF_ROOM = "staff";
const PUBLIC_EVENTS = new Set([
  "tables:changed",
  "connections:changed",
  "sessions:changed",
  "reservations:changed",
  "orders:changed",
  "invoices:changed",
]);

let io = null;

// Xác thực tùy chọn: không có token / token hết hạn / token sai đều kết nối với tư cách khách
// (chỉ nhận PUBLIC_EVENTS). Chỉ token access hợp lệ của tài khoản đang hoạt động mới có danh tính.
async function authenticateSocket(socket, next) {
  try {
    const token = socket.handshake.auth && socket.handshake.auth.token;
    if (!token) return next();

    const decoded = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
    if (decoded.type !== "access") return next();

    // Nạp model khi cần để tránh vòng phụ thuộc lúc khởi động
    const User = require("../../modules/user/user.model");
    const user = await User.findById(decoded.id).select("role isActive");
    if (!user || user.isActive === false) return next();

    socket.data.userId = String(user._id);
    socket.data.role = user.role;
    return next();
  } catch (error) {
    return next();
  }
}

exports.initSocket = (server) => {
  const { Server } = require("socket.io");
  io = new Server(server, {
    cors: {
      origin: config.allowedOrigins,
      credentials: true,
    },
  });

  io.use(authenticateSocket);

  io.on("connection", (socket) => {
    if (STAFF_ROLES.includes(socket.data.role)) {
      socket.join(STAFF_ROOM);
    }
    if (socket.data.userId) {
      socket.join(`user:${socket.data.userId}`);
    }
  });

  return io;
};

exports.getIO = () => io;

// Phát 1 sự kiện theo đúng phạm vi được phép.
exports.emitEvent = (event, payload = {}) => {
  if (!io) return;
  if (PUBLIC_EVENTS.has(event)) {
    io.emit(event); // cố ý bỏ payload
    return;
  }
  io.to(STAFF_ROOM).emit(event, payload);
};

exports._authenticateSocket = authenticateSocket; // dùng cho test
exports.STAFF_ROOM = STAFF_ROOM;
