"use client";

import type { DecompteGroupe, PositionVote, ScrutinDetail, VoteParlementaire } from "@clair/data";
import { couleurGroupe, ParlementaireAvatar, SearchInput, useNavigation } from "@clair/ui";
import { CircleCheck, CircleMinus, CircleX, Info, type LucideIcon, Users } from "lucide-react";
import { useRef, useState } from "react";
import { parlementaireHref } from "../shared/scrutins.ts";
import { POSITIONS, type ScrutinFicheParams } from "./params.ts";
import classes from "./VotesOnglet.module.css";

const CONFIG: Record<PositionVote, { libelle: string; Icone: LucideIcon }> = {
  pour: { libelle: "Pour", Icone: CircleCheck },
  contre: { libelle: "Contre", Icone: CircleX },
  abstention: { libelle: "Abstention", Icone: CircleMinus },
  absent: { libelle: "Non-votant", Icone: Users },
};

/** Le Congrès réunit députés et sénateurs. */
const VOTANTS: Record<ScrutinDetail["chambre"], string> = {
  assemblee: "députés",
  senat: "sénateurs",
  congres: "parlementaires",
};

/** Élus montrés d'abord sur mobile, où la liste se lit dans la page et non dans un cadre. */
const PAR_TRANCHE_MOBILE = 30;

const normaliser = (texte: string) =>
  texte
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Votants dont le nom contient tous les mots cherchés, sans accents ni casse, par ordre de nom. */
const chercher = (votes: readonly VoteParlementaire[], recherche: string) => {
  const mots = normaliser(recherche).split(" ").filter(Boolean);
  return votes
    .filter(({ parlementaire }) => {
      const nom = normaliser(`${parlementaire.prenom} ${parlementaire.nom}`);
      return mots.every((mot) => nom.includes(mot));
    })
    .sort(
      (a, b) =>
        a.parlementaire.nom.localeCompare(b.parlementaire.nom, "fr", { sensitivity: "base" }) ||
        a.parlementaire.prenom.localeCompare(b.parlementaire.prenom, "fr", { sensitivity: "base" }),
    );
};

const voix = ({ pour, contre, abstention }: DecompteGroupe) => pour + contre + abstention;

/** Barre pour, abstention, contre : décorative, les nombres écrits à côté portent l'information. */
const Barre = ({ decompte, nombres = false }: { decompte: DecompteGroupe; nombres?: boolean }) => {
  const total = voix(decompte);
  return (
    <div className={nombres ? classes.grandeBarre : classes.barre} aria-hidden="true">
      {total > 0
        ? (["pour", "abstention", "contre"] as const).map((position) => {
            const part = (decompte[position] / total) * 100;
            return (
              <span key={position} data-position={position} style={{ width: `${part}%` }}>
                {nombres && part > 10 ? decompte[position] : null}
              </span>
            );
          })
        : null}
    </div>
  );
};

/** Un votant : toute la ligne mène à sa fiche. */
const Elu = ({ vote, avecPosition }: { vote: VoteParlementaire; avecPosition: boolean }) => {
  const { Link } = useNavigation();
  const { parlementaire: p, position } = vote;
  const nom = `${p.prenom} ${p.nom}`;
  return (
    <Link href={parlementaireHref(p.chambre, p.slug)} className={classes.elu}>
      <span className={classes.portrait}>
        <ParlementaireAvatar nom={nom} photoUrl={p.photoUrl} size="sm" decorative />
      </span>
      <span className={classes.eluInfos}>
        <span className={classes.eluNom}>{nom}</span>
        {p.groupe ? (
          <span className={classes.eluGroupe}>
            <span
              className={classes.pastille}
              style={{ background: couleurGroupe(p.groupe.nom, p.groupe.couleur) }}
              aria-hidden="true"
            />
            {p.groupe.nom}
          </span>
        ) : null}
      </span>
      {avecPosition ? (
        <span className={classes.eluPosition} data-position={position}>
          {CONFIG[position].libelle}
        </span>
      ) : null}
    </Link>
  );
};

type VotesOngletProps = {
  scrutin: ScrutinDetail;
  params: ScrutinFicheParams;
  update: (patch: Partial<ScrutinFicheParams>) => void;
};

/**
 * Onglet « Vote » : répartition des voix, décompte par groupe politique et position de chaque élu.
 * Une ligne de groupe filtre le détail ; groupe, position et recherche sont dans l'URL.
 */
export const VotesOnglet = ({ scrutin, params, update }: VotesOngletProps) => {
  const [limite, setLimite] = useState(PAR_TRANCHE_MOBILE);
  const detail = useRef<HTMLElement>(null);
  const { votesByPosition, votesByGroupe } = scrutin;
  const { groupe, elu } = params;
  const complets = scrutin.votesComplets !== false;
  const votants = VOTANTS[scrutin.chambre];
  const votant = votants.replace(/s$/, "");

  const votesDe = (position: PositionVote) =>
    votesByPosition[position].filter(
      (vote) => !groupe || vote.parlementaire.groupe?.nom === groupe,
    );
  // La position choisie, tant qu'elle compte des votes ; sinon la première qui en a.
  const presentes = POSITIONS.filter((position) => votesDe(position).length > 0);
  const choisie = params.position || "pour";
  const position = presentes.includes(choisie) ? choisie : presentes[0];
  const enRecherche = normaliser(elu) !== "";
  const affiches = enRecherche
    ? chercher(POSITIONS.flatMap(votesDe), elu)
    : position
      ? votesDe(position)
      : [];
  const reste = affiches.length - limite;

  const groupes = Object.entries(votesByGroupe).sort(([, a], [, b]) => voix(b) - voix(a));
  const voixDuGroupe = groupe ? votesByGroupe[groupe] : undefined;
  // Quand seuls les dissidents sont nommés, l'effectif d'un groupe est celui de ses voix publiées.
  const effectif = !groupe
    ? scrutin.totalVotes
    : !complets && voixDuGroupe
      ? voix(voixDuGroupe)
      : POSITIONS.reduce((somme, p) => somme + votesDe(p).length, 0);

  const choisirPosition = (p: PositionVote) => {
    setLimite(PAR_TRANCHE_MOBILE);
    update({ position: p === "pour" ? "" : p, elu: "" });
  };
  const filtrerGroupe = (sigle: string) => {
    setLimite(PAR_TRANCHE_MOBILE);
    update({ groupe: sigle });
    // Sur mobile, le détail est au-dessus des groupes, hors de l'écran : on y ramène le lecteur.
    const cadre = detail.current?.getBoundingClientRect();
    if (sigle && cadre && (cadre.top < 0 || cadre.top > window.innerHeight * 0.6)) {
      detail.current?.scrollIntoView?.({ block: "start" });
    }
  };

  const decompte: DecompteGroupe = {
    pour: scrutin.nombrePour,
    contre: scrutin.nombreContre,
    abstention: scrutin.nombreAbstention,
    absent: votesByPosition.absent.length,
  };
  const exprimes = voix(decompte);
  const pourcent = (nombre: number) =>
    exprimes > 0 ? `(${((nombre / exprimes) * 100).toFixed(0)}%)` : "(0%)";
  const legende = [
    { cle: "pour", libelle: "pour", part: pourcent(decompte.pour) },
    { cle: "abstention", libelle: "abstention", part: null },
    { cle: "contre", libelle: "contre", part: pourcent(decompte.contre) },
    { cle: "absent", libelle: "non-votants", part: null },
  ] as const;

  let vide = complets
    ? "Aucun vote"
    : "Aucun député nommé : l'Assemblée ne nomme que ceux qui n'ont pas suivi leur groupe et les non-votants.";
  if (enRecherche) {
    vide = complets
      ? `Aucun ${votant} ne correspond à « ${elu} »${groupe ? " dans ce groupe" : ""}`
      : `« ${elu} » n'est pas parmi les députés nommés : pour ce scrutin, l'Assemblée ne nomme que ceux qui n'ont pas suivi leur groupe et les non-votants.`;
  }

  return (
    <div className={classes.onglet}>
      {complets ? null : (
        <div role="note" className={classes.note}>
          <Info aria-hidden="true" />
          <div>
            <p className={classes.noteTitre}>Seuls les votes divergents sont publiés</p>
            <p>
              Pour ce scrutin, l'Assemblée nationale n'a publié que la position de chaque groupe,
              ses voix, et le nom des députés qui ne l'ont pas suivie (article 68 du Règlement alors
              en vigueur). Les chiffres par groupe sont officiels ; les listes ci-dessous ne nomment
              que ces députés et les non-votants. Ce scrutin n'entre pas dans la présence ni la
              loyauté des députés.
            </p>
          </div>
        </div>
      )}

      <div>
        <Barre decompte={decompte} nombres />
        <fieldset className={classes.legende}>
          <legend className="clair-visually-hidden">Résultat, et position affichée</legend>
          {legende.map(({ cle, libelle, part }) => {
            const { Icone } = CONFIG[cle];
            return (
              <button
                key={cle}
                type="button"
                data-position={cle}
                aria-pressed={position === cle && !enRecherche}
                onClick={() => choisirPosition(cle)}
              >
                <Icone aria-hidden="true" />
                <strong>{decompte[cle]}</strong>
                <span>{libelle}</span>
                {part ? <span className={classes.part}>{part}</span> : null}
              </button>
            );
          })}
        </fieldset>
      </div>

      <div className={classes.colonnes}>
        <section aria-labelledby="votes-par-groupe" className={classes.parGroupe}>
          <div className={classes.carteTete}>
            <h3 id="votes-par-groupe" className={classes.titre}>
              Par groupe politique
            </h3>
            {groupe ? (
              <button type="button" className={classes.tous} onClick={() => filtrerGroupe("")}>
                Tous les groupes
              </button>
            ) : null}
          </div>
          {groupes.length === 0 ? <p className={classes.vide}>Aucun décompte par groupe</p> : null}
          <ul className={classes.groupes}>
            {groupes.map(([sigle, votes]) => (
              <li key={sigle}>
                <button
                  type="button"
                  aria-pressed={groupe === sigle}
                  title={
                    groupe === sigle ? "Retirer le filtre" : `Voir les votes du groupe ${sigle}`
                  }
                  onClick={() => filtrerGroupe(groupe === sigle ? "" : sigle)}
                >
                  <span className={classes.groupeTete}>
                    <span className={classes.sigle}>{sigle}</span>
                    <span className={classes.nbVotes}>{voix(votes)} votes</span>
                  </span>
                  <Barre decompte={votes} />
                  <span className={classes.decompte}>
                    <span data-position="pour">{votes.pour} pour</span>
                    <span data-position="abstention">{votes.abstention} abst.</span>
                    <span data-position="contre">{votes.contre} contre</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section ref={detail} aria-labelledby="votes-par-elu" className={classes.parElu}>
          <div className={classes.eluTete}>
            <div className={classes.eluTitre}>
              <h3 id="votes-par-elu" className={classes.titre}>
                Détail des votes
                {groupe ? <span className={classes.filtre}> — {groupe}</span> : null}
              </h3>
              <span className={classes.effectif}>
                {effectif} {votants}
              </span>
            </div>
            <SearchInput
              aria-label={`Trouver un ${votant} parmi les votants`}
              placeholder={`Trouver un ${votant}`}
              value={elu}
              debounceMs={300}
              onChange={(valeur) => {
                setLimite(PAR_TRANCHE_MOBILE);
                update({ elu: valeur });
              }}
            />
            {groupes.length > 1 ? (
              <fieldset className={classes.puces}>
                <legend className="clair-visually-hidden">Groupe</legend>
                {["", ...groupes.map(([sigle]) => sigle)].map((sigle) => (
                  <button
                    key={sigle}
                    type="button"
                    aria-pressed={groupe === sigle}
                    onClick={() => filtrerGroupe(groupe === sigle ? "" : sigle)}
                  >
                    {sigle || "Tous les groupes"}
                  </button>
                ))}
              </fieldset>
            ) : null}
          </div>
          {enRecherche ? null : (
            <fieldset className={classes.positions}>
              <legend className="clair-visually-hidden">Position</legend>
              {presentes.map((p) => {
                const { Icone, libelle } = CONFIG[p];
                return (
                  <button
                    key={p}
                    type="button"
                    data-position={p}
                    aria-pressed={position === p}
                    onClick={() => choisirPosition(p)}
                  >
                    <Icone aria-hidden="true" />
                    {libelle}
                    <span className={classes.compte}>{votesDe(p).length}</span>
                  </button>
                );
              })}
            </fieldset>
          )}
          <div className={classes.liste}>
            {affiches.length === 0 ? (
              <p className={classes.vide} role="status">
                {vide}
              </p>
            ) : (
              <ul className={classes.elus}>
                {affiches.map((vote, rang) => (
                  <li key={vote.id} data-suite={rang >= limite || undefined}>
                    <Elu vote={vote} avecPosition={enRecherche} />
                  </li>
                ))}
              </ul>
            )}
            {reste > 0 ? (
              <button
                type="button"
                className={classes.plus}
                onClick={() => setLimite((valeur) => valeur + PAR_TRANCHE_MOBILE)}
              >
                {reste === 1
                  ? "Afficher le dernier"
                  : `Afficher les ${Math.min(reste, PAR_TRANCHE_MOBILE)} suivants (${reste} restants)`}
              </button>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
};
