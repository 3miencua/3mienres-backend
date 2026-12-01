const RestaurantSetting = require("../models/setting.model");

const DEFAULT_SETTINGS = {
  restaurantName: "Nhà hàng 3 Miền Cua",
  hotline: "1900 1234",
  reservation: { defaultDurationMinutes: 120, gracePeriodMinutes: 15, maxAdvanceDays: 30 },
  table: { maxSingleTableCapacity: 20, allowCombination: true },
};

// Bản ghi cài đặt duy nhất; chưa có thì tạo mặc định
exports.get = async () => {
  const settings = await RestaurantSetting.findOne();
  return settings || RestaurantSetting.create(DEFAULT_SETTINGS);
};

exports.update = async (changes) => {
  let settings = await RestaurantSetting.findOne();
  if (!settings) settings = new RestaurantSetting(changes);
  else Object.assign(settings, changes);
  await settings.save();
  return settings;
};
