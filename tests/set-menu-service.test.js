jest.mock("../app/models/set-menu.model", () => ({
    findOne: jest.fn(),
    findById: jest.fn(),
}));
jest.mock("../app/models/dish.model", () => ({
    countDocuments: jest.fn(),
}));

const SetMenu = require("../app/models/set-menu.model");
const setMenuService = require("../app/services/set-menu.service");

describe("set-menu.service - Soft Delete & Optimistic Locking", () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test("Khóa lạc quan: ném lỗi 409 CONFLICT khi version gửi lên lệch với __v trong DB", async () => {
        // Arrange: DB đang ở version 2, nhưng user B gửi version cũ là 1
        SetMenu.findOne.mockResolvedValue({
            _id: "sm1",
            name: "Mâm Bắc",
            __v: 2,
            save: jest.fn(),
        });

        // Act & Assert
        await expect(
            setMenuService.update("sm1", { price: 400000, version: 1 }),
        ).rejects.toMatchObject({ statusCode: 409 });
    });

    test("Xóa mềm: gán deletedAt, tắt isActive và đổi đuôi slug để nhả tên cũ", async () => {
        // Arrange
        const fakeDoc = {
            _id: "sm1",
            name: "Mâm Bắc",
            slug: "mam-bac",
            isActive: true,
            deletedAt: null,
            save: jest.fn().mockResolvedValue(true),
        };
        SetMenu.findOne.mockResolvedValue(fakeDoc);

        // Act
        const result = await setMenuService.remove("sm1");

        // Assert
        expect(result.isActive).toBe(false)
        expect(result.deletedAt).toBeInstanceOf(Date)
        expect(result.slug).toMatch(/^mam-bac-deleted-\d+$/)
        expect(fakeDoc.save).toHaveBeenCalledTimes(1)
    });
});