const Area = require("./area.model");
const Table = require("../table/table.model");
const AppError = require("../../core/errors/app-error");
const { escapeRegex } = require("../../utils/escapeRegex");

const nameRegex = (name) => ({ $regex: new RegExp(`^${escapeRegex(name.trim())}$`, "i") });

exports.list = () => Area.find({ isActive: true }).sort({ createdAt: 1 });

exports.create = async ({ name, description }) => {
  const existing = await Area.findOne({ name: nameRegex(name) });
  if (existing) throw AppError.of("DUPLICATE_VALUE", `Khu vực '${name}' đã tồn tại trên hệ thống`);
  return Area.create({ name: name.trim(), description: description ? description.trim() : "", isActive: true });
};

exports.update = async (id, { name, description, isActive }) => {
  const area = await Area.findById(id);
  if (!area) throw AppError.of("NOT_FOUND", "Không tìm thấy khu vực để cập nhật");

  if (name && name.trim().toLowerCase() !== area.name.toLowerCase()) {
    const duplicate = await Area.findOne({ name: nameRegex(name), _id: { $ne: id } });
    if (duplicate) throw AppError.of("DUPLICATE_VALUE", `Tên khu vực '${name}' đã được sử dụng`);
    area.name = name.trim();
  }
  if (description !== undefined) area.description = description.trim();
  if (isActive !== undefined) area.isActive = isActive;
  await area.save();
  return area;
};

exports.remove = async (id) => {
  const area = await Area.findById(id);
  if (!area) throw AppError.of("NOT_FOUND", "Không tìm thấy khu vực để xóa");

  // Không cho xóa khu vực còn bàn để tránh dữ liệu mồ côi
  const tablesCount = await Table.countDocuments({ area: id });
  if (tablesCount > 0) {
    throw AppError.of(
      "CONFLICT",
      `Không thể xóa khu vực này vì hiện đang có ${tablesCount} bàn ăn thuộc khu vực này. Vui lòng di chuyển hoặc xóa các bàn trước!`,
    );
  }
  await Area.findByIdAndDelete(id);
};
