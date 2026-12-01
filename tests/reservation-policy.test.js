const { calcDeposit, DEFAULT_DEPOSIT, calculateRefundAmount } = require("../app/services/reservation-policy");

// NHÓM 1: Kiểm tra hàm tính tiền cọc
describe("calcDeposit - Chính sách cọc đặt bàn (PLAN §9)", () => {
  test("mặc định trả về 200.000đ khi không truyền tham số", () => {
    const amount = calcDeposit();
    expect(amount).toBe(200000);
    expect(amount).toBe(DEFAULT_DEPOSIT);
  });

  test("chế độ DEPOSIT có đặt món trước vẫn cọc cố định 200.000đ", () => {
    const amount = calcDeposit({ paymentMode: "DEPOSIT", preOrderTotal: 850000 });
    expect(amount).toBe(200000);
  });

  test("dùng mức cọc tùy chỉnh từ cấu hình nhà hàng nếu hợp lệ", () => {
    const amount = calcDeposit({ defaultDeposit: 300000 });
    expect(amount).toBe(300000);
  });

  test("chế độ FULL trả 100% tiền món, nếu không có món thì fallback về 200.000đ", () => {
    expect(calcDeposit({ paymentMode: "FULL", preOrderTotal: 650000 })).toBe(650000);
    expect(calcDeposit({ paymentMode: "FULL", preOrderTotal: 0 })).toBe(200000);
  });

  test("ném lỗi khi preOrderTotal âm hoặc không phải số", () => {
    expect(() => calcDeposit({ preOrderTotal: -5000 })).toThrow();
    expect(() => calcDeposit({ preOrderTotal: "abc" })).toThrow();
  });
});

// NHÓM 2: Kiểm tra hàm tính tiền hoàn (đứng ngang hàng với Nhóm 1)
describe("calculateRefundAmount - Chính sách hoàn tiền 3 mốc (PLAN §3.4)", () => {
  const baseReservation = {
    depositStatus: "PAID",
    depositAmount: 200000,
    startAt: "2026-12-10T18:00:00+07:00",
  };

  test("hủy trước >= 24 giờ được hoàn 100% (200.000đ)", () => {
    const refund = calculateRefundAmount(baseReservation, {
      now: "2026-12-09T18:00:00+07:00", // đúng 24 tiếng trước giờ ăn
    });
    expect(refund).toBe(200000);
  });

  test("hủy trước từ 6 đến dưới 24 giờ được hoàn 50% (100.000đ)", () => {
    const refund = calculateRefundAmount(baseReservation, {
      now: "2026-12-10T08:00:00+07:00", // 10 tiếng trước giờ ăn
    });
    expect(refund).toBe(100000);
  });

  test("hủy sát giờ (< 6 giờ) mất cọc (0đ)", () => {
    const refund = calculateRefundAmount(baseReservation, {
      now: "2026-12-10T15:00:00+07:00", // 3 tiếng trước giờ ăn
    });
    expect(refund).toBe(0);
  });

  test("nhà hàng hủy sát giờ vẫn phải hoàn 100% cho khách", () => {
    const refund = calculateRefundAmount(baseReservation, {
      now: "2026-12-10T17:30:00+07:00", // sát giờ 30 phút
      cancelledBy: "RESTAURANT",
    });
    expect(refund).toBe(200000);
  });
});