const mongoose = require("mongoose");

const settingSchema = new mongoose.Schema(
  {
    restaurantName: {
      type: String,
      default: "Nhà hàng 3 Miền Cua",
    },
    hotline: {
      type: String,
      default: "1900 1234",
    },
    address: {
      type: String,
      default: "123 Đường 3 Tháng 2, Phường 11, Quận 10, TP. Hồ Chí Minh",
    },
    // Cấu hình Chuyển khoản ngân hàng VietQR
    bankAccount: {
      bankId: { type: String, default: "MB" }, // MBBank, VCB, ICB, ACB...
      accountNo: { type: String, default: "0988776655" },
      accountName: { type: String, default: "NHA HANG 3 MIEN CUA" },
    },
    reservation: {
      defaultDurationMinutes: { type: Number, default: 120 },
      gracePeriodMinutes: { type: Number, default: 15 },
      cleanupMinutes: { type: Number, default: 15, min: 0 }, // Thời gian dọn bàn giữa 2 lượt khách
      overrunGuardMinutes: { type: Number, default: 15, min: 0 }, // Khách ngồi lố: coi bàn còn bận thêm ít nhất bấy nhiêu phút tính từ bây giờ
      maxAdvanceDays: { type: Number, default: 30 },
      defaultDepositAmount: { type: Number, default: 100000 }, // Tiền cọc mặc định 100k
      // Chính sách chống khách ngồi lố (utils/seating-policy.js). Thiếu trường nào thì dùng mặc định trong code.
      seating: {
        durationRules: [{ _id: false, maxGuests: Number, minutes: Number }], // VD: [{2,90},{4,105},{8,120}]
        largePartyMinutes: Number,
        peakStartHour: Number,
        peakEndHour: Number,
        busyNightDays: [Number],
        busyNightExtraMinutes: Number,
        guestPickBufferMinutes: Number,
        sparePerAreaAtPeak: Number,
        spareCapacity: Number,
        minAreaTablesForSpare: Number,
        overrunWarnMinutes: Number,
        lookaheadMinutes: Number,
        extendStepMinutes: Number,
        maxExtendMinutes: Number,
      },
    },
    // Chính sách hoàn cọc khi khách hủy
    refund: {
      fullRefundHours: { type: Number, default: 24 }, // Hủy trước >= 24h → hoàn 100%
      partialRefundHours: { type: Number, default: 2 }, // Hủy trước >= 2h → hoàn %
      partialRefundPercent: { type: Number, default: 50 }, // % hoàn ở mức partial
    },
    table: {
      maxSingleTableCapacity: { type: Number, default: 20 },
      allowCombination: { type: Boolean, default: true },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("RestaurantSetting", settingSchema);
