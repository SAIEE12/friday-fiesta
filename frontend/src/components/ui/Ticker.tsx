interface TickerProps {
  text: string;
}

export function Ticker({ text }: TickerProps) {
  const repeated = Array.from({ length: 6 }, () => text).join("   ");

  return (
    <div
      className="w-full bg-lime text-ink overflow-hidden py-2 select-none"
      aria-label={text}
    >
      <div className="ticker-track font-display-upper font-extrabold text-xs tracking-wider whitespace-nowrap">
        <span className="pr-8">{repeated}</span>
        <span className="pr-8" aria-hidden="true">
          {repeated}
        </span>
      </div>
    </div>
  );
}
