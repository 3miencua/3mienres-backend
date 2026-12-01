const Category = require("./category.model");
const Dish = require("../dish/dish.model");
const AppError = require("../../core/errors/app-error");
const slugify = require("../../utils/slugify");
const { escapeRegex } = require("../../utils/escapeRegex");

exports.list = () => Category.find({ isActive: true }).sort({ name: 1 });

exports.getBySlug = async (slug) => {
  const category = await Category.findOne({ slug });
  if (!category) throw AppError.of("NOT_FOUND", "Không tìm thấy danh mục này");
  return category;
};

exports.create = async ({ name, description, image }) => {
  const slug = slugify(name);
  const existing = await Category.findOne({
    $or: [{ name: { $regex: new RegExp(`^${escapeRegex(name.trim())}$`, "i") } }, { slug }],
  });
  if (existing) throw AppError.of("DUPLICATE_VALUE", `Danh mục '${name}' đã tồn tại trên hệ thống`);

  return Category.create({
    name: name.trim(),
    slug,
    description: description || "",
    image: image || "default-category.jpg",
  });
};

exports.update = async (id, { name, description, image, isActive }) => {
  const category = await Category.findById(id);
  if (!category) throw AppError.of("NOT_FOUND", "Không tìm thấy danh mục để cập nhật");

  if (name && name.trim().toLowerCase() !== category.name.toLowerCase()) {
    const newSlug = slugify(name);
    const duplicate = await Category.findOne({ slug: newSlug, _id: { $ne: id } });
    if (duplicate) throw AppError.of("DUPLICATE_VALUE", `Tên danh mục '${name}' đã được sử dụng`);
    category.name = name.trim();
    category.slug = newSlug;
  }
  if (description !== undefined) category.description = description;
  if (image !== undefined) category.image = image;
  if (isActive !== undefined) category.isActive = isActive;

  await category.save();
  return category;
};

exports.remove = async (id) => {
  const category = await Category.findById(id);
  if (!category) throw AppError.of("NOT_FOUND", "Không tìm thấy danh mục để xóa");

  const dishCount = await Dish.countDocuments({ category: id });
  if (dishCount > 0) throw AppError.of("CONFLICT", `Không thể xóa danh mục này vì đang chứa ${dishCount} món ăn!`);

  await Category.findByIdAndDelete(id);
};
