const authService = require("../services/auth.service");
const { ok, created } = require("../utils/response");
const { setRefreshCookie, clearRefreshCookie, readRefreshCookie } = require("../services/refresh-token.service");

const clientInfo = (req) => ({ userAgent: req.headers["user-agent"] });

// Access token trả trong body; refresh token nằm trong cookie HttpOnly (JS phía client không đọc được)
const sendSession = (res, send, { user, accessToken, refresh }, message) => {
  setRefreshCookie(res, refresh.token, refresh.expiresAt);
  return send(res, { accessToken, user }, { message });
};

exports.register = async (req, res) =>
  sendSession(res, created, await authService.register(req.body, clientInfo(req)), "Đăng ký thành công");

exports.login = async (req, res) =>
  sendSession(res, ok, await authService.login(req.body, clientInfo(req)), "Đăng nhập thành công");

exports.me = async (req, res) => ok(res, req.user);

exports.refresh = async (req, res) => {
  try {
    return sendSession(res, ok, await authService.refresh(readRefreshCookie(req), clientInfo(req)));
  } catch (err) {
    clearRefreshCookie(res); // phiên hỏng thì xóa luôn cookie
    throw err;
  }
};

// Không yêu cầu access token còn hạn, để người dùng luôn đăng xuất được
exports.logout = async (req, res) => {
  await authService.logout(readRefreshCookie(req));
  clearRefreshCookie(res);
  return ok(res, null, { message: "Đăng xuất thành công" });
};

exports.logoutAll = async (req, res) => {
  await authService.logoutAll(req.user._id);
  clearRefreshCookie(res);
  return ok(res, null, { message: "Đã đăng xuất khỏi tất cả thiết bị" });
};
