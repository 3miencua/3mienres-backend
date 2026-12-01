const Rank = require("./rank.model");
const User = require("../user/user.model");
const AppError = require("../../core/errors/app-error");
const { escapeRegex } = require("../../utils/escapeRegex");

const nameRegex = (name) => ({ $regex: new RegExp(`^${escapeRegex(name.trim())}$`, "i") });

exports.list = () => Rank.find({ isActive: true }).sort({ minSpent: 1 });

// Hạng hiện tại của khách + hạng kế tiếp và số tiền còn thiếu để thăng hạng
exports.getMine = async (userId) => {
  const user = await User.findById(userId).populate("rank");
  if (!user) throw AppError.of("NOT_FOUND", "Không tìm thấy thông tin tài khoản");

  const allRanks = await Rank.find({ isActive: true }).sort({ minSpent: 1 });
  const totalSpent = user.totalSpent || 0;
  const nextRank = allRanks.find((r) => r.minSpent > totalSpent) || null;

  return {
    totalSpent,
    currentRank: user.rank || allRanks[0] || null,
    nextRank,
    amountToNextRank: nextRank ? nextRank.minSpent - totalSpent : 0,
  };
};

exports.create = async ({ name, minSpent, discountPercent, icon, description }) => {
  if (await Rank.exists({ name: nameRegex(name) })) throw AppError.of("DUPLICATE_VALUE", `Hạng thành viên '${name}' đã tồn tại`);
  return Rank.create({
    name,
    minSpent,
    discountPercent,
    icon: icon || "default-rank.png",
    description: description || "",
    isActive: true,
  });
};

exports.update = async (id, changes) => {
  const rank = await Rank.findById(id);
  if (!rank) throw AppError.of("NOT_FOUND", "Không tìm thấy hạng thành viên");

  if (changes.name && changes.name.toLowerCase() !== rank.name.toLowerCase()) {
    if (await Rank.exists({ name: nameRegex(changes.name), _id: { $ne: id } })) {
      throw AppError.of("DUPLICATE_VALUE", `Tên hạng '${changes.name}' đã tồn tại`);
    }
  }
  Object.assign(rank, changes);
  await rank.save();
  return rank;
};

exports.remove = async (id) => {
  const deleted = await Rank.findByIdAndDelete(id);
  if (!deleted) throw AppError.of("NOT_FOUND", "Không tìm thấy hạng thành viên để xóa");
};
