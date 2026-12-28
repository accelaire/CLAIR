import classes from "./EtiquetteDomaine.module.css";

const NB_COULEURS = 8;

/** Couleur d'un domaine, décorative et stable d'une page à l'autre (même calcul que apps/web). */
const couleurDe = (domaine: string) => {
  let hash = 0;
  for (let i = 0; i < domaine.length; i++) {
    hash = domaine.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(hash) % NB_COULEURS;
};

/** Domaine d'une activité de lobbying. */
export const EtiquetteDomaine = ({ domaine }: { domaine: string }) => (
  <span className={classes.etiquette} data-couleur={couleurDe(domaine)}>
    {domaine}
  </span>
);
