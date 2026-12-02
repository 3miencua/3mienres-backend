const SetMenu = require("../models/set-menu.model");
const Dish = require("../models/dish.model");
const AppError = require("../errors/app-error");
const slugify = require("../utils/slugify");

const withDishes = (q) => q.populate("items.dish", "name price image region status");

exports.list = async ({ activeOnly = false } = {}) => {
    const filter = { deletedAt: null };
    if (activeOnly) filter.isActive = true;
    return withDishes(SetMenu.find(filter)).sort({ createdAt: -1 });
};

exports.create = async (data) => {
    const slug = slugify(data.name);
    if (await SetMenu.exists({ $or: [{ name: data.name }, { slug }] })) {
        throw AppError.of("DUPLICATE_VALUE", `Mâm cơm '${data.name}' đã tồn tại`);
    }
    const dishIds = data.items.map((i) => i.dish);
    const count = await Dish.countDocuments({ _id: { $in: dishIds } });
    if (count < new Set(dishIds).size) {
        throw AppError.of("DISH_NOT_FOUND", "Có món ăn trong mâm cơm không tồn tại");
    }

    const created = await SetMenu.create({ ...data, slug });
    return withDishes(SetMenu.findById(created._id));
};
exports.update = async (id, data) => {
    const { version, ...changes } = data;
    const doc = await SetMenu.findOne({ _id: id, deletedAt: null });
    if (!doc) throw AppError.of("NOT_FOUND", "Không tìm thấy mâm cơm");
    // Khóa lạc quan: kiểm tra phiên bản trước khi ghi đè
    if (version !== undefined && doc.__v !== Number(version)) {
        throw AppError.of("CONFLICT", "Mâm cơm vừa được người khác cập nhật. Vui lòng tải lại trang!");
    }

    if (changes.name && changes.name !== doc.name) doc.slug = slugify(changes.name);
    Object.assign(doc, changes);
    await doc.save();
    return withDishes(SetMenu.findById(doc._id));
};

exports.remove = async (id) => {
    const doc = await SetMenu.findOne({ _id: id, deletedAt: null });
    if (!doc) throw AppError.of("NOT_FOUND", "Không tìm thấy mâm cơm");

    const ts = Date.now();
    doc.isActive = false;
    doc.deletedAt = new Date();
    doc.name = `${doc.name} (deleted ${ts})`;
    doc.slug = `${doc.slug}-deleted-${ts}`;
    await doc.save();
    return doc;
};