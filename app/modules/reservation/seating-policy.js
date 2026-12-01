// Chính sách xếp bàn chống "khách ngồi lố" (PLAN.md §9.8)
// Lớp 1: thời lượng theo số khách + khung giờ
// Lớp 2: giữ bàn dự phòng giờ cao điểm, đệm thêm khi khách tự chọn bàn
// Lớp 3: cảnh báo sớm + gia hạn có kiểm tra xung đột
const RestaurantSetting = require("../setting/setting.model");

const MIN = 60000;
const VN_OFFSET_MS = 7 * 60 * MIN; // Giờ Việt Nam (UTC+7), không phụ thuộc múi giờ của server

const DEFAULT_POLICY = {
  // Bảng thời lượng: khách <= maxGuests thì ngồi bấy nhiêu phút
  durationRules: [
    { maxGuests: 2, minutes: 90 },
    { maxGuests: 4, minutes: 105 },
    { maxGuests: 8, minutes: 120 },
  ],
  largePartyMinutes: 150, // Trên 8 khách
  peakStartHour: 18, // Khung cao điểm buổi tối [18h, 21h)
  peakEndHour: 21,
  busyNightDays: [5, 6], // Tối thứ 6, thứ 7 (0 = Chủ nhật) ngồi lâu hơn
  busyNightExtraMinutes: 15,
  guestPickBufferMinutes: 30, // Khách tự chọn bàn cụ thể: cần khoảng trống 30' trước giờ đến
  sparePerAreaAtPeak: 1, // Mỗi khu giữ 1 bàn không bán online giờ cao điểm
  spareCapacity: 4, // Ưu tiên giữ bàn cỡ phổ biến nhất
  minAreaTablesForSpare: 4, // Khu quá nhỏ (phòng VIP...) thì không giữ
  overrunWarnMinutes: 20, // Báo trước khi hết giờ
  lookaheadMinutes: 120, // Tìm đơn kế tiếp trên cùng bàn trong khoảng này
  extendStepMinutes: 30,
  maxExtendMinutes: 180,
};

function mergePolicy(custom) {
  const p = { ...DEFAULT_POLICY };
  if (!custom || typeof custom !== "object") return p;
  for (const key of Object.keys(DEFAULT_POLICY)) {
    const v = custom[key];
    if (v === undefined || v === null) continue;
    if (Array.isArray(DEFAULT_POLICY[key])) {
      if (Array.isArray(v) && v.length > 0) p[key] = v;
    } else if (Number.isFinite(v)) {
      p[key] = v;
    }
  }
  p.durationRules = [...p.durationRules]
    .filter((r) => Number.isFinite(r.maxGuests) && Number.isFinite(r.minutes) && r.minutes > 0)
    .sort((a, b) => a.maxGuests - b.maxGuests);
  if (p.durationRules.length === 0) p.durationRules = DEFAULT_POLICY.durationRules;
  return p;
}

async function loadSeatingPolicy() {
  try {
    const s = await RestaurantSetting.findOne().lean();
    return mergePolicy(s && s.reservation && s.reservation.seating);
  } catch {
    return mergePolicy(null);
  }
}

// Thứ trong tuần + giờ theo giờ Việt Nam
function vnClock(date) {
  const d = new Date(new Date(date).getTime() + VN_OFFSET_MS);
  return { day: d.getUTCDay(), hour: d.getUTCHours(), minute: d.getUTCMinutes() };
}

function isPeak(startAt, policy = DEFAULT_POLICY) {
  const { hour } = vnClock(startAt);
  return hour >= policy.peakStartHour && hour < policy.peakEndHour;
}

// Lớp 1: số phút giữ bàn cho 1 đơn
function durationFor(guests, startAt, policy = DEFAULT_POLICY) {
  const n = Math.max(1, parseInt(guests, 10) || 1);
  const rule = policy.durationRules.find((r) => n <= r.maxGuests);
  let minutes = rule ? rule.minutes : policy.largePartyMinutes;
  const { day } = vnClock(startAt);
  if (policy.busyNightDays.includes(day) && isPeak(startAt, policy)) {
    minutes += policy.busyNightExtraMinutes;
  }
  return minutes;
}

const areaKey = (t) => (t.area?._id || t.area || t.areaId || "").toString();

// Lớp 2: giờ cao điểm, mỗi khu đủ lớn giữ lại vài bàn trống không cho đặt online.
// Bàn giữ lại là bàn có sức chứa gần spareCapacity nhất (dễ dùng để chuyển khách ngồi lố sang).
function holdSpareTables(availableTables, allTables, startAt, policy = DEFAULT_POLICY) {
  const spare = policy.sparePerAreaAtPeak;
  if (!isPeak(startAt, policy) || !spare || spare <= 0) {
    return { bookable: [...availableTables], held: [] };
  }

  const areaSize = new Map();
  for (const t of allTables) {
    const k = areaKey(t);
    areaSize.set(k, (areaSize.get(k) || 0) + 1);
  }

  const byArea = new Map();
  for (const t of availableTables) {
    const k = areaKey(t);
    if (!byArea.has(k)) byArea.set(k, []);
    byArea.get(k).push(t);
  }

  const heldIds = new Set();
  for (const [k, tables] of byArea) {
    if ((areaSize.get(k) || 0) < policy.minAreaTablesForSpare) continue;
    const ranked = [...tables].sort(
      (a, b) =>
        Math.abs(a.capacity - policy.spareCapacity) - Math.abs(b.capacity - policy.spareCapacity) ||
        a.capacity - b.capacity ||
        a._id.toString().localeCompare(b._id.toString())
    );
    ranked.slice(0, spare).forEach((t) => heldIds.add(t._id.toString()));
  }

  return {
    bookable: availableTables.filter((t) => !heldIds.has(t._id.toString())),
    held: availableTables.filter((t) => heldIds.has(t._id.toString())),
  };
}

// Gợi ý bàn thay thế: cùng khu trước, sức chứa vừa đủ, ít lãng phí nhất
function suggestAlternativeTables(tables, occupiedIds, { guests, preferArea = null, excludeIds = [], limit = 3 } = {}) {
  const excluded = new Set(excludeIds.map(String));
  const prefer = preferArea ? preferArea.toString() : null;
  return tables
    .filter((t) => !occupiedIds.has(t._id.toString()) && !excluded.has(t._id.toString()))
    .filter((t) => t.capacity >= guests)
    .sort((a, b) => {
      const sa = prefer && areaKey(a) === prefer ? 0 : 1;
      const sb = prefer && areaKey(b) === prefer ? 0 : 1;
      return sa - sb || a.capacity - b.capacity;
    })
    .slice(0, limit);
}

// Lớp 3: phân loại tình trạng 1 bàn đang ăn
// OK | ENDING_SOON (sắp hết giờ) | OVERDUE (đã quá giờ)
// risk = true khi có đơn kế tiếp trên cùng bàn mà khách hiện tại có thể làm trễ
function classifyOverrun(session, now, nextReservation, policy = DEFAULT_POLICY, timing = { cleanupMinutes: 15 }) {
  if (!session.expectedEndTime) return { state: "OK", risk: false, minutesLeft: null };
  const end = new Date(session.expectedEndTime).getTime();
  const t = new Date(now).getTime();
  const minutesLeft = Math.round((end - t) / MIN);

  let state = "OK";
  if (t >= end) state = "OVERDUE";
  else if (end - t <= policy.overrunWarnMinutes * MIN) state = "ENDING_SOON";

  let risk = false;
  let minutesUntilNext = null;
  if (nextReservation && state !== "OK") {
    minutesUntilNext = Math.round((new Date(nextReservation.startAt).getTime() - t) / MIN);
    // Bàn phải trống + dọn xong trước giờ khách sau đến
    const freeAt = Math.max(end, t) + timing.cleanupMinutes * MIN;
    risk = freeAt > new Date(nextReservation.startAt).getTime();
  }
  return { state, risk, minutesLeft, minutesUntilNext };
}

// Lớp 3: tính giờ kết thúc mới khi gia hạn
function extendedEndTime(session, minutes, now = new Date()) {
  const base = Math.max(new Date(session.expectedEndTime || now).getTime(), new Date(now).getTime());
  return new Date(base + minutes * MIN);
}

module.exports = {
  DEFAULT_POLICY,
  mergePolicy,
  loadSeatingPolicy,
  vnClock,
  isPeak,
  durationFor,
  holdSpareTables,
  suggestAlternativeTables,
  classifyOverrun,
  extendedEndTime,
};
