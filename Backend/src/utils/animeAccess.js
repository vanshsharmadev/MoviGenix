// DOB is stored as an ISO calendar date.
const canViewAnime = (user, today = new Date()) => {
  if (!user?.dob) return false;
  const birth = new Date(user.dob);
  if (!Number.isFinite(birth.getTime())) return false;
  const birthday = new Date(birth);
  birthday.setUTCFullYear(birth.getUTCFullYear() + 18);
  return today >= birthday;
};

const isAnimeTitle = (item) => {
  const animated = item.genre_ids?.includes(16) || item.genres?.some(g => g.id === 16);
  return Boolean(animated && (item.original_language === "ja" ||
    item.origin_country?.includes("JP") || item.production_countries?.some(c => c.iso_3166_1 === "JP")));
};

module.exports = { canViewAnime, isAnimeTitle };
