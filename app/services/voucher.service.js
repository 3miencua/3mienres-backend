const Voucher = require("../models/voucher.model");
const AppError = require("../errors/app-error");
const { roundMoney } = require("../utils/money");
const { getPagination, buildSearchFilter } = require("../utils/pagination");
const { escapeRegex } = require("../utils/escapeRegex");

// Số tiền giảm của voucher cho một giá trị đơn hàng (dùng chung với hóa đơn)
const computeDiscount = (voucher, orderValue) => {
  if (orderValue < voucher.minOrderValue) return 0;
  if (voucher.type === "FIXED") return Math.min(voucher.value, orderValue);
  const raw = (orderValue * voucher.value) / 100;
  return voucher.maxDiscount > 0 ? Math.min(raw, voucher.maxDiscount) : raw;
};
exports.computeDiscount = computeDiscount;

// Dùng voucher khi đặt bàn: tăng lượt dùng nguyên tử (không vượt usageLimit khi nhiều người cùng dùng).
// Mã không hợp lệ thì trả null (đặt bàn vẫn tiếp tục, chỉ không được giảm).
exports.redeem = async (code, orderValue) => {
  const now = new Date();
  const voucher = await Voucher.findOneAndUpdate(
    {
      code: String(code).trim().toUpperCase(),
      isActive: true,
      startDate: { $lte: now },
      endDate: { $gte: now },
      $or: [{ usageLimit: 0 }, { $expr: { $lt: ["$usedCount", "$usageLimit"] } }],
    },
    { $inc: { usedCount: 1 } },
    { new: true },
  );
  if (!voucher) return null;
  return { code: voucher.code, discount: roundMoney(computeDiscount(voucher, orderValue)) };
};

exports.create = async (data) => {
  if (await Voucher.exists({ code: data.code })) throw AppError.of("DUPLICATE_VALUE", `Mã voucher '${data.code}' đã tồn tại`);
  return Voucher.create({
    ...data,
    minOrderValue: data.minOrderValue || 0,
    maxDiscount: data.maxDiscount || 0,
    startDate: data.startDate || new Date(),
    usageLimit: data.usageLimit || 0,
  });
};

exports.list = async (query) => {
  const filter = buildSearchFilter(query.search && escapeRegex(query.search), ["code", "title"]) || {};
  const { page, limit, skip } = getPagination(query);
  const [total, items] = await Promise.all([
    Voucher.countDocuments(filter),
    Voucher.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
  ]);
  return { items, page, limit, total };
};

// Kiểm tra mã & tính tiền giảm (công khai để khách / POS kiểm tra)
exports.check = async ({ code, orderValue = 0 }) => {
  const voucher = await Voucher.findOne({ code });
  if (!voucher) throw AppError.of("VOUCHER_INVALID", "Mã voucher không tồn tại");
  if (!voucher.isActive) throw AppError.of("VOUCHER_INVALID", "Voucher đã bị vô hiệu hóa");

  const now = new Date();
  if (now < voucher.startDate || now > voucher.endDate) throw AppError.of("VOUCHER_INVALID", "Voucher đã hết hạn hoặc chưa bắt đầu");
  if (voucher.usageLimit > 0 && voucher.usedCount >= voucher.usageLimit) throw AppError.of("VOUCHER_INVALID", "Voucher đã hết lượt sử dụng");

  return {
    voucher: { code: voucher.code, title: voucher.title, type: voucher.type },
    discount: roundMoney(computeDiscount(voucher, orderValue)),
  };
};

exports.listPublic = async ({ scope } = {}) => {
  const now = new Date();
  const filter = {
    isActive: true,
    deletedAt: null,
    startDate: { $lte: now },
    endDate: { $gte: now },
    $or: [{ usageLimit: 0 }, { $expr: { $lt: ["$usedCount", "$usageLimit"] } }],
  };
  if (scope && scope !== "ALL") {
    filter.scope = { $in: ["ALL", scope] };
  }
  return Voucher.find(filter).sort({ endDate: 1 }).lean();
};