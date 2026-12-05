const SYSTEM_AVATARS = [
  "avatars/cua-son.webp",
  "avatars/hoa-sen.webp",
  "avatars/den-long.webp",
  "avatars/non-la.webp",
  "avatars/bat-pho.webp",
  "avatars/tra-sen.webp",
  "avatars/ca-phe.webp",
  "avatars/trong-dong.webp",
];

const pickRandomAvatar = () =>
  SYSTEM_AVATARS[Math.floor(Math.random() * SYSTEM_AVATARS.length)];

const isLegacyAvatar = (val) => {
  if (!val || val === "default-avatar.png") return true;
  return !val.startsWith("avatars/") && !/^https?:\/\//i.test(val);
};

module.exports = {
  SYSTEM_AVATARS,
  pickRandomAvatar,
  isLegacyAvatar,
};
