import type { Config } from "tailwindcss";
import { BUTTON_ORANGE } from "./constants/brand";

const config: Config = {
  darkMode: 'class',
  content: [
    "./components/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: { "button-orange": BUTTON_ORANGE },
    },
  },
};
export default config;
