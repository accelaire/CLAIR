import type { CommissionReunion } from "@clair/data";
import { useNavigation } from "@clair/ui";
import { Clock, MapPin, Video } from "lucide-react";
import {
  heureDe,
  jourLong,
  lienSur,
  pluriel,
  urlDuCompteRendu,
} from "../shared/reunions/reunions.ts";
import { ScrutinsDeSeance } from "../shared/reunions/ScrutinsDeSeance.tsx";
import classes from "./CommissionFicheScreen.module.css";
import { OrdreDuJour } from "./OrdreDuJour.tsx";

/**
 * Une réunion d'une commission : date et heure, ordre du jour, lieu, vidéo et compte rendu (liens
 * externes), participants et, pour l'hémicycle, scrutins. Un lien étalé sur la carte mène à la page
 * de la réunion ; les autres liens passent au-dessus de lui.
 */
export const ReunionCommission = ({
  reunion,
  maintenant,
}: {
  reunion: CommissionReunion;
  /** Instant de référence : le compte rendu n'existe qu'une fois la réunion passée. */
  maintenant: Date;
}) => {
  const { Link } = useNavigation();
  const passee = new Date(reunion.dateDebut) < maintenant;
  const compteRendu = passee ? urlDuCompteRendu(reunion.compteRenduRef) : null;
  const video = lienSur(reunion.urlVideo);
  const jour = jourLong(reunion.dateDebut);
  const participants = reunion.nbParticipants ?? 0;
  return (
    <li className={classes.reunion}>
      <Link href={`/reunions/${encodeURIComponent(reunion.uid)}`} className={classes.etale}>
        <span className="clair-visually-hidden">Voir le détail de la réunion du {jour}</span>
      </Link>
      <div className={classes.reunionCorps}>
        <div className={classes.reunionTexte}>
          <div className={classes.quand}>
            <h3 className={classes.jour}>
              <Clock aria-hidden="true" />
              <span className={classes.capitales}>{jour}</span>
            </h3>
            <span className={classes.heure}>
              · <time dateTime={reunion.dateDebut}>{heureDe(reunion.dateDebut)}</time>
              {reunion.dateFin ? (
                <>
                  {" — "}
                  <time dateTime={reunion.dateFin}>{heureDe(reunion.dateFin)}</time>
                </>
              ) : null}
              {reunion.etat === "annule" ? (
                <span className="clair-visually-hidden"> · Annulée</span>
              ) : null}
            </span>
          </div>
          <OrdreDuJour resume={reunion.odjResume} complet={reunion.odjComplet} />
          {reunion.lieu ? (
            <p className={classes.lieu}>
              <MapPin aria-hidden="true" />
              <span className="clair-visually-hidden">Lieu : </span>
              {reunion.lieu}
            </p>
          ) : null}
        </div>
        {video || compteRendu || participants > 0 ? (
          <div className={classes.liens}>
            {video ? (
              <Link
                href={video}
                target="_blank"
                rel="noopener noreferrer"
                className={classes.video}
              >
                <Video aria-hidden="true" />
                Vidéo
                <span className="clair-visually-hidden"> (nouvel onglet)</span>
              </Link>
            ) : null}
            {compteRendu ? (
              <Link
                href={compteRendu}
                target="_blank"
                rel="noopener noreferrer"
                className={classes.compteRendu}
              >
                Compte rendu
                <span className="clair-visually-hidden"> (nouvel onglet)</span>
              </Link>
            ) : null}
            {participants > 0 ? (
              <span className={classes.participants}>{pluriel(participants, "participant")}</span>
            ) : null}
          </div>
        ) : null}
      </div>
      {reunion.scrutins && reunion.scrutins.length > 0 ? (
        <div className={classes.scrutins}>
          <ScrutinsDeSeance scrutins={reunion.scrutins} />
        </div>
      ) : null}
    </li>
  );
};
