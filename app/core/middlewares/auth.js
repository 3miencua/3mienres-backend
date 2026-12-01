// Xác thực (JWT access token) và phân quyền theo role.
const jwt = require("jsonwebtoken");
const config = require("../../config");
const User = require("../../modules/user/user.model");
const AppError = require("../errors/app-error");

const readBearer = (req) => {
  const h = req.headers.authorization;
  return h && h.startsWith("Bearer") ? h.split(" ")[1] : null;
};

// Bắt buộc đăng nhập
exports.protect = async (req, res, next) => {
  try {
    const token = readBearer(req);
    if (!token) return next(AppError.of("AUTH_REQUIRED"));

    const decoded = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
    if (decoded.type !== "access") {
      return next(AppError.of("AUTH_TOKEN_INVALID", "Token không hợp lệ. Vui lòng sử dụng access token."));
    }

    const currentUser = await User.findById(decoded.id);
    if (!currentUser) {
      return next(AppError.of("AUTH_TOKEN_INVALID", "Người dùng thuộc token này không còn tồn tại."));
    }
    if (currentUser.isActive === false) return next(AppError.of("AUTH_ACCOUNT_LOCKED"));

    req.user = currentUser;
    return next();
  } catch (error) {
    // Lỗi JWT được error-handler map về AUTH_TOKEN_EXPIRED / AUTH_TOKEN_INVALID
    return next(error);
  }
};

// Đăng nhập tùy chọn: có token hợp lệ thì gắn req.user, không có / sai thì coi là khách
exports.optionalProtect = async (req, res, next) => {
  try {
    const token = readBearer(req);
    if (token) {
      const decoded = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
      if (decoded && decoded.type === "access") {
        const currentUser = await User.findById(decoded.id);
        if (currentUser && currentUser.isActive !== false) req.user = currentUser;
      }
    }
  } catch (error) {
    // bỏ qua: coi như khách
  }
  return next();
};

exports.restrictTo =
  (...roles) =>
  (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) return next(AppError.of("FORBIDDEN"));
    return next();
  };
