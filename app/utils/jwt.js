const jwt = require("jsonwebtoken");
const config = require("../config/index");

// Access token: thời hạn ngắn, dùng cho mọi request API.
// Refresh token không còn là JWT — xem utils/refresh-token.js (token ngẫu nhiên, lưu hash trong DB).
const ACCESS_TOKEN_TTL = "15m";

const signAccessToken = (id) => {
  return jwt.sign({ id, type: "access" }, config.jwtSecret, {
    algorithm: "HS256",
    expiresIn: ACCESS_TOKEN_TTL,
  });
};

// Giữ tương thích ngược cho code cũ dùng signtoken
const signtoken = signAccessToken;

module.exports = { signtoken, signAccessToken, ACCESS_TOKEN_TTL };
