const User = require("../models/user.model");
const AppError = require("../app-error");
const config = require("../config");
const { signtoken, signAccessToken } = require("../utils/jwt");
const {
  RefreshError,
  issueRefreshToken,
  rotateRefreshToken,
  revokeByToken,
  revokeAllForUser,
  setRefreshCookie,
  clearRefreshCookie,
  readRefreshCookie,
} = require("../utils/refresh-token");

const allowedRegisterRole = "customer";

const sanitizeAuthPayload = (payload = {}) => {
  const name = payload.name?.trim();
  const email = payload.email?.trim().toLowerCase();
  const password = payload.password;
  const phone = payload.phone?.trim();
  const role = payload.role?.trim();

  return { name, email, password, phone, role };
};

// Chống CSRF cho các endpoint dựa vào cookie: trình duyệt luôn gửi header Origin với POST cross-site,
// nên từ chối khi Origin có mặt mà không nằm trong danh sách cho phép.
const rejectForeignOrigin = (req, next) => {
  const origin = req.headers.origin;
  if (origin && !config.isAllowedOrigin(origin)) {
    next(new AppError("Nguồn yêu cầu không hợp lệ", 403));
    return true;
  }
  return false;
};

// Trả access token trong body, refresh token trong cookie HttpOnly (JS phía client không đọc được)
const createAuthResponse = (res, statusCode, user, refresh) => {
  const accessToken = signAccessToken(user._id);
  user.password = undefined;
  setRefreshCookie(res, refresh.token, refresh.expiresAt);

  return res.status(statusCode).json({
    status: "success",
    token: accessToken,
    data: { user },
  });
};

exports.register = async (req, res, next) => {
  try {
    const { name, email, password, phone, role } = sanitizeAuthPayload(req.body);

    if (!name || !email || !password || !phone) {
      return next(
        new AppError(
          "Vui lòng nhập đầy đủ họ tên, email, mật khẩu và số điện thoại",
          400,
        ),
      );
    }

    if (password.length < 6) {
      return next(new AppError("Mật khẩu phải có ít nhất 6 ký tự", 400));
    }

    if (role && role !== allowedRegisterRole) {
      return next(new AppError("Bạn không có quyền tự đăng ký vai trò này", 403));
    }

    const existingEmail = await User.findOne({ email });
    if (existingEmail) {
      return next(new AppError("Email này đã được sử dụng", 409));
    }

    const existingPhone = await User.findOne({ phone });
    if (existingPhone) {
      return next(new AppError("Số điện thoại này đã được sử dụng", 409));
    }

    const newUser = await User.create({
      name,
      email,
      password,
      phone,
      role: allowedRegisterRole,
    });

    const refresh = await issueRefreshToken(newUser._id, { userAgent: req.headers["user-agent"] });
    return createAuthResponse(res, 201, newUser, refresh);
  } catch (error) {
    next(error);
  }
};

exports.login = async (req, res, next) => {
  try {
    const { email, password } = sanitizeAuthPayload(req.body);

    if (!email || !password) {
      return next(new AppError("Vui lòng cung cấp email và mật khẩu", 400));
    }

    const user = await User.findOne({ email }).select("+password");
    if (!user) {
      return next(new AppError("Email hoặc mật khẩu không đúng", 401));
    }

    if (user.isActive === false) {
      return next(new AppError("Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.", 403));
    }

    const isPasswordCorrect = await user.comparePassword(password);
    if (!isPasswordCorrect) {
      return next(new AppError("Email hoặc mật khẩu không đúng", 401));
    }

    const refresh = await issueRefreshToken(user._id, { userAgent: req.headers["user-agent"] });
    return createAuthResponse(res, 200, user, refresh);
  } catch (error) {
    next(error);
  }
};

exports.me = async (req, res) => {
  res.status(200).json({
    status: "success",
    data: { user: req.user },
  });
};

// Cấp lại access token mới từ refresh token (đọc từ cookie HttpOnly), đồng thời xoay vòng refresh token
exports.refresh = async (req, res, next) => {
  try {
    if (rejectForeignOrigin(req, next)) return;

    const rotated = await rotateRefreshToken(readRefreshCookie(req), {
      userAgent: req.headers["user-agent"],
    });

    const user = await User.findById(rotated.userId);
    if (!user || user.isActive === false) {
      await revokeAllForUser(rotated.userId);
      clearRefreshCookie(res);
      return next(new AppError("Phiên đăng nhập không còn hợp lệ, vui lòng đăng nhập lại", 401));
    }

    return createAuthResponse(res, 200, user, rotated);
  } catch (error) {
    if (error instanceof RefreshError) {
      clearRefreshCookie(res);
      return next(new AppError("Phiên đăng nhập đã hết hạn hoặc không hợp lệ, vui lòng đăng nhập lại", 401));
    }
    next(error);
  }
};

// Đăng xuất thiết bị hiện tại: thu hồi phiên (family) của refresh token trong cookie.
// Không yêu cầu access token còn hạn, để người dùng luôn đăng xuất được.
exports.logout = async (req, res, next) => {
  try {
    if (rejectForeignOrigin(req, next)) return;
    await revokeByToken(readRefreshCookie(req));
    clearRefreshCookie(res);
    res.status(200).json({ status: "success", message: "Đăng xuất thành công" });
  } catch (error) {
    next(error);
  }
};

// Đăng xuất khỏi mọi thiết bị
exports.logoutAll = async (req, res, next) => {
  try {
    await revokeAllForUser(req.user._id);
    clearRefreshCookie(res);
    res.status(200).json({ status: "success", message: "Đã đăng xuất khỏi tất cả thiết bị" });
  } catch (error) {
    next(error);
  }
};

// Giữ lại export signtoken để tương thích nếu nơi khác dùng
exports.signtoken = signtoken;
