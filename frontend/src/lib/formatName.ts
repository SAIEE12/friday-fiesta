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

export function shortName(
  employee: { id: number; name: string },
  allEmployees: { id: number; name: string }[]
): string {
  const parts = formatName(employee.name).split(" ");
  const first = parts[0] || "";
  const duplicateFirst = allEmployees.some(
    (other) =>
      other.id !== employee.id &&
      (formatName(other.name).split(" ")[0] || "").toLowerCase() === first.toLowerCase()
  );
  if (duplicateFirst && parts.length > 1) {
    return `${first} ${parts[parts.length - 1].charAt(0)}.`;
  }
  return first;
}
