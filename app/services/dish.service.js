const mongoose = require("mongoose");
const Dish = require("../models/dish.model");
const Category = require("../models/category.model");
const Order = require("../models/order.model");
const Reservation = require("../models/reservation.model");
const AppError = require("../errors/app-error");
const slugify = require("../utils/slugify");
const { escapeRegex } = require("../utils/escapeRegex");
const { getPagination, buildSearchFilter } = require("../utils/pagination");

const withCategory = (query, fields = "name slug") => query.populate("category", fields);

const assertCategory = async (categoryId) => {
  if (!(await Category.exists({ _id: categoryId }))) throw AppError.of("NOT_FOUND", "Danh mục món ăn được chọn không tồn tại");
};

const findOrFail = async (id) => {
  const dish = await Dish.findById(id);
  if (!dish) throw AppError.of("DISH_NOT_FOUND");
  return dish;
};

exports.list = async (query) => {
  const filter = {};
  if (query.category) filter.category = query.category;
  if (query.region) filter.region = query.region;
  if (query.status) filter.status = query.status;
  if (query.channel) filter.channels = query.channel;
  Object.assign(filter, buildSearchFilter(query.search && escapeRegex(query.search), ["name", "description", "region"]));

  const { page, limit, skip } = getPagination(query);
  const [total, items] = await Promise.all([
    Dish.countDocuments(filter),
    withCategory(Dish.find(filter)).sort({ createdAt: -1 }).skip(skip).limit(limit),
  ]);
  return { items, page, limit, total };
};

// Tìm theo slug; chấp nhận cả slug cũ chưa chuẩn, tên món hoặc id để link cũ không chết
exports.getBySlug = async (param) => {
  const raw = decodeURIComponent(param || "").trim();
  const conditions = [{ slug: raw }, { slug: slugify(raw) }, { name: { $regex: new RegExp(`^${escapeRegex(raw)}$`, "i") } }];
  if (mongoose.Types.ObjectId.isValid(raw)) conditions.push({ _id: raw });

  const dish = await withCategory(Dish.findOne({ $or: conditions }), "name slug description");
  if (!dish) throw AppError.of("DISH_NOT_FOUND");
  return dish;
};

exports.getById = async (id) => {
  const dish = await withCategory(Dish.findById(id), "name slug description");
  if (!dish) throw AppError.of("DISH_NOT_FOUND");
  return dish;
};

exports.create = async (data) => {
  await assertCategory(data.category);
  const slug = slugify(data.name);
  const dishStatus = data.status || "AVAILABLE";
  if (await Dish.exists({ $or: [{ name: data.name }, { slug }] })) {
    throw AppError.of("DUPLICATE_VALUE", `Món ăn '${data.name}' đã tồn tại trong thực đơn`);
  }

  const dish = await Dish.create({
    ...data,
    slug,
    description: data.description || `Món ăn đặc sản ${data.name} chuẩn vị miền ${data.region} thơm ngon, đậm đà.`,
    image: data.image || "", // rỗng: FE hiện ảnh skeleton
    images: data.images || [],
    isFeatured: Boolean(data.isFeatured),
    status: dishStatus,
    channels: data.channels || ["DINE_IN", "TAKEAWAY"],
    availability: dishStatus === "AVAILABLE",
  });
  return withCategory(Dish.findById(dish._id));
};

exports.update = async (id, changes) => {
  const dish = await findOrFail(id);
  const { name, category, description, image, images, ...rest } = changes;

  if (name && name.toLowerCase() !== dish.name.toLowerCase()) {
    const slug = slugify(name);
    if (await Dish.exists({ slug, _id: { $ne: id } })) throw AppError.of("DUPLICATE_VALUE", `Tên món '${name}' đã tồn tại`);
    dish.name = name;
    dish.slug = slug;
  }
  if (category) {
    await assertCategory(category);
    dish.category = category;
  }
  // Chuỗi rỗng = giữ nguyên
  if (description) dish.description = description;
  if (image) dish.image = image;
  if (images && images.length > 0) dish.images = images;
  Object.assign(dish, rest);
  if (rest.status) {
    dish.availability = rest.status === "AVAILABLE";
  } else if (rest.availability !== undefined) {
    dish.status = rest.availability ? "AVAILABLE" : "SOLD_OUT";
  }
  await dish.save();
  return withCategory(Dish.findById(dish._id));
};

exports.toggleAvailability = async (id) => {
  const dish = await findOrFail(id);
  dish.availability = !dish.availability;
  dish.status = dish.availability ? "AVAILABLE" : "SOLD_OUT";
  await dish.save();
  return dish;
};

// Chỉ xóa được món chưa từng phát sinh trong đơn gọi món / đặt trước
exports.remove = async (id) => {
  const dish = await findOrFail(id);
  const [orderCount, reservationCount] = await Promise.all([
    Order.countDocuments({ "items.dish": id }),
    Reservation.countDocuments({ "preOrderDishes.dish": id }),
  ]);
  if (orderCount > 0 || reservationCount > 0) {
    throw AppError.of(
      "CONFLICT",
      `Không thể xóa món '${dish.name}' vì món đã từng phát sinh trong ${orderCount} đơn gọi món và ${reservationCount} đơn đặt bàn. Để ngừng phục vụ, bạn hãy chuyển trạng thái món sang "HẾT HÀNG".`,
    );
  }
  await dish.deleteOne();
  await r2.deleteObject(dish.image);
  return dish;
};
