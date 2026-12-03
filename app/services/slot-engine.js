const SLOT_MINUTES = 15;
const MIN_MS = 60 * 1000;

/**
 * Cắt khoảng thời gian [startAt, endAt) thành mảng các mốc slot 15 phút.
 * VD: 18:00 -> 18:45 trả về [18:00, 18:15, 18:30] (3 slot)
 */
const sliceSlots = (startAt, endAt, stepMinutes = SLOT_MINUTES) => {
    const startMs = new Date(startAt).getTime();
    const endMs = new Date(endAt).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
        throw new Error("Khoảng thời gian đặt bàn không hợp lệ");
    }

    const stepMs = stepMinutes * MIN_MS;
    // Quy mọi giờ lẻ về đúng lưới 15 phút (VD: 18:18 -> 18:15) để KHÔNG THỂ lách Unique Index!
    const alignedStart = Math.floor(startMs / stepMs) * stepMs;
    const alignedEnd = Math.ceil(endMs / stepMs) * stepMs;
    const slots = [];
    for (let t = alignedStart; t < alignedEnd; t += stepMs) {
        slots.push(new Date(t));
    }

    return slots;
};

module.exports = {
    SLOT_MINUTES,
    sliceSlots,
};