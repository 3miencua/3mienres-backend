jest.mock("../app/modules/reservation/reservation.model", () => ({
  find: jest.fn(),
}));
jest.mock("../app/modules/setting/setting.model", () => ({
  findOne: jest.fn(),
}));
jest.mock("../app/core/realtime/socket", () => ({
  emitEvent: jest.fn(),
}));
jest.mock("../app/integrations/email/notifier", () => ({
  notifyReservationNoShow: jest.fn(),
}));
jest.mock("../app/modules/audit/audit.service", () => ({
  log: jest.fn(),
}));

const Reservation = require("../app/modules/reservation/reservation.model");
const RestaurantSetting = require("../app/modules/setting/setting.model");
const { emitEvent } = require("../app/core/realtime/socket");
const notifier = require("../app/integrations/email/notifier");
const { run: scanAndExpireNoShowReservations } = require("../app/workers/reservation-expiry.worker");

describe("Reservation Cron - scanAndExpireNoShowReservations", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("Không có đơn quá hạn -> trả về count 0", async () => {
    RestaurantSetting.findOne.mockResolvedValue({
      reservation: { gracePeriodMinutes: 15 },
    });
    Reservation.find.mockResolvedValue([]);

    const result = await scanAndExpireNoShowReservations();
    expect(result.count).toBe(0);
    expect(result.reservations).toEqual([]);
    expect(emitEvent).not.toHaveBeenCalled();
  });

  test("Có đơn CONFIRMED quá hạn -> chuyển sang NO_SHOW và giải phóng bàn", async () => {
    RestaurantSetting.findOne.mockResolvedValue({
      reservation: { gracePeriodMinutes: 15 },
    });

    const mockReservation = {
      _id: "res123",
      reservationCode: "RES-1001",
      customerName: "Nguyễn Văn A",
      customerPhone: "0901234567",
      customerEmail: "a@gmail.com",
      status: "CONFIRMED",
      startAt: new Date(Date.now() - 30 * 60000), // Quá hạn 30 phút trước
      tables: ["t1", "t2"],
      notes: "Gần cửa sổ",
      save: jest.fn().mockResolvedValue(true),
    };

    Reservation.find.mockResolvedValue([mockReservation]);

    const result = await scanAndExpireNoShowReservations();

    expect(result.count).toBe(1);
    expect(mockReservation.status).toBe("NO_SHOW");
    expect(mockReservation.tables).toEqual([]);
    expect(mockReservation.notes).toContain("[Hệ thống] Tự động hủy do khách không đến nhận bàn");
    expect(mockReservation.save).toHaveBeenCalled();
    expect(notifier.notifyReservationNoShow).toHaveBeenCalledWith(mockReservation);
    expect(emitEvent).toHaveBeenCalledWith("reservations:changed");
    expect(emitEvent).toHaveBeenCalledWith("tables:changed");
  });

  test("Xử lý lỗi kết nối DB mà không làm crash server", async () => {
    RestaurantSetting.findOne.mockRejectedValue(new Error("DB Connection Error"));

    const result = await scanAndExpireNoShowReservations();
    expect(result.count).toBe(0);
    expect(result.error).toBe("DB Connection Error");
  });
});
