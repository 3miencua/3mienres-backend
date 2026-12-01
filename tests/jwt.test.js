const jwt = require("jsonwebtoken");
const config = require("../app/config");
const { signAccessToken, signtoken } = require("../app/modules/auth/jwt");

describe("JWT Utils Unit Tests", () => {
  test("signAccessToken sinh access token hợp lệ", () => {
    const token = signAccessToken("user123");
    expect(typeof token).toBe("string");
    const decoded = jwt.verify(token, config.jwtSecret);
    expect(decoded.id).toBe("user123");
    expect(decoded.type).toBe("access");
  });

  test("access token có hạn ngắn (15 phút) và ký bằng HS256", () => {
    const token = signAccessToken("user123");
    const decoded = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
    expect(decoded.exp - decoded.iat).toBe(15 * 60);
  });

  test("signtoken tương thích ngược với signAccessToken", () => {
    const token = signtoken("user456");
    const decoded = jwt.verify(token, config.jwtSecret);
    expect(decoded.id).toBe("user456");
    expect(decoded.type).toBe("access");
  });
});
