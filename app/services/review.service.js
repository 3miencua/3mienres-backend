const mongoose = require("mongoose");
const Review = require("../models/review.model");
const Dish = require("../models/dish.model");
const AppError = require("../errors/app-error");
const { getPagination } = require("../utils/pagination");

// Tính lại điểm trung bình của món từ các đánh giá đang hiển thị
async function recalculateDishRating(dishId) {
  const [stats] = await Review.aggregate([
    { $match: { dish: new mongoose.Types.ObjectId(String(dishId)), status: "VISIBLE" } },
    { $group: { _id: null, avg: { $avg: "$rating" }, count: { $sum: 1 } } },
  ]);
  await Dish.updateOne(
    { _id: dishId },
    { ratingAverage: stats ? Number(stats.avg.toFixed(1)) : 5.0, ratingCount: stats ? stats.count : 0 },
  );
}

const populateFull = (query) =>
  query.populate("user", "name email phone avatar").populate("dish", "name image price category slug").populate("reply.repliedBy", "name role");

const findOrFail = async (id) => {
  const review = await Review.findById(id);
  if (!review) throw AppError.of("NOT_FOUND", "Không tìm thấy đánh giá này");
  return review;
};

// Mỗi khách chỉ có 1 đánh giá cho 1 món: đánh giá lại thì ghi đè
exports.upsert = async (userId, { dishId, rating, comment, images = [] }) => {
  if (!(await Dish.exists({ _id: dishId }))) throw AppError.of("DISH_NOT_FOUND", "Món ăn này không tồn tại");

  const review = await Review.findOneAndUpdate(
    { user: userId, dish: dishId },
    { rating, comment: comment || "", images, status: "VISIBLE" },
    { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true },
  );
  await recalculateDishRating(dishId);
  return populateFull(Review.findById(review._id));
};

exports.listByDish = (dishId) =>
  Review.find({ dish: dishId, status: "VISIBLE" })
    .populate("user", "name avatar")
    .populate("reply.repliedBy", "name role")
    .sort({ createdAt: -1 });

exports.list = async (query) => {
  const filter = {};
  if (query.rating) filter.rating = query.rating;
  if (query.status) filter.status = query.status;
  if (query.dishId) filter.dish = query.dishId;

  const { page, limit, skip } = getPagination(query);
  const [total, items] = await Promise.all([
    Review.countDocuments(filter),
    populateFull(Review.find(filter)).sort({ createdAt: -1 }).skip(skip).limit(limit),
  ]);
  return { items, page, limit, total };
};

exports.reply = async (id, actor, replyComment) => {
  const review = await findOrFail(id);
  review.reply = { comment: replyComment, repliedAt: new Date(), repliedBy: actor ? actor._id : null };
  await review.save();
  return populateFull(Review.findById(review._id));
};

exports.setStatus = async (id, status) => {
  const review = await findOrFail(id);
  review.status = status || (review.status === "VISIBLE" ? "HIDDEN" : "VISIBLE");
  await review.save();
  await recalculateDishRating(review.dish);
  return review;
};

exports.remove = async (id) => {
  const review = await findOrFail(id);
  await review.deleteOne();
  await recalculateDishRating(review.dish);
};
exports.listFeaturedWithImages = async (limit = 6) => {
  return Review.find({
    status: "VISIBLE",
    rating: { $gte: 4 },
    "images.0": { $exists: true }, // Mẹo MongoDB: mảng images có ít nhất 1 phần tử!
  })
    .populate("user", "name")
    .populate("dish", "name slug image")
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();
};
exports.stats = async () => {
  const rows = await Review.aggregate([{ $group: { _id: { rating: "$rating", status: "$status" }, count: { $sum: 1 } } }]);
  const starCounts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let totalReviews = 0;
  let sumRating = 0;
  let visibleCount = 0;
  let hiddenCount = 0;
  for (const { _id, count } of rows) {
    totalReviews += count;
    sumRating += _id.rating * count;
    if (starCounts[_id.rating] !== undefined) starCounts[_id.rating] += count;
    if (_id.status === "VISIBLE") visibleCount += count;
    if (_id.status === "HIDDEN") hiddenCount += count;
  }
  return {
    totalReviews,
    avgRating: totalReviews > 0 ? Number((sumRating / totalReviews).toFixed(1)) : 5.0,
    visibleCount,
    hiddenCount,
    starCounts,
  };
};
