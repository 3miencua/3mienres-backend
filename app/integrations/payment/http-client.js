const crypto = require("crypto");

/** Gọi API đối tác luôn có timeout (mặc định 8s) để tránh treo connection. */
const postJsonWithTimeout = async (url, body, { headers = {}, timeoutMs = 8000 } = {}) => {
    const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
};

/** Xác thực chữ ký Webhook bằng HMAC-SHA256 + timingSafeEqual (chống Timing Attack). */
const verifyHmacSignature = (rawPayload, signature, secret) => {
    if (!signature || !secret) return false;
    const expected = crypto
        .createHmac("sha256", secret)
        .update(String(rawPayload))
        .digest("hex");

    const bufA = Buffer.from(expected, "utf8");
    const bufB = Buffer.from(String(signature), "utf8");
    if (bufA.length !== bufB.length) return false

    return crypto.timingSafeEqual(bufA, bufB)
};

module.exports = { postJsonWithTimeout, verifyHmacSignature };