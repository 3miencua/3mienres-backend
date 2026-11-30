jest.mock("../app/models/dining-session.model", () => ({ findById: jest.fn(), find: jest.fn() }));
jest.mock("../app/models/reservation.model", () => ({ find: jest.fn() }));
jest.mock("../app/models/table.model", () => ({ find: jest.fn() }));
jest.mock("../app/models/setting.model", () => ({ findOne: jest.fn() }));
jest.mock("../app/socket", () => ({ emitEvent: jest.fn() }));
jest.mock("../app/utils/audit", () => ({ logAction: jest.fn() }));

const DiningSession = require("../app/models/dining-session.model");
const Reservation = require("../app/models/reservation.model");
const Table = require("../app/models/table.model");
const RestaurantSetting = require("../app/models/setting.model");
const ctrl = require("../app/controllers/dining-session.controller");

// Chuỗi query giả: .sort().select() hoặc .select() rồi await
const chain = (value) => {
  const q = { sort: () => q, select: () => q, populate: () => q, then: (ok, fail) => Promise.resolve(value).then(ok, fail) };
  return q;
};

const mockRes = () => {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
};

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
    const res = mockRes();
    const next = jest.fn();
    await ctrl.extendSession({ params: { id: "s1" }, body: { minutes: 30 } }, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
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
    const res = mockRes();
    await ctrl.extendSession({ params: { id: "s1" }, body: { minutes: 30 } }, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(409);
    const body = res.json.mock.calls[0][0];
    expect(body.data.conflicts[0].alternatives.map((t) => t.tableNumber)).toEqual(["B6", "G1"]);
    expect(session.expectedEndTime).toBe(before);
    expect(session.save).not.toHaveBeenCalled();
  });

  test("số phút không hợp lệ bị từ chối", async () => {
    const next = jest.fn();
    await ctrl.extendSession({ params: { id: "s1" }, body: { minutes: 999 } }, mockRes(), next);
    expect(next.mock.calls[0][0].statusCode).toBe(400);
  });

  test("phiên đã kết thúc thì không gia hạn", async () => {
    session.status = "COMPLETED";
    const next = jest.fn();
    await ctrl.extendSession({ params: { id: "s1" }, body: {} }, mockRes(), next);
    expect(next.mock.calls[0][0].statusCode).toBe(409);
  });
});
