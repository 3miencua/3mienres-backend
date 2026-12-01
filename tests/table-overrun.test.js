jest.mock("../app/modules/reservation/reservation.model", () => ({ find: jest.fn() }));
jest.mock("../app/modules/dining-session/dining-session.model", () => ({ find: jest.fn() }));
jest.mock("../app/modules/setting/setting.model", () => ({ findOne: jest.fn() }));

const Reservation = require("../app/modules/reservation/reservation.model");
const DiningSession = require("../app/modules/dining-session/dining-session.model");
const RestaurantSetting = require("../app/modules/setting/setting.model");
const engine = require("../app/modules/table/table-engine");

const T = (hhmm) => new Date(`2026-12-05T${hhmm}:00+07:00`);
const timing = { cleanupMinutes: 15, overrunGuardMinutes: 15 };

describe("sessionBusyUntil - khách ngồi quá giờ", () => {
  test("chưa tới giờ dự kiến: bận tới giờ dự kiến + dọn bàn", () => {
    const busy = engine.sessionBusyUntil({ expectedEndTime: T("20:00") }, T("19:00"), timing);
    expect(busy).toEqual(T("20:15"));
  });

  test("đã ngồi lố 30 phút: vẫn bận, tính từ bây giờ + đệm + dọn bàn", () => {
    const busy = engine.sessionBusyUntil({ expectedEndTime: T("20:00") }, T("20:30"), timing);
    expect(busy).toEqual(T("21:00"));
  });

  test("thiếu expectedEndTime: bận vô thời hạn", () => {
    const busy = engine.sessionBusyUntil({}, T("20:30"), timing);
    expect(busy > T("23:59")).toBe(true);
  });
});

describe("getOccupiedTableIds - bàn ngồi lố và thời gian dọn bàn", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Reservation.find.mockResolvedValue([]);
    DiningSession.find.mockResolvedValue([]);
  });

  test("bàn có khách ngồi lố không bị coi là trống cho khách vào ngay", async () => {
    DiningSession.find.mockResolvedValue([{ expectedEndTime: T("20:00"), tables: ["b5"] }]);
    const busy = await engine.getOccupiedTableIds(T("20:40"), T("22:40"), null, { now: T("20:30"), timing });
    expect(busy.has("b5")).toBe(true);
  });

  test("bàn có khách ngồi lố vẫn nhận đặt cho khung giờ đủ xa", async () => {
    DiningSession.find.mockResolvedValue([{ expectedEndTime: T("20:00"), tables: ["b5"] }]);
    const busy = await engine.getOccupiedTableIds(T("21:00"), T("23:00"), null, { now: T("20:30"), timing });
    expect(busy.has("b5")).toBe(false);
  });

  test("đặt nối ngay sau giờ kết thúc của đơn trước bị chặn vì chưa dọn bàn", async () => {
    await engine.getOccupiedTableIds(T("20:00"), T("22:00"), null, { now: T("12:00"), timing });
    const q = Reservation.find.mock.calls[0][0];
    // Đơn trước kết thúc 20:00 → khung kiểm tra phải mở rộng về 19:45 để bắt được nó
    expect(q.endAt.$gt).toEqual(T("19:45"));
    expect(q.startAt.$lt).toEqual(T("22:15"));
  });

  test("không có cấu hình thì dùng mặc định 15 phút", async () => {
    RestaurantSetting.findOne.mockReturnValue({ lean: () => Promise.resolve(null) });
    await engine.getOccupiedTableIds(T("20:00"), T("22:00"));
    const q = Reservation.find.mock.calls[0][0];
    expect(q.endAt.$gt).toEqual(T("19:45"));
  });

  test("đọc thời gian dọn bàn từ cấu hình nhà hàng", async () => {
    RestaurantSetting.findOne.mockReturnValue({
      lean: () => Promise.resolve({ reservation: { cleanupMinutes: 30, overrunGuardMinutes: 10 } }),
    });
    await engine.getOccupiedTableIds(T("20:00"), T("22:00"));
    const q = Reservation.find.mock.calls[0][0];
    expect(q.endAt.$gt).toEqual(T("19:30"));
    expect(q.startAt.$lt).toEqual(T("22:30"));
  });
});
