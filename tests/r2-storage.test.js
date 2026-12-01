jest.mock("@aws-sdk/s3-request-presigner", () => ({
    getSignedUrl: jest.fn(),
}));

const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { buildObjectKey, createPresignedUploadUrl } = require("../app/integrations/storage/r2");

describe("R2 Storage - Presigned URL", () => {
    beforeEach(() => {
        jest.clearAllMocks(); // Luôn reset mock trước mỗi test!
    });

    test("buildObjectKey sinh key chuẩn có slug và đuôi .webp", () => {
        const key = buildObjectKey({
            folder: "dishes",
            region: "nam",
            name: "Cua Rang Me.png",
            contentType: "image/webp",
            size: 200000,
        });
        expect(key).toMatch(/^dishes\/nam\/cua-rang-me-\d+\.webp$/);
    });

    test("buildObjectKey từ chối file không phải ảnh (application/pdf)", () => {
        expect(() => buildObjectKey({ contentType: "application/pdf", size: 1000 })).toThrow();
    });

    test("buildObjectKey từ chối ảnh nặng quá 5MB", () => {
        expect(() => buildObjectKey({ contentType: "image/jpeg", size: 6 * 1024 * 1024 })).toThrow(/5MB/);
    });

    test("createPresignedUploadUrl gọi getSignedUrl và trả về uploadUrl + key", async () => {
        getSignedUrl.mockResolvedValue("https://r2.fake-signed-url.com/put");

        const res = await createPresignedUploadUrl({
            key: "dishes/bac/pho-bo.webp",
            contentType: "image/webp",
        });

        expect(getSignedUrl).toHaveBeenCalledTimes(1);
        expect(res.uploadUrl).toBe("https://r2.fake-signed-url.com/put");
        expect(res.key).toBe("dishes/bac/pho-bo.webp");
    });
});