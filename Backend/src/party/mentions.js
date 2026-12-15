// Record offsets in the saved text so mentions survive display-name changes.
function findMentions(text, members, selectedIds = []) {
  const selected = new Set(Array.isArray(selectedIds) ? selectedIds : []);
  const candidates = members.filter(member => member.name)
    .sort((a, b) => b.name.length - a.name.length || Number(selected.has(b.id)) - Number(selected.has(a.id)));
  const mentions = [];
  for (let start = text.indexOf("@"); start >= 0; start = text.indexOf("@", start + 1)) {
    if (start && !/\s/u.test(text[start - 1])) continue;
    const member = candidates.find(({ name }) => {
      const end = start + 1 + name.length;
      return text.slice(start + 1, end).toLowerCase() === name.toLowerCase()
        && (end === text.length || /[\s\p{P}]/u.test(text[end]));
    });
    if (!member) continue;
    const end = start + 1 + member.name.length;
    mentions.push({ memberId: member.id, start, end });
    start = end - 1;
  }
  return mentions;
}
module.exports = { findMentions };
