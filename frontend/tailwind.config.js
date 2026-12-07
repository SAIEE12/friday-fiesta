/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "var(--ink)",
        card: "var(--card)",
        lime: "var(--lime)",
        coral: "var(--coral)",
        blue: "var(--blue)",
        cream: "var(--cream)",
        veg: "var(--veg)",
        nonveg: "var(--nonveg)",
      },
      fontFamily: {
        display: ['"Unbounded"', "sans-serif"],
        sans: ['"DM Sans"', "sans-serif"],
      },
      borderRadius: {
        tile: "28px",
      },
    },
  },
  plugins: [],
};
