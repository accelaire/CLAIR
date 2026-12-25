"use client";

import { useNavigation } from "@clair/ui";
import { Check, Loader2, MessageCircle, X } from "lucide-react";
import {
  type FormEvent,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { mesurer } from "../shared/mesure/mesure.ts";
import classes from "./FeedbackWidget.module.css";
import {
  CLES,
  compterAction,
  DUREE_SILENCE_MS,
  doitRelancer,
  EVENEMENT_ACTION_FORTE,
  estPageDeValeur,
} from "./relance.ts";

export type Sentiment = "negatif" | "neutre" | "positif";
export type TypeRetour = "bug" | "idee" | "autre";

/** Corps envoyé à `POST /api/v1/feedback` (schéma Zod `feedbackBodySchema` de apps/api). */
export type RetourVisiteur = {
  sentiment: Sentiment | null;
  type: TypeRetour;
  message?: string;
  email?: string;
  page: string;
  trigger: "passif" | "nudge";
  /** Champ piège : rempli seulement par un robot, l'API rejette alors le retour. */
  website: string;
};

export type FeedbackWidgetProps = {
  /** Envoi du retour ; une promesse rejetée affiche un message d'erreur. */
  envoyer: (retour: RetourVisiteur) => Promise<void>;
};

const SENTIMENTS: { value: Sentiment; emoji: string; label: string }[] = [
  { value: "negatif", emoji: "😞", label: "Pas top" },
  { value: "neutre", emoji: "😐", label: "Moyen" },
  { value: "positif", emoji: "😊", label: "Bien" },
];

const TYPES: { value: TypeRetour; label: string }[] = [
  { value: "bug", label: "Bug" },
  { value: "idee", label: "Idée" },
  { value: "autre", label: "Autre" },
];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Le stockage du navigateur peut être refusé (navigation privée stricte) : la relance s'efface. */
const stockages = () => {
  try {
    return { session: window.sessionStorage, local: window.localStorage };
  } catch {
    return null;
  }
};

/** Relance (« Un retour à nous faire ? ») : visites de fiches, actions fortes, une minute. */
const useRelance = (pathname: string, ouvert: boolean) => {
  const [relance, setRelance] = useState(false);
  const ouvertRef = useRef(ouvert);
  useEffect(() => {
    ouvertRef.current = ouvert;
  }, [ouvert]);

  const verifier = useCallback(() => {
    const s = stockages();
    if (!s || ouvertRef.current) return;
    if (doitRelancer(s.session, s.local, Date.now())) {
      s.session.setItem(CLES.relanceVue, "1");
      mesurer("Invitation à donner son avis", {});
      setRelance(true);
    }
  }, []);

  // Chaque fiche visitée compte, la page d'arrivée comprise.
  useEffect(() => {
    const s = stockages();
    if (s && estPageDeValeur(pathname)) compterAction(s.session, Date.now());
    verifier();
  }, [pathname, verifier]);

  // La règle de la minute se revérifie toutes les quinze secondes et à chaque action forte.
  useEffect(() => {
    const minuterie = window.setInterval(verifier, 15_000);
    window.addEventListener(EVENEMENT_ACTION_FORTE, verifier);
    return () => {
      window.clearInterval(minuterie);
      window.removeEventListener(EVENEMENT_ACTION_FORTE, verifier);
    };
  }, [verifier]);

  const ignorer = () => {
    stockages()?.local.setItem(CLES.silence, String(Date.now() + DUREE_SILENCE_MS));
    setRelance(false);
  };

  return { relance, masquer: () => setRelance(false), ignorer };
};

/** Confirmation affichée avant que le panneau ne se referme seul. */
const DUREE_MERCI_MS = 2500;

/** Choix unique en cases côte à côte : de vrais boutons radio, masqués à l'œil. */
const Choix = <T extends string>({
  legende,
  nom,
  options,
  valeur,
  onChange,
  premier,
}: {
  legende: string;
  nom: string;
  options: { value: T; label: string; emoji?: string }[];
  valeur: T | null;
  onChange: (valeur: T) => void;
  /** Reçoit le focus à l'ouverture du panneau. */
  premier?: RefObject<HTMLInputElement | null>;
}) => (
  <fieldset className={classes.choix}>
    <legend>{legende}</legend>
    <div className={classes.options}>
      {options.map((option, index) => (
        <label
          key={option.value}
          className={option.emoji ? `${classes.option} ${classes.humeur}` : classes.option}
        >
          <input
            ref={index === 0 ? premier : undefined}
            type="radio"
            className="clair-visually-hidden"
            name={nom}
            value={option.value}
            checked={valeur === option.value}
            onChange={() => onChange(option.value)}
          />
          {option.emoji ? (
            <span className={classes.emoji} aria-hidden="true">
              {option.emoji}
            </span>
          ) : null}
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  </fieldset>
);

/**
 * Bouton flottant « Donner mon avis » et son formulaire de retour, dans un panneau posé dans
 * l'angle de l'écran, comme dans apps/web : la page reste lisible et utilisable derrière. Le focus
 * entre dans le panneau à l'ouverture et revient au bouton à la fermeture (croix ou Échap). Un
 * sentiment ou un message suffit ; l'adresse électronique est facultative. À placer une fois, dans
 * le layout du site.
 */
export const FeedbackWidget = ({ envoyer }: FeedbackWidgetProps) => {
  const { pathname } = useNavigation();
  const [ouvert, setOuvert] = useState(false);
  const [declencheur, setDeclencheur] = useState<RetourVisiteur["trigger"]>("passif");
  const { relance, masquer, ignorer } = useRelance(pathname, ouvert);

  const [sentiment, setSentiment] = useState<Sentiment | null>(null);
  const [type, setType] = useState<TypeRetour>("autre");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [erreurs, setErreurs] = useState<{ contenu?: string; email?: string }>({});
  const [envoi, setEnvoi] = useState<"repos" | "en-cours" | "reussi" | "echec">("repos");
  const id = useId();
  const premier = useRef<HTMLInputElement>(null);
  const bouton = useRef<HTMLButtonElement>(null);
  const panneau = useRef<HTMLDivElement>(null);
  const rendreFocus = useRef(false);

  // Le panneau et le bouton se remplacent : le focus suit, sans jamais être pris à la page.
  useEffect(() => {
    if (ouvert) premier.current?.focus();
    else if (rendreFocus.current) bouton.current?.focus();
    rendreFocus.current = false;
  }, [ouvert]);

  const fermer = useCallback(() => {
    const actif = document.activeElement;
    // Champ disparu avec le formulaire envoyé : le navigateur a remis le focus sur la page.
    rendreFocus.current = actif === document.body || !!panneau.current?.contains(actif);
    setOuvert(false);
  }, []);

  useEffect(() => {
    if (!ouvert) return;
    const surTouche = (event: KeyboardEvent) => {
      if (event.key === "Escape") fermer();
    };
    window.addEventListener("keydown", surTouche);
    return () => window.removeEventListener("keydown", surTouche);
  }, [ouvert, fermer]);

  useEffect(() => {
    if (!ouvert || envoi !== "reussi") return;
    const minuterie = window.setTimeout(fermer, DUREE_MERCI_MS);
    return () => window.clearTimeout(minuterie);
  }, [ouvert, envoi, fermer]);

  const ouvrir = (origine: RetourVisiteur["trigger"]) => {
    setDeclencheur(origine);
    setSentiment(null);
    setType("autre");
    setMessage("");
    setEmail("");
    setWebsite("");
    setErreurs({});
    setEnvoi("repos");
    masquer();
    setOuvert(true);
  };

  const soumettre = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const texte = message.trim();
    const adresse = email.trim();
    const nouvelles = {
      contenu:
        !sentiment && !texte
          ? "Choisissez une appréciation ou écrivez un message avant d'envoyer."
          : undefined,
      email:
        adresse && !EMAIL.test(adresse)
          ? "Adresse électronique invalide. Exemple : prenom.nom@exemple.fr"
          : undefined,
    };
    setErreurs(nouvelles);
    if (nouvelles.contenu || nouvelles.email) return;
    setEnvoi("en-cours");
    try {
      await envoyer({
        sentiment,
        type,
        message: texte || undefined,
        email: adresse || undefined,
        page: pathname,
        trigger: declencheur,
        website,
      });
      stockages()?.local.setItem(CLES.repondu, "1");
      setEnvoi("reussi");
    } catch {
      setEnvoi("echec");
    }
  };

  const vide = !sentiment && !message.trim();
  const effacerErreur = () => setErreurs((e) => ({ ...e, contenu: undefined }));

  if (!ouvert) {
    return (
      <div className={classes.ancre}>
        {relance ? (
          <div className={classes.relance}>
            <button
              type="button"
              className={classes.relanceTexte}
              aria-haspopup="dialog"
              onClick={() => ouvrir("nudge")}
            >
              Un retour à nous faire ?
            </button>
            <button
              type="button"
              className={classes.croix}
              aria-label="Ignorer la proposition de donner mon avis"
              onClick={ignorer}
            >
              <X aria-hidden="true" />
            </button>
          </div>
        ) : null}
        <button
          ref={bouton}
          type="button"
          className={classes.declencheur}
          aria-label="Donner mon avis sur CLAIR"
          aria-haspopup="dialog"
          onClick={() => ouvrir("passif")}
        >
          <MessageCircle aria-hidden="true" />
          {relance ? <span className={classes.point} aria-hidden="true" /> : null}
        </button>
      </div>
    );
  }

  return (
    <div className={classes.ancre}>
      <div ref={panneau} role="dialog" aria-labelledby={`${id}-titre`} className={classes.panneau}>
        <div className={classes.entete}>
          <h2 id={`${id}-titre`}>Votre avis sur CLAIR</h2>
          <button
            type="button"
            className={classes.croix}
            aria-label="Fermer le formulaire de retour"
            onClick={fermer}
          >
            <X aria-hidden="true" />
          </button>
        </div>
        {envoi === "reussi" ? (
          <div className={classes.succes} role="status">
            <Check aria-hidden="true" />
            <p>
              Merci pour votre retour <span aria-hidden="true">🙏</span>
            </p>
          </div>
        ) : (
          <form className={classes.formulaire} onSubmit={soumettre} noValidate>
            <Choix
              legende="Comment trouvez-vous le site ?"
              nom={`${id}-sentiment`}
              options={SENTIMENTS}
              valeur={sentiment}
              onChange={(valeur) => {
                setSentiment(valeur);
                effacerErreur();
              }}
              premier={premier}
            />
            <Choix
              legende="Type de retour"
              nom={`${id}-type`}
              options={TYPES}
              valeur={type}
              onChange={setType}
            />
            <div>
              <textarea
                className={classes.champ}
                aria-label="Un mot de plus ? (optionnel)"
                placeholder="Un mot de plus ? (optionnel)"
                maxLength={2000}
                rows={3}
                value={message}
                aria-invalid={erreurs.contenu ? true : undefined}
                aria-describedby={erreurs.contenu ? `${id}-contenu` : undefined}
                onChange={(event) => {
                  setMessage(event.currentTarget.value);
                  if (event.currentTarget.value.trim()) effacerErreur();
                }}
              />
              {erreurs.contenu ? (
                <p id={`${id}-contenu`} className={classes.erreur} role="alert">
                  {erreurs.contenu}
                </p>
              ) : null}
            </div>
            <div>
              <input
                type="email"
                className={classes.champ}
                aria-label="Email si vous voulez une réponse (optionnel)"
                placeholder="Email si vous voulez une réponse (optionnel)"
                autoComplete="email"
                value={email}
                aria-invalid={erreurs.email ? true : undefined}
                aria-describedby={erreurs.email ? `${id}-email` : undefined}
                onChange={(event) => setEmail(event.currentTarget.value)}
              />
              {erreurs.email ? (
                <p id={`${id}-email`} className={classes.erreur} role="alert">
                  {erreurs.email}
                </p>
              ) : null}
            </div>
            <div className={classes.piege} aria-hidden="true">
              <label htmlFor={`${id}-website`}>Ne pas remplir ce champ</label>
              <input
                id={`${id}-website`}
                name="website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(event) => setWebsite(event.currentTarget.value)}
              />
            </div>
            {envoi === "echec" ? (
              <p className={classes.erreur} role="alert">
                Une erreur est survenue, réessayez.
              </p>
            ) : null}
            {/* Estompé tant que rien n'est saisi, mais cliquable : il dit alors ce qui manque. */}
            <button
              type="submit"
              className={classes.envoyer}
              data-vide={vide || undefined}
              disabled={envoi === "en-cours"}
            >
              {envoi === "en-cours" ? <Loader2 aria-hidden="true" /> : null}
              {envoi === "en-cours" ? "Envoi..." : "Envoyer"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
