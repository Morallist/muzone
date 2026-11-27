/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        vk: {
          primary: '#2688eb',
          secondary: '#71aaeb',
          accent: '#0077ff',
          bgDark: '#19191a',
          cardDark: '#232324',
          subtextDark: '#909499',
          borderDark: '#363738',
        }
      }
    },
  },
  plugins: [],
}
