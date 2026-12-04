const formatIcsDate = (date) => {
    const d = new Date(date);
    return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
};

const escapeIcsText = (text = "") =>
    String(text).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

/** Tạo nội dung file lịch .ics (RFC 5545) cho đơn đặt bàn. */
const buildReservationIcs = ({
    code,
    guestName = "Quý khách",
    startTime,
    endTime,
    location = "Nhà hàng 3 Miền Cua",
}) => {
    const uid = `${code}@3miencua.vn`;
    const dtStamp = formatIcsDate(new Date());
    const dtStart = formatIcsDate(startTime);
    const dtEnd = formatIcsDate(endTime);

    return [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//3 Mien Cua//Reservation//VI",
        "METHOD:REQUEST",
        "BEGIN:VEVENT",
        `UID:${uid}`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART:${dtStart}`,
        `DTEND:${dtEnd}`,
        `SUMMARY:${escapeIcsText(`Đặt bàn 3 Miền Cua - ${code}`)}`,
        `DESCRIPTION:${escapeIcsText(`Xin chào ${guestName}, mã đặt bàn của bạn là ${code}.`)}`,
        `LOCATION:${escapeIcsText(location)}`,
        "END:VEVENT",
        "END:VCALENDAR",
    ].join("\r\n");
};

module.exports = { formatIcsDate, buildReservationIcs };