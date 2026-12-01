jest.mock("../app/modules/dining-session/dining-session.model", () => ({ findById: jest.fn(), find: jest.fn() }));
jest.mock("../app/modules/reservation/reservation.model", () => ({ find: jest.fn() }));
jest.mock("../app/modules/table/table.model", () => ({ find: jest.fn() }));
jest.mock("../app/modules/setting/setting.model", () => ({ findOne: jest.fn() }));
jest.mock("../app/core/realtime/socket", () => ({ emitEvent: jest.fn() }));
jest.mock("../app/modules/audit/audit.service", () => ({ log: jest.fn() }));

const DiningSession = require("../app/modules/dining-session/dining-session.model");
const Reservation = require("../app/modules/reservation/reservation.model");
const Table = require("../app/modules/table/table.model");
const RestaurantSetting = require("../app/modules/setting/setting.model");
const service = require("../app/modules/dining-session/dining-session.service");

// Chuỗi query giả: .sort().select() hoặc .select() rồi await
const chain = (value) => {
  const q = { sort: () => q, select: () => q, populate: () => q, then: (ok, fail) => Promise.resolve(value).then(ok, fail) };
  return q;
};

const actor = { _id: "u1", role: "staff" };

describe("PATCH /dining-sessions/:id/extend", () => {
  let session;
  beforeEach(() => {
    jest.clearAllMocks();
    RestaurantSetting.findOne.mockReturnValue({ lean: () => Promise.resolve(null) });
    session = {
      _id: "s1",
      sessionCode: "SES-1",
      status: "ACTIVE",
      tables: ["b5"],
      expectedEndTime: new Date(Date.now() + 10 * 60000),
      save: jest.fn().mockResolvedValue(true),
    };
    DiningSession.findById.mockResolvedValue(session);
  });

  test("không vướng đơn nào: gia hạn thêm 30 phút", async () => {
    Reservation.find.mockReturnValue(chain([]));
    const before = session.expectedEndTime.getTime();
    const result = await service.extend(actor, "s1", 30);
    expect(result.minutes).toBe(30);
    expect(session.expectedEndTime.getTime()).toBe(before + 30 * 60000);
    expect(session.save).toHaveBeenCalled();
  });

  test("vướng đơn kế tiếp: trả 409 kèm bàn thay thế, không đổi giờ", async () => {
    const nextRes = {
      _id: "r9",
      reservationCode: "RES-9",
      guestsCount: 4,
      startAt: new Date(Date.now() + 40 * 60000),
      endAt: new Date(Date.now() + 145 * 60000),
      tables: ["b5"],
    };
    Reservation.find.mockReturnValueOnce(chain([nextRes])).mockResolvedValue([]); // lần sau: getOccupiedTableIds
    DiningSession.find.mockResolvedValue([]);
    Table.find.mockReturnValue(
      chain([
        { _id: "b5", tableNumber: "B5", capacity: 4, area: "hall" },
        { _id: "b6", tableNumber: "B6", capacity: 4, area: "hall" },
        { _id: "g1", tableNumber: "G1", capacity: 6, area: "garden" },
      ])
    );
    const before = session.expectedEndTime;
    const err = await service.extend(actor, "s1", 30).catch((e) => e);
    expect(err.statusCode).toBe(409);
    expect(err.code).toBe("SESSION_CONFLICT");
    expect(err.details.conflicts[0].alternatives.map((t) => t.tableNumber)).toEqual(["B6", "G1"]);
    expect(session.expectedEndTime).toBe(before);
    expect(session.save).not.toHaveBeenCalled();
  });

  test("số phút không hợp lệ bị từ chối", async () => {
    await expect(service.extend(actor, "s1", 999)).rejects.toMatchObject({ statusCode: 400 });
  });

  test("phiên đã kết thúc thì không gia hạn", async () => {
    session.status = "COMPLETED";
    await expect(service.extend(actor, "s1", undefined)).rejects.toMatchObject({ statusCode: 409 });
  });
});
