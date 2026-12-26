"use client";

import { ActionIcon, useComputedColorScheme, useMantineColorScheme } from "@mantine/core";
import { useMounted } from "@mantine/hooks";
import { Moon, Sun } from "lucide-react";
import classes from "./ThemeToggle.module.css";

/** Bascule entre les thèmes clair et sombre ; le choix est mémorisé par Mantine. */
export const ThemeToggle = () => {
  const { setColorScheme } = useMantineColorScheme();
  const scheme = useComputedColorScheme("light", { getInitialValueInEffect: true });
  // Mantine lit le choix mémorisé dès le premier rendu, alors que le serveur ne le connaît pas :
  // le libellé n'en tient compte qu'une fois monté, et le CSS choisit l'icône (sans clignotement).
  const mounted = useMounted();
  const dark = mounted && scheme === "dark";
  return (
    <ActionIcon
      variant="subtle"
      size="lg"
      className={classes.toggle}
      onClick={() => setColorScheme(dark ? "light" : "dark")}
      aria-label={dark ? "Passer au thème clair" : "Passer au thème sombre"}
    >
      <Sun className="mantine-light-hidden" aria-hidden="true" />
      <Moon className="mantine-dark-hidden" aria-hidden="true" />
    </ActionIcon>
  );
};
