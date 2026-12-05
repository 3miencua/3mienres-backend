// Đăng ký / đăng nhập / làm mới phiên. Không đụng req/res: phần cookie do controller lo.
const User = require("../models/user.model");
const AppError = require("../errors/app-error");
const { signAccessToken } = require("../utils/jwt");
const { pickRandomAvatar, isLegacyAvatar } = require("../utils/avatars");
const {
  RefreshError,
  issueRefreshToken,
  rotateRefreshToken,
  revokeByToken,
  revokeAllForUser,
} = require("./refresh-token.service");

// Kết quả chung: user (không có password), access token, refresh token để controller ghi cookie
const buildSession = (user, refresh) => {
  user.password = undefined;
  return { user, accessToken: signAccessToken(user._id), refresh };
};

exports.register = async ({ name, email, password, phone }, { userAgent } = {}) => {
  if (await User.exists({ email })) throw AppError.of("DUPLICATE_VALUE", "Email này đã được sử dụng", [{ field: "email", message: "Email này đã được sử dụng" }]);
  if (await User.exists({ phone })) throw AppError.of("DUPLICATE_VALUE", "Số điện thoại này đã được sử dụng", [{ field: "phone", message: "Số điện thoại này đã được sử dụng" }]);

  const user = await User.create({ name, email, password, phone: phone.trim(), role: "customer" });
  return buildSession(user, await issueRefreshToken(user._id, { userAgent }));
};

exports.login = async ({ email, password }, { userAgent } = {}) => {
  const user = await User.findOne({ email }).select("+password");
  if (!user) throw AppError.of("AUTH_INVALID_CREDENTIALS");
  if (user.isActive === false) throw AppError.of("AUTH_ACCOUNT_LOCKED");
  if (!(await user.comparePassword(password))) throw AppError.of("AUTH_INVALID_CREDENTIALS");

  if (isLegacyAvatar(user.avatar)) {
    user.avatar = pickRandomAvatar();
    await user.save({ validateBeforeSave: false });
  }

  return buildSession(user, await issueRefreshToken(user._id, { userAgent }));
};

// Đổi refresh token cũ lấy cặp token mới (xoay vòng)
exports.refresh = async (rawToken, { userAgent } = {}) => {
  let rotated;
  try {
    rotated = await rotateRefreshToken(rawToken, { userAgent });
  } catch (err) {
    if (err instanceof RefreshError) throw AppError.of("AUTH_REFRESH_INVALID");
    throw err;
  }

  const user = await User.findById(rotated.userId);
  if (!user || user.isActive === false) {
    await revokeAllForUser(rotated.userId);
    throw AppError.of("AUTH_REFRESH_INVALID");
  }
  return buildSession(user, rotated);
};

exports.logout = (rawToken) => revokeByToken(rawToken);

exports.logoutAll = (userId) => revokeAllForUser(userId);
