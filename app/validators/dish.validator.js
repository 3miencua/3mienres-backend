const { z, requiredString, booleanish, objectId, idParams, paginationQuery } = require("./common");

const REGIONS = ["Bắc", "Trung", "Nam"];
const price = z.coerce.number({ invalid_type_error: "Giá món ăn phải là số" }).min(0, "Giá món ăn phải là số dương hợp lệ");
const region = z.enum(REGIONS, { errorMap: () => ({ message: "Vùng miền không hợp lệ (Chấp nhận: 'Bắc', 'Trung', 'Nam')" }) });
const DISH_STATUSES = ["AVAILABLE", "SOLD_OUT", "HIDDEN"];
const DISH_CHANNELS = ["DINE_IN", "TAKEAWAY"];
const status = z.enum(DISH_STATUSES);
const channels = z.array(z.enum(DISH_CHANNELS)).min(1, "Mon an phai thuoc it nhat 1 kenh ban");
exports.idParams = idParams;

exports.listQuery = paginationQuery.extend({
  category: objectId.optional(),
  region: region.optional(),
  status: status.optional(),
  channel: z.enum(DISH_CHANNELS).optional(),
});

exports.createDish = z.object({
  name: requiredString("Tên món"),
  category: objectId,
  price,
  region: region.default("Nam"),
  description: z.string().trim().optional(),
  image: z.string().trim().optional(),
  images: z.array(z.string()).optional(),
  isFeatured: booleanish.optional(),
  status: status.optional(),
  channels: channels.optional(),
});

exports.updateDish = z.object({
  name: z.string().trim().min(1).optional(),
  category: objectId.optional(),
  price: price.optional(),
  region: region.optional(),
  description: z.string().trim().optional(),
  image: z.string().trim().optional(),
  images: z.array(z.string()).optional(),
  isFeatured: booleanish.optional(),
  availability: booleanish.optional(),
  status: status.optional(),
  channels: channels.optional(),
});
