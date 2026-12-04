"use client"

import { Popover, PopoverPanel, Transition } from "@headlessui/react"
import { ArrowRightMini, XMark } from "@medusajs/icons"
import { clx, useToggleState } from "@medusajs/ui"
import { Fragment } from "react"

import { Locale } from "@lib/data/locales"
import { HttpTypes } from "@medusajs/types"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import CountrySelect from "../country-select"
import LanguageSelect from "../language-select"

// El testid se conserva en inglés porque las pruebas e2e ya lo usan; lo que
// cambia es la etiqueta que lee el cliente.
const ENTRADAS_MENU = [
  { etiqueta: "Inicio", href: "/", testid: "home" },
  { etiqueta: "El menú", href: "/store", testid: "store" },
  { etiqueta: "Mi cuenta", href: "/account", testid: "account" },
  { etiqueta: "Mi canasta", href: "/cart", testid: "cart" },
]

type SideMenuProps = {
  regions: HttpTypes.StoreRegion[] | null
  locales: Locale[] | null
  currentLocale: string | null
}

const SideMenu = ({ regions, locales, currentLocale }: SideMenuProps) => {
  const countryToggleState = useToggleState()
  const languageToggleState = useToggleState()

  return (
    <div className="h-full">
      <div className="flex h-full items-center">
        <Popover className="flex h-full">
          {({ open, close }) => (
            <>
              <div className="relative flex h-full">
                <Popover.Button
                  data-testid="nav-menu-button"
                  className="relative flex h-full min-h-[44px] items-center gap-x-2 text-white/70 transition-colors duration-200 ease-out hover:text-pollos-amarillo focus:outline-none"
                >
                  <span aria-hidden="true" className="flex flex-col gap-[3px]">
                    <span className="block h-[2px] w-[18px] bg-current" />
                    <span className="block h-[2px] w-[18px] bg-current" />
                    <span className="block h-[2px] w-[13px] bg-current" />
                  </span>
                  <span className="hidden xsmall:inline">Menú</span>
                </Popover.Button>
              </div>

              {open && (
                <div
                  className="pointer-events-auto fixed inset-0 z-[50] bg-pollos-carbon/40"
                  onClick={close}
                  data-testid="side-menu-backdrop"
                />
              )}

              <Transition
                show={open}
                as={Fragment}
                enter="transition ease-out duration-150"
                enterFrom="opacity-0 -translate-x-2"
                enterTo="opacity-100 translate-x-0"
                leave="transition ease-in duration-150"
                leaveFrom="opacity-100 translate-x-0"
                leaveTo="opacity-0 -translate-x-2"
              >
                <PopoverPanel className="sobre-carbon fixed inset-y-0 left-0 z-[51] flex h-screen w-[86vw] max-w-[380px] flex-col text-sm text-white">
                  <div
                    data-testid="nav-menu-popup"
                    className="flex h-full flex-col justify-between overflow-y-auto border-r-[3px] border-pollos-amarillo bg-pollos-carbon p-6"
                  >
                    <div className="flex items-center justify-between">
                      <span className="rotulo text-[15px] text-pollos-amarillo">
                        Los Pollos Hermanos
                      </span>
                      <button
                        data-testid="close-menu-button"
                        onClick={close}
                        aria-label="Cerrar el menú"
                        className="flex h-11 w-11 items-center justify-center rounded-lg text-white/70 transition-colors hover:bg-white/10 hover:text-white"
                      >
                        <XMark />
                      </button>
                    </div>

                    <ul className="flex flex-col items-start justify-start gap-5 py-10">
                      {ENTRADAS_MENU.map(({ etiqueta, href, testid }) => (
                        <li key={testid}>
                          <LocalizedClientLink
                            href={href}
                            className="font-display text-[26px] uppercase leading-none tracking-[0.01em] text-white transition-colors hover:text-pollos-amarillo"
                            onClick={close}
                            data-testid={`${testid}-link`}
                          >
                            {etiqueta}
                          </LocalizedClientLink>
                        </li>
                      ))}
                    </ul>

                    <div className="flex flex-col gap-y-5 border-t border-white/10 pt-6 text-white/60">
                      {!!locales?.length && (
                        <div
                          className="flex justify-between"
                          onMouseEnter={languageToggleState.open}
                          onMouseLeave={languageToggleState.close}
                        >
                          <LanguageSelect
                            toggleState={languageToggleState}
                            locales={locales}
                            currentLocale={currentLocale}
                          />
                          <ArrowRightMini
                            className={clx(
                              "transition-transform duration-150",
                              languageToggleState.state ? "-rotate-90" : ""
                            )}
                          />
                        </div>
                      )}
                      <div
                        className="flex justify-between"
                        onMouseEnter={countryToggleState.open}
                        onMouseLeave={countryToggleState.close}
                      >
                        {regions && (
                          <CountrySelect
                            toggleState={countryToggleState}
                            regions={regions}
                          />
                        )}
                        <ArrowRightMini
                          className={clx(
                            "transition-transform duration-150",
                            countryToggleState.state ? "-rotate-90" : ""
                          )}
                        />
                      </div>
                      <p className="font-mono text-[10px] leading-relaxed text-white/40">
                        © {new Date().getFullYear()} Los Pollos Hermanos ·
                        Proyecto académico, Facultad de Ingeniería, UNAM.
                      </p>
                    </div>
                  </div>
                </PopoverPanel>
              </Transition>
            </>
          )}
        </Popover>
      </div>
    </div>
  )
}

export default SideMenu
