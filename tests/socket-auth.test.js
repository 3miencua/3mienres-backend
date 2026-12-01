// Kiểm thử phân quyền Socket.io: xác thực handshake và phạm vi phát sự kiện.
const jwt = require("jsonwebtoken");
const config = require("../app/config");
const User = require("../app/modules/user/user.model");
const { signAccessToken } = require("../app/modules/auth/jwt");
const socketModule = require("../app/core/realtime/socket");

const USER_ID = "64b7f0c2a1b2c3d4e5f60718";
const makeSocket = (token) => ({ handshake: { auth: token ? { token } : {} }, data: {} });
const mockUser = (user) =>
  jest.spyOn(User, "findById").mockReturnValue({ select: jest.fn().mockResolvedValue(user) });

afterEach(() => jest.restoreAllMocks());

describe("authenticateSocket", () => {
  const auth = socketModule._authenticateSocket;

  test("không có token → kết nối với tư cách khách", async () => {
    const socket = makeSocket();
    const next = jest.fn();
    await auth(socket, next);
    expect(next).toHaveBeenCalledWith();
    expect(socket.data.role).toBeUndefined();
  });

  test("access token hợp lệ → gắn role", async () => {
    mockUser({ _id: USER_ID, role: "staff", isActive: true });
    const socket = makeSocket(signAccessToken(USER_ID));
    await auth(socket, jest.fn());
    expect(socket.data.role).toBe("staff");
  });

  test("tài khoản bị khóa → không có quyền nhân viên", async () => {
    mockUser({ _id: USER_ID, role: "admin", isActive: false });
    const socket = makeSocket(signAccessToken(USER_ID));
    await auth(socket, jest.fn());
    expect(socket.data.role).toBeUndefined();
  });

  test("token giả mạo (sai secret) → khách", async () => {
    const forged = jwt.sign({ id: USER_ID, type: "access" }, "wrong-secret");
    const socket = makeSocket(forged);
    await auth(socket, jest.fn());
    expect(socket.data.role).toBeUndefined();
  });

  test("token alg=none bị từ chối", async () => {
    const none = jwt.sign({ id: USER_ID, type: "access" }, null, { algorithm: "none" });
    const socket = makeSocket(none);
    await auth(socket, jest.fn());
    expect(socket.data.role).toBeUndefined();
    expect(config.jwtSecret).toBeTruthy();
  });
});

describe("emitEvent", () => {
  test("sự kiện công khai phát cho mọi client nhưng không kèm dữ liệu; sự kiện khác chỉ vào room staff", () => {
    const roomEmit = jest.fn();
    const fakeIo = { emit: jest.fn(), to: jest.fn(() => ({ emit: roomEmit })) };

    // Gắn io giả qua initSocket với server giả
    jest.isolateModules(() => {
      jest.doMock("socket.io", () => ({
        Server: jest.fn(() => ({ ...fakeIo, use: jest.fn(), on: jest.fn() })),
      }));
      const mod = require("../app/core/realtime/socket");
      mod.initSocket({});

      mod.emitEvent("tables:changed", { secret: 1 });
      mod.emitEvent("feedback:new", { name: "Khách A" });
    });

    expect(fakeIo.emit).toHaveBeenCalledWith("tables:changed");
    expect(fakeIo.to).toHaveBeenCalledWith("staff");
    expect(roomEmit).toHaveBeenCalledWith("feedback:new", { name: "Khách A" });
    expect(fakeIo.emit).not.toHaveBeenCalledWith("feedback:new", expect.anything());
  });
});
