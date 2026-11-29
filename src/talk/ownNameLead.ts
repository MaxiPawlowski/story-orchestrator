const escapePattern = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const moveOwnNameIntoAction = (text: string, name: string): string | null => {
  const own = name.trim();
  if (!own) return null;
  const match = new RegExp(`^${escapePattern(own)}[ \\t]+\\*(?=[^\\s*])`, "u").exec(text);
  return match ? `*${own} ${text.slice(match[0].length)}` : null;
};
