interface FoodMarkProps {
  type: "veg" | "non_veg";
  size?: number;
}

export function FoodMark({ type, size = 20 }: FoodMarkProps) {
  const color = type === "veg" ? "#0F8A3B" : "#B3261E";
  const label = type === "veg" ? "Vegetarian" : "Non-vegetarian";

  return (
    <span
      role="img"
      aria-label={label}
      className="inline-flex items-center justify-center rounded-[4px] bg-white shrink-0"
      style={{
        width: size,
        height: size,
        border: `2px solid ${color}`,
      }}
    >
      <span
        className="rounded-full block"
        style={{
          width: Math.max(6, Math.round(size * 0.45)),
          height: Math.max(6, Math.round(size * 0.45)),
          backgroundColor: color,
        }}
      />
    </span>
  );
}
