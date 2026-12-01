const { z, requiredString, booleanish, objectId, idParams, paginationQuery } = require("../../core/validation/common");

const PHONE_RE = /^(0|\+84)\d{9,10}$/;
const password = (label = "Mật khẩu") => z.string({ required_error: `Vui lòng nhập ${label.toLowerCase()}` }).min(6, `${label} phải có ít nhất 6 ký tự`);
const phone = z.string().trim().regex(PHONE_RE, "Số điện thoại không hợp lệ");

const STAFF_ROLES = ["staff", "manager", "admin"];
const ALL_ROLES = ["customer", ...STAFF_ROLES];

exports.idParams = idParams;
exports.dishParams = z.object({ dishId: objectId });

const address = z.object({
  title: z.string().trim().optional(),
  addressDetail: z.string().trim().optional(),
  ward: z.string().trim().optional(),
  district: z.string().trim().optional(),
  city: z.string().trim().optional(),
  isDefault: z.boolean().optional(),
});

exports.updateMe = z.object({
  name: z.string().trim().min(1).optional(),
  phone: phone.optional(),
  avatar: z.string().trim().optional(),
  addresses: z.array(address).optional(),
});

exports.changePassword = z.object({
  currentPassword: z.string({ required_error: "Vui lòng nhập mật khẩu hiện tại" }).min(1, "Vui lòng nhập mật khẩu hiện tại"),
  newPassword: password("Mật khẩu mới"),
});

exports.listQuery = paginationQuery.extend({
  role: z.enum(ALL_ROLES).optional(),
  department: z.string().optional(),
  shift: z.string().optional(),
  rank: objectId.optional(),
  isActive: booleanish.optional(),
});

exports.createStaff = z.object({
  name: requiredString("Họ tên"),
  email: z.string().trim().toLowerCase().email("Email không hợp lệ"),
  password: password(),
  phone,
  role: z.enum(STAFF_ROLES, { errorMap: () => ({ message: "Vai trò không hợp lệ" }) }),
  employeeCode: z.string().trim().toUpperCase().optional(),
  department: z.string().optional(),
  shift: z.string().optional(),
  salary: z.coerce.number().min(0).optional(),
  hireDate: z.coerce.date().optional(),
  notes: z.string().trim().optional(),
});

exports.updateByAdmin = z.object({
  name: z.string().trim().min(1).optional(),
  phone: phone.optional(),
  role: z.enum(ALL_ROLES, { errorMap: () => ({ message: "Vai trò không hợp lệ" }) }).optional(),
  isActive: booleanish.optional(),
  employeeCode: z.string().trim().toUpperCase().optional().or(z.literal("")),
  department: z.string().optional(),
  shift: z.string().optional(),
  salary: z.coerce.number().min(0).optional(),
  hireDate: z.coerce.date().optional(),
  notes: z.string().trim().optional(),
  totalSpent: z.coerce.number().min(0).optional(),
  rank: objectId.nullable().optional().or(z.literal("")),
});

exports.resetPassword = z.object({ newPassword: password("Mật khẩu mới") });
