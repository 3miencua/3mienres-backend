
const RestaurantSetting = require("../models/setting.model");
const { roundMoney } = require("../utils/money");
const DEFAULT_DEPOSIT = 200000;
const calcDeposit = ({paymentMode = "DEPOSIT", preOrderTotal=0, defaultDeposit=DEFAULT_DEPOSIT,}= {}) => {
  const total = Number(preOrderTotal);
  if(!Number.isFinite(total) || total < 0) {
throw new Error("Tong tien mon dat truoc khong hop le");
  }
  let deposit = DEFAULT_DEPOSIT;
  const parsedDeposit = Number(defaultDeposit);
  if (Number.isFinite(parsedDeposit) && parsedDeposit > 0) {
    deposit = roundMoney(parsedDeposit);
  }
    if(paymentMode === "FULL" && total > 0) {
      return roundMoney(total);
    }
    return deposit;
};
const getRestaurantPaymentSettings = async () => {
  let durationMinutes = 120;
  let defaultDeposit = 200000;
  let gracePeriodMinutes = 15;
  let bankInfo = {
    bankId: "MB",
    accountNo: "0988776655",
    accountName: "NHA HANG 3 MIEN CUA",
  };


  const settings = await RestaurantSetting.findOne();
  if (settings?.reservation) {
    durationMinutes = settings.reservation.defaultDurationMinutes || durationMinutes;
    if (Number.isFinite(settings.reservation.gracePeriodMinutes)) gracePeriodMinutes = settings.reservation.gracePeriodMinutes;
    if (settings.reservation.defaultDepositAmount !== undefined) {
      defaultDeposit = settings.reservation.defaultDepositAmount;
    }
  }
  if (settings?.bankAccount) bankInfo = settings.bankAccount;

  return { durationMinutes, defaultDeposit, gracePeriodMinutes, bankInfo };
};

// Tính số tiền cọc sẽ hoàn lại theo chính sách:
// - Hủy trước >= 24h: Hoàn lại 100% tiền cọc
// - Hủy cận ngày (<= 24h hoặc trong ngày): MẤT CỌC 100% (hoàn 0đ)
const calculateRefundAmount = (reservation, {now = new Date(), cancelledBy = "GUEST"} = {},) => {
  if (!reservation || reservation.depositStatus !== "PAID" || !reservation.depositAmount || reservation.depositAmount <= 0) {
    return 0;
  }
  if (cancelledBy === 'RESTAURANT') {
    return roundMoney(reservation.depositAmount);
  }
const startMs = new Date(reservation.startAt).getTime();
const nowMs = new Date(now).getTime();
const hoursBefore = (startMs - nowMs) / (1000*60*60);
  // Nếu hủy cận ngày (trước giờ hẹn <= 24 giờ hoặc trong ngày đặt bàn) => MẤT TOÀN BỘ CỌC
  if (hoursBefore >= 24) {
    return roundMoney(reservation.depositAmount);
  }
  if (hoursBefore >= 6) {
    return roundMoney(reservation.depositAmount * 0.5);
  }

  // Nếu hủy sớm hơn trước 24 giờ => Hoàn 100% tiền cọc
  return 0;
};

module.exports = {
  getRestaurantPaymentSettings,
  calculateRefundAmount,
  calcDeposit,
  DEFAULT_DEPOSIT,
};
