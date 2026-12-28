"use client";

import { useClickOutside, useWindowEvent } from "@mantine/hooks";
import { ChevronDown, Menu, Search, X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { ThemeToggle } from "../../core/theme-toggle/ThemeToggle.tsx";
import { useNavigation } from "../../lib/navigation.tsx";
import classes from "./Header.module.css";

export type NavLinkItem = {
  label: string;
  href: string;
  /** Page récente : badge « nouveau » sur le lien, point sur sa rubrique et sur le bouton du menu. */
  nouveau?: boolean;
};
export type NavItem = NavLinkItem | { label: string; items: NavLinkItem[] };

export type HeaderProps = {
  /** Rubriques du menu : un lien, ou un groupe de liens ouvert dans un menu déroulant. */
  navigation: NavItem[];
  /** Lien de recherche (icône). */
  searchHref?: string;
  /** Appel à l'action à droite (« Nous soutenir »). */
  cta?: NavLinkItem;
  /** Logo ou nom du site, lien vers l'accueil. */
  brand?: ReactNode;
  /** Nom accessible du lien de la marque (il doit contenir le texte visible). */
  brandLabel?: string;
};

const isGroup = (item: NavItem): item is { label: string; items: NavLinkItem[] } => "items" in item;

const aDuNouveau = (item: NavItem) => isGroup(item) && item.items.some((sub) => sub.nouveau);

const BadgeNouveau = () => <span className={classes.nouveau}>nouveau</span>;

/** Page courante ou l'une de ses sous-pages. */
const isActive = (pathname: string, href: string) =>
  href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

/**
 * Rubrique de navigation : motif « disclosure » du W3C (bouton `aria-expanded` + liste de
 * liens), recommandé pour la navigation d'un site plutôt que `role="menu"`.
 * Se ferme par Échap, par un clic à l'extérieur, en la quittant au clavier ou en suivant un lien.
 */
const NavGroup = ({
  group,
  pathname,
}: {
  group: { label: string; items: NavLinkItem[] };
  pathname: string;
}) => {
  const [open, setOpen] = useState(false);
  const ref = useClickOutside<HTMLDivElement>(() => setOpen(false));
  const button = useRef<HTMLButtonElement>(null);
  const { Link: RouterLink } = useNavigation();
  // Identifiant stable et unique, même avec des accents dans le libellé (« Données »).
  const id = `rubrique-${useId().replace(/:/g, "")}`;
  // Quitter la rubrique au clavier (Tab) la referme, comme un clic à l'extérieur.
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const onFocusOut = (event: FocusEvent) => {
      if (!(event.relatedTarget instanceof Node && node.contains(event.relatedTarget))) {
        setOpen(false);
      }
    };
    node.addEventListener("focusout", onFocusOut);
    return () => node.removeEventListener("focusout", onFocusOut);
  }, [ref]);
  useWindowEvent("keydown", (event) => {
    if (open && event.key === "Escape") {
      setOpen(false);
      button.current?.focus();
    }
  });
  return (
    <div ref={ref} className={classes.group}>
      <button
        ref={button}
        type="button"
        className={classes.navItem}
        aria-expanded={open}
        aria-controls={id}
        data-active={group.items.some((sub) => isActive(pathname, sub.href)) || undefined}
        onClick={() => setOpen((value) => !value)}
      >
        {group.label}
        {/* Appoint visuel : le badge « nouveau » du lien porte l'information. */}
        {aDuNouveau(group) ? <span className={classes.point} aria-hidden="true" /> : null}
        <ChevronDown className={classes.chevron} aria-hidden="true" />
      </button>
      <ul id={id} className={classes.dropdown} hidden={!open}>
        {group.items.map((sub) => (
          <li key={sub.href}>
            <RouterLink
              href={sub.href}
              className={classes.dropdownLink}
              aria-current={isActive(pathname, sub.href) ? "page" : undefined}
              onClick={() => setOpen(false)}
            >
              {sub.label}
              {sub.nouveau ? <BadgeNouveau /> : null}
            </RouterLink>
          </li>
        ))}
      </ul>
    </div>
  );
};

/** Largeur à partir de laquelle les rubriques sont dans la barre (voir `.desktopNav`). */
const ORDINATEUR = "(min-width: 768px)";

/**
 * Menu mobile : ouvert, la page derrière ne défile plus. Il se referme par Échap (le focus revient
 * au bouton) et quand l'écran passe en largeur d'ordinateur, où il est masqué.
 */
const useMenuMobile = () => {
  const [ouvert, setOuvert] = useState(false);
  const bouton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!ouvert) return;
    const avant = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const ordinateur = window.matchMedia(ORDINATEUR);
    const surLargeur = () => {
      if (ordinateur.matches) setOuvert(false);
    };
    ordinateur.addEventListener("change", surLargeur);
    return () => {
      document.body.style.overflow = avant;
      ordinateur.removeEventListener("change", surLargeur);
    };
  }, [ouvert]);
  useWindowEvent("keydown", (event) => {
    if (ouvert && event.key === "Escape") {
      setOuvert(false);
      bouton.current?.focus();
    }
  });
  return {
    ouvert,
    bouton,
    basculer: () => setOuvert((valeur) => !valeur),
    fermer: () => setOuvert(false),
  };
};

/**
 * En-tête du site : marque, rubriques (menus déroulants accessibles au clavier), recherche,
 * thème, appel à l'action ; sur mobile, le menu se déroule sous
 * l'en-tête.
 */
export const Header = ({
  navigation,
  searchHref = "/recherche",
  cta,
  brand = "CLAIR",
  brandLabel = "CLAIR, accueil",
}: HeaderProps) => {
  const { pathname, Link: RouterLink } = useNavigation();
  const menu = useMenuMobile();
  const menuId = `menu-${useId().replace(/:/g, "")}`;

  return (
    <header className={classes.header}>
      <div className={classes.inner}>
        <RouterLink href="/" className={classes.brand} aria-label={brandLabel}>
          {brand}
        </RouterLink>

        <nav className={classes.desktopNav} aria-label="Navigation principale">
          <ul className={classes.list}>
            {navigation.map((item) =>
              isGroup(item) ? (
                <li key={item.label}>
                  <NavGroup group={item} pathname={pathname} />
                </li>
              ) : (
                <li key={item.href}>
                  <RouterLink
                    href={item.href}
                    className={classes.navItem}
                    aria-current={isActive(pathname, item.href) ? "page" : undefined}
                  >
                    {item.label}
                  </RouterLink>
                </li>
              ),
            )}
          </ul>
        </nav>

        <div className={classes.actions}>
          <RouterLink href={searchHref} className={classes.iconLink} aria-label="Rechercher">
            <Search aria-hidden="true" />
          </RouterLink>
          <ThemeToggle />
          {cta ? (
            <RouterLink href={cta.href} className={classes.cta}>
              {cta.label}
            </RouterLink>
          ) : null}
          <button
            ref={menu.bouton}
            type="button"
            className={classes.burger}
            aria-label={menu.ouvert ? "Fermer le menu" : "Ouvrir le menu"}
            aria-expanded={menu.ouvert}
            aria-controls={menuId}
            onClick={menu.basculer}
          >
            {!menu.ouvert && navigation.some(aDuNouveau) ? (
              <span className={classes.pointMenu} aria-hidden="true" />
            ) : null}
            {menu.ouvert ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </button>
        </div>
      </div>

      <div id={menuId} className={classes.menu} hidden={!menu.ouvert}>
        <nav className={classes.menuContenu} aria-label="Navigation principale (mobile)">
          {navigation.map((item) =>
            isGroup(item) ? (
              <div key={item.label}>
                <p className={classes.menuTitre}>{item.label}</p>
                {item.items.map((sub) => (
                  <RouterLink
                    key={sub.href}
                    href={sub.href}
                    className={`${classes.menuLien} ${classes.menuSousLien}`}
                    aria-current={isActive(pathname, sub.href) ? "page" : undefined}
                    onClick={menu.fermer}
                  >
                    {sub.label}
                    {sub.nouveau ? <BadgeNouveau /> : null}
                  </RouterLink>
                ))}
              </div>
            ) : (
              <RouterLink
                key={item.href}
                href={item.href}
                className={classes.menuLien}
                aria-current={isActive(pathname, item.href) ? "page" : undefined}
                onClick={menu.fermer}
              >
                {item.label}
              </RouterLink>
            ),
          )}
          {cta ? (
            <RouterLink
              href={cta.href}
              className={`${classes.menuLien} ${classes.menuCta}`}
              onClick={menu.fermer}
            >
              {cta.label}
            </RouterLink>
          ) : null}
        </nav>
      </div>
    </header>
  );
};
