// Quản lý refresh token: cấp mới, xoay vòng (rotation), phát hiện dùng lại (replay), thu hồi,
// và đọc/ghi cookie HttpOnly chứa refresh token.
const crypto = require("crypto");
const RefreshToken = require("../models/refresh-token.model");
const config = require("../config/index");

const IDLE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 ngày không dùng thì hết hạn
const ABSOLUTE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // tối đa 30 ngày kể từ lúc đăng nhập

const COOKIE_NAME = "refreshToken";
const COOKIE_PATH = "/api/auth"; // cookie chỉ được gửi tới các endpoint xác thực

const hashToken = (raw) => crypto.createHash("sha256").update(String(raw)).digest("hex");
const generateToken = () => crypto.randomBytes(32).toString("base64url");

// Lỗi refresh có mã lý do để controller trả 401 thống nhất
class RefreshError extends Error {
  constructor(reason) {
    super(reason);
    this.reason = reason;
  }
}

// Cấp refresh token. Không truyền `family` = phiên đăng nhập mới.
async function issueRefreshToken(userId, { family, familyExpiresAt, userAgent } = {}) {
  const now = Date.now();
  const raw = generateToken();
  const absExpiry = familyExpiresAt || new Date(now + ABSOLUTE_TTL_MS);
  const idleExpiry = new Date(Math.min(now + IDLE_TTL_MS, absExpiry.getTime()));

  await RefreshToken.create({
    user: userId,
    tokenHash: hashToken(raw),
    family: family || crypto.randomUUID(),
    expiresAt: idleExpiry,
    familyExpiresAt: absExpiry,
    userAgent: String(userAgent || "").slice(0, 200),
  });

  return { token: raw, expiresAt: idleExpiry };
}

// Đổi refresh token cũ lấy token mới. Trả về { userId, token, expiresAt } hoặc ném RefreshError.
async function rotateRefreshToken(raw, { userAgent } = {}) {
  if (!raw) throw new RefreshError("missing");
  const tokenHash = hashToken(raw);
  const now = new Date();

  // Đánh dấu "đã dùng" nguyên tử: 2 request cùng token thì chỉ 1 request thành công
  const current = await RefreshToken.findOneAndUpdate(
    { tokenHash, usedAt: null, revokedAt: null },
    { usedAt: now },
    { new: true },
  );

  if (!current) {
    const known = await RefreshToken.findOne({ tokenHash });
    if (known) {
      // Token đã dùng hoặc đã thu hồi mà vẫn được gửi lại → có thể đã bị đánh cắp
      await revokeFamily(known.family);
      throw new RefreshError("reused");
    }
    throw new RefreshError("invalid");
  }

  if (current.expiresAt <= now || current.familyExpiresAt <= now) {
    await revokeFamily(current.family);
    throw new RefreshError("expired");
  }

  const next = await issueRefreshToken(current.user, {
    family: current.family,
    familyExpiresAt: current.familyExpiresAt,
    userAgent,
  });
  return { userId: current.user, ...next };
}

async function revokeFamily(family) {
  await RefreshToken.updateMany({ family, revokedAt: null }, { revokedAt: new Date() });
}

// Thu hồi phiên chứa token này (đăng xuất thiết bị hiện tại)
async function revokeByToken(raw) {
  if (!raw) return;
  const found = await RefreshToken.findOne({ tokenHash: hashToken(raw) });
  if (found) await revokeFamily(found.family);
}

// Thu hồi mọi phiên của user (đổi mật khẩu, bị khóa, đổi quyền, đăng xuất tất cả)
async function revokeAllForUser(userId) {
  await RefreshToken.updateMany({ user: userId, revokedAt: null }, { revokedAt: new Date() });
}

// ===== Cookie =====

function cookieOptions(expiresAt) {
  const options = {
    httpOnly: true,
    secure: config.cookie.secure,
    sameSite: config.cookie.sameSite,
    path: COOKIE_PATH,
  };
  if (expiresAt) options.expires = expiresAt;
  return options;
}

function setRefreshCookie(res, token, expiresAt) {
  res.cookie(COOKIE_NAME, token, cookieOptions(expiresAt));
}

function clearRefreshCookie(res) {
  res.clearCookie(COOKIE_NAME, cookieOptions());
}

// Đọc cookie từ header (tránh thêm dependency cookie-parser)
function readRefreshCookie(req) {
  const header = req.headers.cookie || "";
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === COOKIE_NAME) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch (e) {
        return null;
      }
    }
  }
  return null;
}

module.exports = {
  RefreshError,
  hashToken,
  issueRefreshToken,
  rotateRefreshToken,
  revokeFamily,
  revokeByToken,
  revokeAllForUser,
  setRefreshCookie,
  clearRefreshCookie,
  readRefreshCookie,
  COOKIE_NAME,
};
