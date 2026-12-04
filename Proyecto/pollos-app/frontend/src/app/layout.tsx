import { getBaseURL } from "@lib/util/env"
import { Metadata } from "next"
import { Archivo, Archivo_Black, Roboto_Mono } from "next/font/google"
import "styles/globals.css"

/*
 * next/font descarga las fuentes durante `next build` y las sirve desde
 * .next/static: en tiempo de ejecución el pod no sale a internet ni depende
 * de fonts.googleapis.com (AGENTS.md §6.4).
 */
const archivo = Archivo({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-archivo",
})

const archivoBlack = Archivo_Black({
  subsets: ["latin"],
  weight: "400",
  display: "swap",
  variable: "--font-archivo-black",
})

const robotoMono = Roboto_Mono({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-roboto-mono",
})

export const metadata: Metadata = {
  metadataBase: new URL(getBaseURL()),
  title: {
    default: "Los Pollos Hermanos",
    template: "%s | Los Pollos Hermanos",
  },
}

export default function RootLayout(props: { children: React.ReactNode }) {
  return (
    <html
      lang="es-MX"
      data-mode="light"
      className={`${archivo.variable} ${archivoBlack.variable} ${robotoMono.variable}`}
    >
      <body className="bg-pollos-papel font-sans text-pollos-carbon">
        <main className="relative">{props.children}</main>
      </body>
    </html>
  )
}
