import { getBaseURL } from "@lib/util/env"
import { Metadata } from "next"
import "styles/globals.css"

export const metadata: Metadata = {
  metadataBase: new URL(getBaseURL()),
  title: {
    default: "Los Pollos Hermanos",
    template: "%s | Los Pollos Hermanos",
  },
}

export default function RootLayout(props: { children: React.ReactNode }) {
  return (
    <html lang="es-MX" data-mode="light">
      <body>
        <main className="relative">{props.children}</main>
      </body>
    </html>
  )
}
