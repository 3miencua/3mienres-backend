const { sliceSlots } = require("../app/services/slot-engine");

describe("slot-engine - Cắt lưới khung giờ 15 phút (PLAN §3.2)", () => {
    test("cắt đúng 4 slot 15 phút cho khoảng 1 tiếng (18:00 -> 19:00)", () => {
        const slots = sliceSlots("2026-12-10T18:00:00+07:00", "2026-12-10T19:00:00+07:00");
        expect(slots).toHaveLength(4);
        expect(slots[0]).toEqual(new Date("2026-12-10T18:00:00+07:00"));
        expect(slots[3]).toEqual(new Date("2026-12-10T18:45:00+07:00"));
    });

    test("ném lỗi khi endAt <= startAt", () => {
        expect(() => sliceSlots("2026-12-10T19:00:00+07:00", "2026-12-10T18:00:00+07:00")).toThrow();
    });
    test("tự động quy giờ lẻ (18:18 -> 19:18) về đúng lưới 15 phút (18:15 -> 19:30)", () => {
        const slots = sliceSlots("2026-12-10T18:18:00+07:00", "2026-12-10T19:18:00+07:00");
        expect(slots).toHaveLength(5);
        expect(slots[0]).toEqual(new Date("2026-12-10T18:15:00+07:00"));
        expect(slots[4]).toEqual(new Date("2026-12-10T19:15:00+07:00"));
    });
});