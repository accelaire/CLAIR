"use client";

import type { TexteRepris } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { ArrowRight, Copy } from "lucide-react";
import { useId, useState } from "react";
import { EtatDossier } from "../shared/fiche/EtatDossier.tsx";
import { dateLongue } from "../shared/gouvernements/gouvernements.ts";
import { Panneau } from "../shared/panneau/Panneau.tsx";
import classes from "./TextesRepris.module.css";

type Sens = "reprend" | "reprisPar";

/** Un texte fourre-tout en reprend des dizaines : les plus forts d'abord (ordre de l'API). */
const VISIBLES = 5;

/**
 * Ce que la ligne dit du lien entre les deux textes. `partRetrouvee` mesure toujours le texte
 * ancien : celui de la ligne quand ce dossier le reprend, ce dossier-ci quand la ligne le reprend.
 */
export const relationDuTexte = (
  { relation, partRetrouvee }: Pick<TexteRepris, "relation" | "partRetrouvee">,
  sens: Sens,
): string => {
  const part = Math.round(partRetrouvee * 100);
  if (relation === "reprend") {
    return sens === "reprend"
      ? `En reprend l’essentiel (${part} % de ce texte)`
      : `Reprend l’essentiel de celui-ci (${part} %)`;
  }
  return sens === "reprend" ? "En reprend une partie" : "Reprend une partie de celui-ci";
};

const Ligne = ({ texte, sens }: { texte: TexteRepris; sens: Sens }) => {
  const { Link } = useNavigation();
  const { auteur } = texte;
  return (
    <li>
      <Link href={`/dossiers/${encodeURIComponent(texte.uid)}`} className={classes.texte}>
        <span className={classes.corps}>
          <span className={classes.reperes}>
            <span className={classes.legislature}>{texte.legislature}e législature</span>
            {texte.dateDepot ? <span>Déposé le {dateLongue(texte.dateDepot)}</span> : null}
            {texte.etat ? <EtatDossier etat={texte.etat} size="xs" /> : null}
          </span>
          <span className={classes.titre}>{texte.titre}</span>
          <span className={classes.relation}>
            <span>{relationDuTexte(texte, sens)}</span>
            {auteur ? (
              <span className={classes.auteur}>
                · {auteur.nom}
                {auteur.groupe ? (
                  <>
                    <span
                      className={classes.pastille}
                      style={{ backgroundColor: auteur.groupe.couleur ?? undefined }}
                      aria-hidden="true"
                    />
                    {auteur.groupe.nom}
                  </>
                ) : null}
              </span>
            ) : null}
          </span>
        </span>
        <ArrowRight aria-hidden="true" />
      </Link>
    </li>
  );
};

const Liste = ({
  titre,
  sousTitre,
  textes,
  sens,
}: {
  titre: string;
  sousTitre: string;
  textes: readonly TexteRepris[];
  sens: Sens;
}) => {
  const [tout, setTout] = useState(false);
  const id = useId();
  if (textes.length === 0) return null;
  const autres = textes.length - VISIBLES;
  return (
    <div className={classes.liste}>
      <div className={classes.entete}>
        <h3 className={classes.sens}>
          {titre} <span>({textes.length})</span>
        </h3>
        <p>{sousTitre}</p>
      </div>
      <ul id={id} className={classes.textes}>
        {(tout ? textes : textes.slice(0, VISIBLES)).map((texte) => (
          <Ligne key={texte.uid} texte={texte} sens={sens} />
        ))}
      </ul>
      {autres > 0 ? (
        <button
          type="button"
          className={classes.plus}
          aria-expanded={tout}
          aria-controls={id}
          onClick={() => setTout((valeur) => !valeur)}
        >
          {tout ? "Voir moins" : autres === 1 ? "Voir le dernier" : `Voir les ${autres} autres`}
        </button>
      ) : null}
    </div>
  );
};

/**
 * Textes déposés avant ce dossier qu'il reprend, et déposés après qui le reprennent. Rapprochement
 * automatique de CLAIR, sans IA, dit comme tel. Reprend `TextesRepris` de apps/web.
 */
export const TextesRepris = ({
  reprend = [],
  reprisPar = [],
}: {
  reprend?: readonly TexteRepris[];
  reprisPar?: readonly TexteRepris[];
}) =>
  reprend.length === 0 && reprisPar.length === 0 ? null : (
    <div className={classes.bloc}>
      <Panneau
        titre="Textes déjà déposés ou redéposés"
        icone={Copy}
        mention="Rapprochement automatique : les textes déposés à l'Assemblée sont comparés mot pour mot, sans IA."
      >
        <Liste
          titre="Ce texte reprend"
          sousTitre="Textes déposés avant lui"
          textes={reprend}
          sens="reprend"
        />
        <Liste
          titre="Repris par"
          sousTitre="Textes déposés après lui"
          textes={reprisPar}
          sens="reprisPar"
        />
      </Panneau>
    </div>
  );
