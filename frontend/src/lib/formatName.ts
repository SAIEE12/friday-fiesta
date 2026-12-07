export function formatName(raw: string): string {
  return raw
    .trim()
    .split(/\s+/)
    .map((word) => {
      // Preserve initials like "A." or "A.K."
      if (/^([A-Za-z]\.)+$/.test(word)) {
        return word.toUpperCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(" ");
}
