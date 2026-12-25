"use client";

import type { CommissionAncienMembre, CommissionMembre, MembreParlementaire } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { ChevronDown, ChevronRight, Users } from "lucide-react";
import { useId, useState } from "react";
import { jourCourt } from "../shared/reunions/reunions.ts";
import { parlementaireHref } from "../shared/scrutins.ts";
import classes from "./CommissionFicheScreen.module.css";

/** Rang d'une qualité : présidence, vice-présidences, secrétaires, rapporteurs, puis membres. */
export const rangQualite = (qualite: string | null) => {
  const libelle = qualite?.toLowerCase() ?? "";
  if (libelle.startsWith("président")) return 0;
  if (libelle.startsWith("vice-président") || libelle.startsWith("vice président")) return 1;
  if (libelle.startsWith("secrétaire")) return 2;
  if (libelle.startsWith("rapporteur")) return 3;
  return libelle ? 10 : 99;
};

/**
 * Membres actuels sans doublon, présidence d'abord. L'API renvoie un mandat par qualité : une
 * présidente apparaît aussi comme simple « Membre ». On garde sa qualité la plus haute.
 */
export const membresUniques = (membres: CommissionMembre[]) => {
  const vus = new Set<string>();
  return [...membres]
    .sort((a, b) => rangQualite(a.qualite) - rangQualite(b.qualite))
    .filter(({ parlementaire }) => {
      if (vus.has(parlementaire.id)) return false;
      vus.add(parlementaire.id);
      return true;
    });
};

/** Qualité affichée en badge ; « Membre » n'apprend rien et n'est pas affiché. */
const qualiteAffichee = (qualite: string | null) =>
  qualite && qualite.toLowerCase() !== "membre" ? qualite : null;

/** Une ligne : photo, nom, qualité, groupe et, pour un ancien membre, sa période. */
const LigneMembre = ({
  parlementaire,
  qualite,
  periode = null,
}: {
  parlementaire: MembreParlementaire;
  qualite: string | null;
  periode?: string | null;
}) => {
  const { Link } = useNavigation();
  const badge = qualiteAffichee(qualite);
  return (
    <li>
      <Link
        href={parlementaireHref(parlementaire.chambre, parlementaire.slug)}
        className={classes.membre}
        data-ancien={periode ? true : undefined}
      >
        <span className={classes.photo}>
          {parlementaire.photoUrl ? (
            <img src={parlementaire.photoUrl} alt="" loading="lazy" />
          ) : (
            <Users aria-hidden="true" />
          )}
        </span>
        <div className={classes.identite}>
          <h3 className={classes.nomMembre}>
            <span>
              {parlementaire.prenom} {parlementaire.nom}
            </span>
            {badge ? (
              <span className={classes.qualite} data-presidence={rangQualite(qualite) <= 1}>
                {badge}
              </span>
            ) : null}
          </h3>
          {parlementaire.groupe ? (
            <span className={classes.groupe}>
              <span
                className={classes.couleur}
                style={{ backgroundColor: parlementaire.groupe.couleur || "#888" }}
              />
              <span>{parlementaire.groupe.nom}</span>
            </span>
          ) : null}
          {periode ? <span className={classes.periode}>{periode}</span> : null}
        </div>
        <ChevronRight className={classes.chevron} aria-hidden="true" />
      </Link>
    </li>
  );
};

/**
 * Membres actuels (présidence d'abord), puis anciens membres repliés avec leur période. Chaque
 * ligne mène à la fiche du parlementaire ; la qualité est écrite à côté du nom.
 */
export const MembresCommission = ({
  membres,
  anciens,
}: {
  membres: CommissionMembre[];
  anciens: CommissionAncienMembre[];
}) => {
  const [voirAnciens, setVoirAnciens] = useState(false);
  const idAnciens = useId();
  const tries = membresUniques(membres);

  if (tries.length === 0 && anciens.length === 0) {
    return <p className={classes.vide}>Aucun membre enregistré pour cette commission.</p>;
  }

  return (
    <div className={classes.blocMembres}>
      {tries.length > 0 ? (
        <ul className={classes.membres}>
          {tries.map(({ qualite, parlementaire }) => (
            <LigneMembre key={parlementaire.id} parlementaire={parlementaire} qualite={qualite} />
          ))}
        </ul>
      ) : (
        <p className={classes.sansActuel}>Aucun membre actuel enregistré.</p>
      )}
      {anciens.length > 0 ? (
        <div>
          <button
            type="button"
            className={classes.anciens}
            aria-expanded={voirAnciens}
            aria-controls={idAnciens}
            onClick={() => setVoirAnciens((etat) => !etat)}
          >
            <span>Anciens membres ({anciens.length})</span>
            <ChevronDown aria-hidden="true" />
          </button>
          <div id={idAnciens} hidden={!voirAnciens}>
            {voirAnciens ? (
              <ul className={classes.membresAnciens}>
                {anciens.map((membre) => (
                  <LigneMembre
                    key={`${membre.parlementaire.id}-${membre.dateDebut}`}
                    parlementaire={membre.parlementaire}
                    qualite={membre.qualite}
                    periode={`${jourCourt(membre.dateDebut)}${membre.dateFin ? ` → ${jourCourt(membre.dateFin)}` : ""}`}
                  />
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
};
