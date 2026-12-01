// Kiểm thử xoay vòng refresh token, phát hiện dùng lại (replay) và đọc cookie.
const RefreshToken = require("../app/modules/auth/refresh-token.model");
const {
  RefreshError,
  hashToken,
  issueRefreshToken,
  rotateRefreshToken,
  readRefreshCookie,
} = require("../app/modules/auth/refresh-token.service");

const USER_ID = "64b7f0c2a1b2c3d4e5f60718";
const future = (ms) => new Date(Date.now() + ms);

afterEach(() => jest.restoreAllMocks());

describe("issueRefreshToken", () => {
  test("token ngẫu nhiên đủ dài, DB chỉ lưu hash", async () => {
    const create = jest.spyOn(RefreshToken, "create").mockResolvedValue({});
    const { token } = await issueRefreshToken(USER_ID);

    expect(Buffer.from(token, "base64url").length).toBe(32);
    const saved = create.mock.calls[0][0];
    expect(saved.tokenHash).toBe(hashToken(token));
    expect(saved.tokenHash).not.toBe(token);
    expect(saved.family).toBeTruthy();
  });

  test("hạn idle không vượt quá hạn tuyệt đối của family", async () => {
    const create = jest.spyOn(RefreshToken, "create").mockResolvedValue({});
    const familyExpiresAt = future(60 * 1000);
    await issueRefreshToken(USER_ID, { family: "f1", familyExpiresAt });
    expect(create.mock.calls[0][0].expiresAt.getTime()).toBeLessThanOrEqual(familyExpiresAt.getTime());
  });
});

describe("rotateRefreshToken", () => {
  test("token hợp lệ → cấp token mới cùng family", async () => {
    jest.spyOn(RefreshToken, "findOneAndUpdate").mockResolvedValue({
      user: USER_ID,
      family: "fam-1",
      expiresAt: future(1000),
      familyExpiresAt: future(5000),
    });
    const create = jest.spyOn(RefreshToken, "create").mockResolvedValue({});

    const result = await rotateRefreshToken("old-token");
    expect(result.userId).toBe(USER_ID);
    expect(result.token).not.toBe("old-token");
    expect(create.mock.calls[0][0].family).toBe("fam-1");
  });

  test("token đã dùng bị gửi lại → thu hồi cả family (replay)", async () => {
    jest.spyOn(RefreshToken, "findOneAndUpdate").mockResolvedValue(null);
    jest.spyOn(RefreshToken, "findOne").mockResolvedValue({ family: "fam-stolen", usedAt: new Date() });
    const revoke = jest.spyOn(RefreshToken, "updateMany").mockResolvedValue({});

    await expect(rotateRefreshToken("used-token")).rejects.toMatchObject({ reason: "reused" });
    expect(revoke.mock.calls[0][0]).toEqual({ family: "fam-stolen", revokedAt: null });
  });

  test("token không tồn tại → invalid", async () => {
    jest.spyOn(RefreshToken, "findOneAndUpdate").mockResolvedValue(null);
    jest.spyOn(RefreshToken, "findOne").mockResolvedValue(null);
    await expect(rotateRefreshToken("random")).rejects.toMatchObject({ reason: "invalid" });
  });

  test("token hết hạn → expired", async () => {
    jest.spyOn(RefreshToken, "findOneAndUpdate").mockResolvedValue({
      user: USER_ID,
      family: "fam-2",
      expiresAt: new Date(Date.now() - 1000),
      familyExpiresAt: future(5000),
    });
    jest.spyOn(RefreshToken, "updateMany").mockResolvedValue({});
    await expect(rotateRefreshToken("old")).rejects.toMatchObject({ reason: "expired" });
  });

  test("thiếu token → missing", async () => {
    await expect(rotateRefreshToken(null)).rejects.toBeInstanceOf(RefreshError);
  });
});

describe("readRefreshCookie", () => {
  test("đọc đúng cookie refreshToken giữa nhiều cookie", () => {
    const req = { headers: { cookie: "lang=VI; refreshToken=abc-123_x; other=1" } };
    expect(readRefreshCookie(req)).toBe("abc-123_x");
  });

  test("không có cookie → null", () => {
    expect(readRefreshCookie({ headers: {} })).toBeNull();
  });
});
