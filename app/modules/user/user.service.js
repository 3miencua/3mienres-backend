const User = require("./user.model");
const AppError = require("../../core/errors/app-error");
const { revokeAllForUser } = require("../auth/refresh-token.service");
const { getPagination, buildSearchFilter } = require("../../utils/pagination");
const { escapeRegex } = require("../../utils/escapeRegex");

const STAFF_ROLES = ["staff", "manager", "admin"];

const findOrFail = async (id, query = (q) => q) => {
  const user = await query(User.findById(id));
  if (!user) throw AppError.of("NOT_FOUND", "Không tìm thấy tài khoản");
  return user;
};

const assertPhoneFree = async (phone, exceptId) => {
  if (await User.exists({ phone, _id: { $ne: exceptId } })) {
    throw AppError.of("DUPLICATE_VALUE", "Số điện thoại này đã được sử dụng", [{ field: "phone", message: "Số điện thoại này đã được sử dụng" }]);
  }
};

// ---------- Hồ sơ cá nhân ----------

exports.updateMe = async (userId, { name, phone, avatar, addresses }) => {
  const user = await findOrFail(userId);
  if (name) user.name = name;
  if (avatar) user.avatar = avatar;
  if (phone && phone !== user.phone) {
    await assertPhoneFree(phone, user._id);
    user.phone = phone;
  }
  if (addresses) {
    user.addresses = addresses.map((a, i) => ({
      title: a.title || `Địa chỉ ${i + 1}`,
      addressDetail: a.addressDetail || "",
      ward: a.ward || "",
      district: a.district || "",
      city: a.city || "",
      isDefault: !!a.isDefault,
    }));
  }
  await user.save();
  user.password = undefined;
  return user;
};

exports.changePassword = async (userId, { currentPassword, newPassword }) => {
  const user = await findOrFail(userId, (q) => q.select("+password"));
  if (!(await user.comparePassword(currentPassword))) {
    throw AppError.of("AUTH_INVALID_CREDENTIALS", "Mật khẩu hiện tại không đúng", [{ field: "currentPassword", message: "Mật khẩu hiện tại không đúng" }]);
  }
  user.password = newPassword;
  await user.save();
  // Đổi mật khẩu → thu hồi mọi phiên đăng nhập
  await revokeAllForUser(user._id);
};

exports.toggleFavorite = async (userId, dishId) => {
  const user = await findOrFail(userId);
  user.favorites = user.favorites || [];
  const index = user.favorites.findIndex((id) => id.toString() === dishId);
  const isFavorite = index === -1;
  if (isFavorite) user.favorites.push(dishId);
  else user.favorites.splice(index, 1);
  await user.save();
  return { isFavorite, favoritesCount: user.favorites.length, favorites: user.favorites };
};

exports.listFavorites = async (userId) => {
  const user = await findOrFail(userId, (q) => q.populate({ path: "favorites", populate: { path: "category", select: "name slug" } }));
  return user.favorites || [];
};

// ---------- Quản trị tài khoản ----------

exports.list = async (query) => {
  const { search, role, department, shift, isActive, rank } = query;
  const filter = {};
  if (role) filter.role = role;
  if (department) filter.department = department;
  if (shift) filter.shift = shift;
  if (rank) filter.rank = rank;
  if (isActive !== undefined) filter.isActive = isActive;
  Object.assign(filter, buildSearchFilter(search && escapeRegex(search), ["name", "email", "phone", "employeeCode"]));

  const { page, limit, skip } = getPagination(query);
  const [total, items] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter)
      .select("-password")
      .populate("rank", "name minSpent discountPercent badgeColor icon")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
  ]);
  return { items, page, limit, total };
};

exports.createStaff = async (data) => {
  if (await User.exists({ $or: [{ email: data.email }, { phone: data.phone }] })) {
    throw AppError.of("DUPLICATE_VALUE", "Email hoặc số điện thoại đã tồn tại trong hệ thống");
  }
  const user = await User.create({
    ...data,
    department: data.department || "GENERAL",
    shift: data.shift || "FULLTIME",
    salary: data.salary || 0,
    hireDate: data.hireDate || new Date(),
  });
  user.password = undefined;
  return user;
};

exports.updateByAdmin = async (id, changes) => {
  const user = await findOrFail(id);
  const previousRole = user.role;
  const previousActive = user.isActive;

  if (changes.phone && changes.phone !== user.phone) await assertPhoneFree(changes.phone, user._id);

  const { employeeCode, rank, ...rest } = changes;
  Object.assign(user, rest);
  if (employeeCode !== undefined) user.employeeCode = employeeCode || undefined;
  if (rank !== undefined) user.rank = rank || null;

  await user.save();
  user.password = undefined;

  // Bị khóa hoặc đổi quyền → thu hồi mọi phiên; quyền mới có hiệu lực chậm nhất khi access token hết hạn
  if ((previousActive !== false && user.isActive === false) || previousRole !== user.role) {
    await revokeAllForUser(user._id);
  }
  return user;
};

exports.resetPassword = async (id, newPassword) => {
  const user = await findOrFail(id);
  user.password = newPassword;
  await user.save();
  await revokeAllForUser(user._id);
  return user;
};

exports.remove = async (id, actor) => {
  if (actor && actor._id.toString() === id) throw AppError.of("BAD_REQUEST", "Bạn không thể tự xóa tài khoản của chính mình!");
  const deleted = await User.findByIdAndDelete(id);
  if (!deleted) throw AppError.of("NOT_FOUND", "Không tìm thấy tài khoản để xóa");
};

// ---------- Thống kê ----------

exports.staffStats = async () => {
  const staff = { role: { $in: STAFF_ROLES } };
  const [totalStaff, activeStaff, managers, kitchenStaff, serviceStaff] = await Promise.all([
    User.countDocuments(staff),
    User.countDocuments({ ...staff, isActive: true }),
    User.countDocuments({ role: "manager" }),
    User.countDocuments({ department: "KITCHEN" }),
    User.countDocuments({ department: "SERVICE" }),
  ]);
  return { totalStaff, activeStaff, managers, kitchenStaff, serviceStaff };
};

exports.customerStats = async () => {
  const [totalCustomers, activeCustomers, lockedCustomers, spent] = await Promise.all([
    User.countDocuments({ role: "customer" }),
    User.countDocuments({ role: "customer", isActive: true }),
    User.countDocuments({ role: "customer", isActive: false }),
    User.aggregate([{ $match: { role: "customer" } }, { $group: { _id: null, totalSpent: { $sum: "$totalSpent" } } }]),
  ]);
  return { totalCustomers, activeCustomers, lockedCustomers, totalCustomerSpent: spent[0]?.totalSpent || 0 };
};
