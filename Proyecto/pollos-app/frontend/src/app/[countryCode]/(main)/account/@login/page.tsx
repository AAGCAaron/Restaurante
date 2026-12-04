import { Metadata } from "next"

import LoginTemplate from "@modules/account/templates/login-template"

export const metadata: Metadata = {
  title: "Entrar",
  description: "Entra a tu cuenta de Los Pollos Hermanos.",
}

export default function Login() {
  return <LoginTemplate />
}
