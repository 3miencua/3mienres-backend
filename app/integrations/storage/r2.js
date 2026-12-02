const path = require("path");
const { S3Client, PutObjectCommand, DeleteObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const config = require("../../config");
const slugify = require("../../utils/slugify");
const AppError = require("../../errors/app-error");

const ALLOWED_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
};
const MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5MB

// Khởi tạo S3Client trỏ về Cloudflare R2
const createR2Client = () =>
    new S3Client({
        region: "auto",
        endpoint: `https://${config.r2.accountId}.r2.cloudflarestorage.com`,
        credentials: {
            accessKeyId: config.r2.accessKeyId,
            secretAccessKey: config.r2.secretAccessKey,
        },
    });

/**
 * Pure function: Validate loại ảnh + kích thước và sinh Object Key chuẩn cho R2.
 * VD: "dishes/nam/cua-rang-me-1733000000.webp"
 */
const buildObjectKey = ({ folder = "dishes", region = "nam", name = "img", contentType, size }) => {
    const ext = ALLOWED_TYPES[contentType];
    if (!ext) {
        throw AppError.of("UPLOAD_INVALID_FILE", "Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP");
    }

    if (size > MAX_SIZE_BYTES || size <= 0) {
        throw AppError.of("UPLOAD_INVALID_FILE", "Kích thước ảnh phải từ 1 byte đến 5MB");
    }


    const safeSlug = slugify(path.parse(name).name) || "img";

    return `${folder}/${region}/${safeSlug}-${Date.now()}${ext}`;
};

/** Ký Presigned URL (mặc định hết hạn sau 300 giây = 5 phút). */
const createPresignedUploadUrl = async ({ key, contentType, expiresIn = 300 }) => {
    const client = createR2Client();
    const command = new PutObjectCommand({
        Bucket: config.r2.bucket,
        Key: key,
        ContentType: contentType,
    });

    const uploadUrl = await getSignedUrl(client, command, { expiresIn });
    const publicUrl = config.r2.assetBaseUrl ? `${config.r2.assetBaseUrl}/${key}` : key;
    return { uploadUrl, key, publicUrl, expiresIn };
};
const deleteObject = async (key) => {
    if (!key || key.startsWith("http") || key.startsWith("/")) return false;
    try {
        const client = createR2Client();
        await client.send(new DeleteObjectCommand({ Bucket: config.r2.bucket, Key: key }));
        return true;
    } catch (err) {
        console.warn(`[R2] Không thể xóa object ${key}:`, err.message);
        return false;
    }
};
module.exports = {
    ALLOWED_TYPES,
    MAX_SIZE_BYTES,
    buildObjectKey,
    createPresignedUploadUrl,
};