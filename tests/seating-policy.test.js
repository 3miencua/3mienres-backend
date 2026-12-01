jest.mock("../app/modules/setting/setting.model", () => ({ findOne: jest.fn() }));

const RestaurantSetting = require("../app/modules/setting/setting.model");
const sp = require("../app/modules/reservation/seating-policy");

// Giờ Việt Nam. 2026-12-04 là thứ 6, 2026-12-02 là thứ 4
const VN = (date, hhmm) => new Date(`${date}T${hhmm}:00+07:00`);
const P = sp.DEFAULT_POLICY;

describe("Lớp 1 - thời lượng theo số khách và khung giờ", () => {
  test.each([
    [1, 90],
    [2, 90],
    [3, 105],
    [4, 105],
    [6, 120],
    [8, 120],
    [12, 150],
  ])("%i khách tối thứ 4 ngồi %i phút", (guests, minutes) => {
    expect(sp.durationFor(guests, VN("2026-12-02", "19:00"), P)).toBe(minutes);
  });

  test("tối thứ 6 giờ cao điểm cộng thêm 15 phút", () => {
    expect(sp.durationFor(4, VN("2026-12-04", "19:00"), P)).toBe(120);
  });

  test("trưa thứ 6 không cộng thêm", () => {
    expect(sp.durationFor(4, VN("2026-12-04", "12:00"), P)).toBe(105);
  });

  test("đọc giờ theo múi giờ Việt Nam dù server chạy UTC", () => {
    // 11:30 UTC = 18:30 giờ VN → cao điểm
    expect(sp.isPeak(new Date("2026-12-02T11:30:00Z"), P)).toBe(true);
    expect(sp.isPeak(new Date("2026-12-02T14:00:00Z"), P)).toBe(false); // 21:00 VN
  });

  test("cấu hình nhà hàng ghi đè bảng thời lượng, trường thiếu dùng mặc định", async () => {
    RestaurantSetting.findOne.mockReturnValue({
      lean: () => Promise.resolve({ reservation: { seating: { durationRules: [{ maxGuests: 10, minutes: 60 }], busyNightExtraMinutes: 0 } } }),
    });
    const policy = await sp.loadSeatingPolicy();
    expect(sp.durationFor(4, VN("2026-12-04", "19:00"), policy)).toBe(60);
    expect(policy.guestPickBufferMinutes).toBe(30);
  });

  test("không đọc được cấu hình thì dùng mặc định", async () => {
    RestaurantSetting.findOne.mockReturnValue({ lean: () => Promise.reject(new Error("db down")) });
    const policy = await sp.loadSeatingPolicy();
    expect(policy.durationRules).toEqual(P.durationRules);
  });
});

describe("Lớp 2 - giữ bàn dự phòng giờ cao điểm", () => {
  const t = (id, area, capacity) => ({ _id: id, area, capacity });
  const hall = [t("h1", "hall", 2), t("h2", "hall", 4), t("h3", "hall", 4), t("h4", "hall", 6)];
  const vip = [t("v1", "vip", 10)];
  const all = [...hall, ...vip];

  test("giờ cao điểm: mỗi khu đủ lớn giữ 1 bàn cỡ 4 người", () => {
    const { bookable, held } = sp.holdSpareTables(all, all, VN("2026-12-02", "19:00"), P);
    expect(held.map((x) => x._id)).toEqual(["h2"]);
    expect(bookable.map((x) => x._id)).toEqual(["h1", "h3", "h4", "v1"]);
  });

  test("khu nhỏ (phòng VIP) không bị giữ bàn", () => {
    const { held } = sp.holdSpareTables(vip, all, VN("2026-12-02", "19:00"), P);
    expect(held).toEqual([]);
  });

  test("ngoài giờ cao điểm bán hết", () => {
    const { bookable, held } = sp.holdSpareTables(all, all, VN("2026-12-02", "14:00"), P);
    expect(held).toEqual([]);
    expect(bookable).toHaveLength(5);
  });

  test("khu chỉ còn 1 bàn trống giờ cao điểm thì bàn đó là dự phòng", () => {
    const { bookable, held } = sp.holdSpareTables([hall[3]], all, VN("2026-12-02", "19:00"), P);
    expect(bookable).toEqual([]);
    expect(held.map((x) => x._id)).toEqual(["h4"]);
  });

  test("gợi ý bàn thay thế: cùng khu trước, vừa đủ chỗ", () => {
    const tables = [t("a1", "hall", 6), t("a2", "garden", 4), t("a3", "hall", 4), t("a4", "hall", 2)];
    const occupied = new Set(["a1"]);
    const picks = sp.suggestAlternativeTables(tables, occupied, { guests: 4, preferArea: "hall", excludeIds: [] });
    expect(picks.map((x) => x._id)).toEqual(["a3", "a2"]);
  });
});

describe("Lớp 3 - cảnh báo sớm và gia hạn", () => {
  const session = { expectedEndTime: VN("2026-12-02", "20:00") };
  const timing = { cleanupMinutes: 15 };

  test("còn hơn 20 phút: bình thường", () => {
    expect(sp.classifyOverrun(session, VN("2026-12-02", "19:30"), null, P, timing).state).toBe("OK");
  });

  test("còn 15 phút, khách sau đến 20:30: sắp hết giờ nhưng chưa rủi ro", () => {
    const r = sp.classifyOverrun(session, VN("2026-12-02", "19:45"), { startAt: VN("2026-12-02", "20:30") }, P, timing);
    expect(r).toMatchObject({ state: "ENDING_SOON", risk: false, minutesLeft: 15, minutesUntilNext: 45 });
  });

  test("ngồi lố tới 20:20, khách sau đến 20:30: rủi ro vì chưa kịp dọn bàn", () => {
    const r = sp.classifyOverrun(session, VN("2026-12-02", "20:20"), { startAt: VN("2026-12-02", "20:30") }, P, timing);
    expect(r).toMatchObject({ state: "OVERDUE", risk: true, minutesLeft: -20 });
  });

  test("gia hạn tính từ giờ dự kiến nếu chưa quá giờ", () => {
    expect(sp.extendedEndTime(session, 30, VN("2026-12-02", "19:50"))).toEqual(VN("2026-12-02", "20:30"));
  });

  test("gia hạn tính từ bây giờ nếu đã ngồi lố", () => {
    expect(sp.extendedEndTime(session, 30, VN("2026-12-02", "20:10"))).toEqual(VN("2026-12-02", "20:40"));
  });
});
