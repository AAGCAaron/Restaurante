const path = require("path")

module.exports = {
  darkMode: "class",
  presets: [require("@medusajs/ui-preset")],
  content: [
    "./src/app/**/*.{js,ts,jsx,tsx}",
    "./src/pages/**/*.{js,ts,jsx,tsx}",
    "./src/components/**/*.{js,ts,jsx,tsx}",
    "./src/modules/**/*.{js,ts,jsx,tsx}",
    "./node_modules/@medusajs/ui/dist/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      transitionProperty: {
        width: "width margin",
        height: "height",
        bg: "background-color",
        display: "display opacity",
        visibility: "visibility",
        padding: "padding-top padding-right padding-bottom padding-left",
      },
      colors: {
        // Paleta de marca. El amarillo y el rojo son los de Los Pollos
        // Hermanos; el resto se derivó de ellos para que el conjunto sea
        // cálido (papel encerado, empanizado) y no gris de dashboard.
        pollos: {
          amarillo: "#FFC700",
          "amarillo-claro": "#FFE25C",
          rojo: "#B01E28",
          ladrillo: "#7E1319",
          carbon: "#14110F",
          grafito: "#2A2522",
          papel: "#FFFCF4",
          masa: "#EFE3C8",
          verde: "#2F6B3A",
        },
        grey: {
          0: "#FFFFFF",
          5: "#FBF6EA",
          10: "#F4EBD7",
          20: "#E3D7BE",
          30: "#CBB994",
          40: "#A4947A",
          50: "#7A6E64",
          60: "#5C534B",
          70: "#4A423C",
          80: "#2A2522",
          90: "#14110F",
        },
      },
      borderRadius: {
        none: "0px",
        soft: "2px",
        base: "4px",
        rounded: "8px",
        large: "16px",
        circle: "9999px",
      },
      maxWidth: {
        "8xl": "100rem",
      },
      screens: {
        "2xsmall": "320px",
        xsmall: "512px",
        small: "1024px",
        medium: "1280px",
        large: "1440px",
        xlarge: "1680px",
        "2xlarge": "1920px",
      },
      fontSize: {
        "3xl": "2rem",
      },
      fontFamily: {
        // Archivo Black rotula; Archivo (misma superfamilia) lee; Roboto Mono
        // es para datos de ticket: precios, folios, cantidades, tiempos.
        sans: [
          "var(--font-archivo)",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "sans-serif",
        ],
        display: [
          "var(--font-archivo-black)",
          "Impact",
          "Haettenschweiler",
          "Arial Black",
          "sans-serif",
        ],
        mono: [
          "var(--font-roboto-mono)",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "monospace",
        ],
      },
      boxShadow: {
        // Sombras duras, de cartel impreso, en vez del difuminado de SaaS.
        carta: "0 2px 0 0 rgba(20, 17, 15, 0.10)",
        "carta-hover": "0 6px 0 0 #B01E28",
        rotulo: "0 3px 0 0 #7E1319",
      },
      keyframes: {
        ring: {
          "0%": { transform: "rotate(0deg)" },
          "100%": { transform: "rotate(360deg)" },
        },
        "fade-in-right": {
          "0%": { opacity: "0", transform: "translateX(10px)" },
          "100%": { opacity: "1", transform: "translateX(0)" },
        },
        "fade-in-top": {
          "0%": { opacity: "0", transform: "translateY(-10px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "fade-out-top": {
          "0%": { height: "100%" },
          "99%": { height: "0" },
          "100%": { visibility: "hidden" },
        },
        "accordion-slide-up": {
          "0%": {
            height: "var(--radix-accordion-content-height)",
            opacity: "1",
          },
          "100%": { height: "0", opacity: "0" },
        },
        "accordion-slide-down": {
          "0%": { "min-height": "0", "max-height": "0", opacity: "0" },
          "100%": {
            "min-height": "var(--radix-accordion-content-height)",
            "max-height": "none",
            opacity: "1",
          },
        },
        enter: {
          "0%": { transform: "scale(0.9)", opacity: 0 },
          "100%": { transform: "scale(1)", opacity: 1 },
        },
        leave: {
          "0%": { transform: "scale(1)", opacity: 1 },
          "100%": { transform: "scale(0.9)", opacity: 0 },
        },
        "slide-in": {
          "0%": { transform: "translateY(-100%)" },
          "100%": { transform: "translateY(0)" },
        },
        // Secuencia de entrada del rótulo: el texto sube y el sello cae.
        sube: {
          "0%": { opacity: "0", transform: "translateY(18px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        sello: {
          "0%": { opacity: "0", transform: "rotate(-7deg) scale(1.35)" },
          "60%": { opacity: "1" },
          "100%": { opacity: "1", transform: "rotate(-7deg) scale(1)" },
        },
      },
      animation: {
        ring: "ring 2.2s cubic-bezier(0.5, 0, 0.5, 1) infinite",
        "fade-in-right":
          "fade-in-right 0.3s cubic-bezier(0.5, 0, 0.5, 1) forwards",
        "fade-in-top": "fade-in-top 0.2s cubic-bezier(0.5, 0, 0.5, 1) forwards",
        "fade-out-top":
          "fade-out-top 0.2s cubic-bezier(0.5, 0, 0.5, 1) forwards",
        "accordion-open":
          "accordion-slide-down 300ms cubic-bezier(0.87, 0, 0.13, 1) forwards",
        "accordion-close":
          "accordion-slide-up 300ms cubic-bezier(0.87, 0, 0.13, 1) forwards",
        enter: "enter 200ms ease-out",
        "slide-in": "slide-in 1.2s cubic-bezier(.41,.73,.51,1.02)",
        leave: "leave 150ms ease-in forwards",
        sube: "sube 520ms cubic-bezier(0.22, 1, 0.36, 1) backwards",
        sello: "sello 420ms cubic-bezier(0.34, 1.56, 0.64, 1) 420ms backwards",
      },
    },
  },
  plugins: [require("tailwindcss-radix")()],
}
