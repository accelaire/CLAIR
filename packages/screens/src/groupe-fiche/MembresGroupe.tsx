"use client";

import { type Chambre, type GroupeMembre, presenceDe } from "@clair/data";
import { type SortDirection, useNavigation } from "@clair/ui";
import { ChevronDown, MapPin, ShieldCheck, Users, Vote } from "lucide-react";
import { formatNombre } from "../groupes-liste/format.ts";
import classes from "./GroupeFicheScreen.module.css";
import { parseGroupeFicheParams, type TriMembres } from "./params.ts";

type MembresGroupeProps = {
  chambre: Chambre;
  membres: GroupeMembre[];
  tri: TriMembres;
  ordre: SortDirection;
  onTriChange: (tri: TriMembres) => void;
};

const CHEMINS = { assemblee: "/deputes", senat: "/senateurs" } as const;

const TRIS: { value: TriMembres; label: string }[] = [
  { value: "nom", label: "Alphabétique" },
  { value: "presence", label: "Présence" },
  { value: "loyaute", label: "Loyauté" },
];

/** Présence d'un membre : aux votes solennels au Sénat, où les scrutins ordinaires se votent par groupe (#108). */
const presenceMembre = (chambre: Chambre, membre: GroupeMembre) =>
  presenceDe(chambre, {
    presence: membre.statsPresence,
    presenceSolennel: membre.statsPresenceSolennel,
  });

/** Membres dans l'ordre demandé ; une statistique absente passe après les autres. */
const trier = (
  membres: GroupeMembre[],
  chambre: Chambre,
  tri: TriMembres,
  ordre: SortDirection,
) => {
  const sens = ordre === "ascending" ? 1 : -1;
  const valeur = (membre: GroupeMembre) =>
    (tri === "presence" ? presenceMembre(chambre, membre) : membre.statsLoyaute) ?? -1;
  return [...membres].sort((a, b) =>
    tri === "nom"
      ? sens * a.nom.localeCompare(b.nom, "fr")
      : sens * (valeur(a) - valeur(b)) || a.nom.localeCompare(b.nom, "fr"),
  );
};

/** Un membre : photo ou initiales, nom, circonscription, présence et loyauté. */
const CarteMembre = ({ membre, chambre }: { membre: GroupeMembre; chambre: Chambre }) => {
  const { Link } = useNavigation();
  const presence = presenceMembre(chambre, membre);
  const libellePresence = chambre === "senat" ? "Présence aux votes solennels" : "Participation";
  return (
    <li>
      <Link href={`${CHEMINS[chambre]}/${membre.slug}`} className={classes.membre}>
        <span className={classes.photo} aria-hidden="true">
          {membre.photoUrl ? (
            <img src={membre.photoUrl} alt="" loading="lazy" />
          ) : (
            `${membre.prenom.charAt(0)}${membre.nom.charAt(0)}`
          )}
        </span>
        <span className={classes.membreTexte}>
          <span className={classes.membreNom}>
            {membre.prenom} {membre.nom}
          </span>
          <span className={classes.membreInfos}>
            <span className={classes.membreLieu}>
              {membre.circonscription ? (
                <>
                  <MapPin aria-hidden="true" />
                  <span>
                    {membre.circonscription.departement} - {membre.circonscription.numero}
                  </span>
                </>
              ) : null}
            </span>
            <span className={classes.membreStats}>
              {presence !== null ? (
                <span title={libellePresence}>
                  <Vote aria-hidden="true" />
                  <span className="clair-visually-hidden">{libellePresence} : </span>
                  {presence}%
                </span>
              ) : null}
              {membre.statsLoyaute !== null ? (
                <span title="Loyauté">
                  <ShieldCheck aria-hidden="true" />
                  <span className="clair-visually-hidden">Loyauté : </span>
                  {membre.statsLoyaute}%
                </span>
              ) : null}
            </span>
          </span>
        </span>
      </Link>
    </li>
  );
};

/** Membres actifs du groupe, une carte par élu ; le tri vit dans l'URL. */
export const MembresGroupe = ({
  chambre,
  membres,
  tri,
  ordre,
  onTriChange,
}: MembresGroupeProps) => (
  <section aria-labelledby="membres">
    <div className={classes.membresTete}>
      <h2 id="membres" className={classes.titreMembres}>
        Membres du groupe ({formatNombre(membres.length)})
      </h2>
      <span className={classes.tri}>
        <select
          aria-label="Trier les membres"
          value={tri}
          onChange={(event) =>
            onTriChange(parseGroupeFicheParams({ tri: event.currentTarget.value }).tri)
          }
        >
          {TRIS.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <ChevronDown aria-hidden="true" />
      </span>
    </div>
    {membres.length > 0 ? (
      <ul className={classes.membres}>
        {trier(membres, chambre, tri, ordre).map((membre) => (
          <CarteMembre key={membre.id} membre={membre} chambre={chambre} />
        ))}
      </ul>
    ) : (
      <div className={classes.aucunMembre}>
        <Users aria-hidden="true" />
        <p>Aucun membre actif dans ce groupe.</p>
      </div>
    )}
  </section>
);
