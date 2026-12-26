"use client";

import { useNouveautesNonVues } from "@clair/screens";
import { Header } from "@clair/ui";
import { cta, navigation } from "@/lib/site-config.ts";

/** En-tête du site : les pages récentes que ce visiteur n'a pas encore ouvertes sont signalées. */
export const EnTete = () => {
  const nonVue = useNouveautesNonVues();
  return (
    <Header
      navigation={navigation.map((rubrique) =>
        "items" in rubrique
          ? {
              ...rubrique,
              items: rubrique.items.map((lien) => ({ ...lien, nouveau: nonVue(lien.href) })),
            }
          : rubrique,
      )}
      cta={cta}
    />
  );
};
