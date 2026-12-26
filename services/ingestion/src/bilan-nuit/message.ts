// =============================================================================
// Bilan de nuit : ce que dit le message
// =============================================================================
//
// Fonctions pures. Trois niveaux :
//  - vert : tout est passé, sans notification ;
//  - orange : à regarder dans la journée, sans notification. Les résumés IA n'en
//    sortent pas : leur contrôle repère des soupçons, avec de fausses alertes ;
//  - rouge : @everyone. Contrôle qualité raté, source en échec plusieurs nuits de
//    suite, synchronisation interrompue.

import type { ErreurJournalisee } from '../utils/erreurs-journalisees';
import { expurger, type MessageDiscord } from '../utils/discord';

export interface SourceEnEchec {
  source: string;
  erreur: string;
  /** Nuits d'échec d'affilée, celle-ci comprise ; `null` si le journal ne le dit pas. */
  nuits: number | null;
}

export interface ControleRate {
  label: string;
  actual: number;
  expected: string;
  /** Les premiers cas, et la commande qui les corrige, quand le contrôle les donne. */
  exemples?: string[];
  correction?: string;
}

export type BilanQualite =
  | { total: number; rates: ControleRate[]; dureeMs: number; indicatif: string[] }
  | { erreur: string };

/** `check-ia-quality` : des soupçons, à comparer à un seuil. `nombre` sous le seuil ne veut pas dire zéro erreur. */
export type BilanResumes =
  | { regles: Array<{ label: string; nombre: number; maximum: number }>; indicatif: string[] }
  | { erreur: string };

export interface BilanLobbying {
  /** Publiées cette nuit sans attendre, et retirées. */
  ajoutees: number;
  retirees: number;
  /** En ligne à la fin du passage. */
  publiees: number;
  /** Citations à risque, invisibles : avant l'avis de Mistral, puis avant notre relecture. */
  aVerifier: number;
  aRelire: number;
  /** Ancienneté de la plus vieille citation à relire. */
  aRelireDepuis: Date | null;
  /** Passage de Mistral cette nuit ; `null` les autres nuits. */
  gardeFou: { publiees: number; misesDeCote: number; reportees: number; detail: Array<{ organisation: string; raison: string }> } | null;
}

export interface DonneesBilan {
  debut: Date;
  fin: Date;
  sources: { synchronisees: number; inchangees: number; enEchec: SourceEnEchec[] };
  /** Durée de chaque source, dans n'importe quel ordre. */
  etapes: Array<{ nom: string; ms: number }>;
  /** Rattachements, statistiques et IA : de la dernière source à la fin. */
  apresSourcesMs: number | null;
  erreurs: ErreurJournalisee[];
  lobbying: BilanLobbying | null;
  /** Intitulés des sujets à la une ; `null` si le passage n'a pas eu lieu. */
  aLaUne: string[] | null;
  qualite: BilanQualite;
  resumes: BilanResumes;
  /** Début d'un passage précédent de la même nuit, interrompu sans prévenir. */
  interrompu: Date | null;
}

export type Niveau = 'vert' | 'orange' | 'rouge';

/** Une source tombe souvent une nuit ou deux chez l'éditeur ; à la troisième, il faut regarder. */
export const NUITS_AVANT_ALERTE = 3;

const COULEURS: Record<Niveau, number> = { vert: 0x22c55e, orange: 0xf59e0b, rouge: 0xef4444 };
const PASTILLES: Record<Niveau, string> = { vert: '🟢', orange: '🟠', rouge: '🔴' };
/** Limites de Discord : 1 024 caractères par champ, 6 000 pour l'encadré entier. */
const CHAMP_MAX = 1_000;
const ENCADRE_MAX = 5_900;
const DETAIL_MAX = 160;
const ETAPES_AFFICHEES = 3;
const MISES_DE_COTE_AFFICHEES = 5;
const EXEMPLES_AFFICHES = 5;

/** La relecture des citations est hebdomadaire : au-delà, le bilan la rappelle. */
const JOURS_AVANT_RAPPEL = 7;

/** Déjà dits par la liste des sources en échec. */
const ERREURS_DEJA_DITES = new Set(['Error syncing source', 'Smart sync completed with failures', 'Smart sync failed']);

const FUSEAU = 'Europe/Paris';
const jour = (d: Date) => {
  const texte = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: FUSEAU });
  return texte.startsWith('1 ') ? texte.replace('1 ', '1er ') : texte;
};
const heure = (d: Date) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: FUSEAU }).replace(/^0/u, '').replace(':', ' h ');
const nombre = (n: number) => n.toLocaleString('fr-FR').replace(/[\u202f\u00a0]/gu, ' ');
const pluriel = (n: number, un: string, plusieurs = `${un}s`) => `${nombre(n)} ${n > 1 ? plusieurs : un}`;

export function duree(ms: number): string {
  const secondes = Math.round(ms / 1_000);
  if (secondes < 60) return `${secondes} s`;
  const minutes = Math.round(secondes / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

/** Un message d'erreur sur une ligne, sans secret, coupé s'il est long, où Discord ne voit pas de mise en forme. */
function detail(texte: string): string {
  const net = expurger(texte).replace(/\s+/gu, ' ').trim();
  const court = net.length > DETAIL_MAX ? `${net.slice(0, DETAIL_MAX - 1)}…` : net;
  return court.replace(/[\\`*_~|]/gu, '\\$&');
}

/** Autant de lignes que le champ en accepte, puis le compte du reste. */
export function lignes(toutes: readonly string[]): string {
  let texte = '';
  for (const [i, ligne] of toutes.entries()) {
    const reste = toutes.length - i;
    if (texte.length + ligne.length + 1 > CHAMP_MAX - 20) return `${texte}\n… et ${reste} de plus`.trim();
    texte += `${i > 0 ? '\n' : ''}${ligne}`;
  }
  return texte;
}

const reglesDepassees = (r: BilanResumes) => ('regles' in r ? r.regles.filter((x) => x.nombre > x.maximum) : []);
const relectureEnRetard = (d: DonneesBilan) => !!d.lobbying?.aRelireDepuis && d.fin.getTime() - d.lobbying.aRelireDepuis.getTime() >= JOURS_AVANT_RAPPEL * 24 * 3_600_000;
const erreursAMontrer = (d: DonneesBilan) => d.erreurs.filter((e) => !ERREURS_DEJA_DITES.has(e.message));

export function niveauDuBilan(d: DonneesBilan): Niveau {
  const qualiteRatee = 'rates' in d.qualite && d.qualite.rates.length > 0;
  const sourceDurable = d.sources.enEchec.some((s) => (s.nuits ?? 1) >= NUITS_AVANT_ALERTE);
  const rienNePasse = d.sources.enEchec.length > 0 && d.sources.synchronisees === 0;
  if (qualiteRatee || sourceDurable || rienNePasse || d.interrompu) return 'rouge';
  if (d.sources.enEchec.length > 0 || erreursAMontrer(d).length > 0 || 'erreur' in d.qualite || 'erreur' in d.resumes || relectureEnRetard(d) || reglesDepassees(d.resumes).length > 0) return 'orange';
  return 'vert';
}

export function messageDuBilan(d: DonneesBilan): MessageDiscord {
  const niveau = niveauDuBilan(d);
  const erreurs = erreursAMontrer(d);
  const { synchronisees, inchangees, enEchec } = d.sources;

  const soucis: string[] = [];
  if (d.interrompu) soucis.push('un passage interrompu');
  if (enEchec.length > 0) soucis.push(`${pluriel(enEchec.length, 'source')} en échec`);
  if ('rates' in d.qualite && d.qualite.rates.length > 0) soucis.push(pluriel(d.qualite.rates.length, 'contrôle raté', 'contrôles ratés'));
  if ('erreur' in d.qualite) soucis.push('contrôle qualité non fait');
  if (reglesDepassees(d.resumes).length > 0) soucis.push('résumés IA à vérifier');
  if ('erreur' in d.resumes) soucis.push('résumés IA non contrôlés');
  if (relectureEnRetard(d)) soucis.push('citations à relire');
  if (soucis.length === 0 && erreurs.length > 0) soucis.push(pluriel(erreurs.length, 'erreur journalisée', 'erreurs journalisées'));

  const champs: Array<{ name: string; value: string; inline?: boolean }> = [];
  if (d.interrompu) {
    champs.push({ name: 'Passage interrompu', value: `Celui de ${heure(d.interrompu)} s'est arrêté sans prévenir. Railway a relancé la synchronisation.` });
  }
  if (enEchec.length > 0) {
    champs.push({
      name: 'Sources en échec',
      value: lignes(enEchec.map((s) => `\`${s.source}\`${s.nuits && s.nuits > 1 ? `, ${s.nuits}e nuit de suite` : ''} : ${detail(s.erreur)}`)),
    });
  }
  if ('erreur' in d.qualite) {
    champs.push({ name: 'Qualité des données', value: `Contrôle non fait : ${detail(d.qualite.erreur)}` });
  } else {
    const { total, rates, dureeMs } = d.qualite;
    champs.push({
      name: 'Qualité des données',
      value: lignes([
        `${nombre(total - rates.length)} contrôles réussis sur ${nombre(total)} (${duree(dureeMs)})`,
        ...rates.flatMap((r) => [
          `❌ ${detail(r.label)} : ${nombre(r.actual)} (attendu ${r.expected})${r.correction ? `, à corriger avec \`${r.correction}\`` : ''}`,
          ...(r.exemples ?? []).slice(0, EXEMPLES_AFFICHES).map((e) => `• ${detail(e)}`),
        ]),
        ...d.qualite.indicatif.map((t) => `ℹ️ ${detail(t)}`),
      ]),
    });
  }
  if ('erreur' in d.resumes) {
    champs.push({ name: 'Résumés IA', value: `Contrôle non fait : ${detail(d.resumes.erreur)}` });
  } else {
    const vues = d.resumes.regles.filter((r) => r.nombre > 0);
    champs.push({
      name: 'Résumés IA',
      value: lignes([
        ...(vues.length === 0 ? ['Rien à signaler'] : vues.map((r) => `${r.nombre > r.maximum ? '❌' : '✅'} ${detail(r.label)} : ${nombre(r.nombre)} (${r.maximum === 0 ? 'aucun toléré' : `seuil ${nombre(r.maximum)}`})`)),
        ...d.resumes.indicatif.map((t) => `ℹ️ ${detail(t)}`),
      ]),
    });
  }
  if (d.lobbying) {
    const { ajoutees, retirees, publiees, aVerifier, aRelire, aRelireDepuis, gardeFou } = d.lobbying;
    const texte = [`${pluriel(ajoutees, 'citation ajoutée', 'citations ajoutées')}, ${pluriel(retirees, 'retirée')} · ${nombre(publiees)} en ligne`];
    if (gardeFou) {
      const { misesDeCote, reportees } = gardeFou;
      texte.push(
        `Mistral : ${pluriel(gardeFou.publiees, 'confirmée et publiée', 'confirmées et publiées')}, ${pluriel(misesDeCote, 'mise de côté', 'mises de côté')}${reportees > 0 ? `, ${pluriel(reportees, 'reportée')}` : ''}`,
        ...gardeFou.detail.slice(0, MISES_DE_COTE_AFFICHEES).map((m) => `• ${detail(m.organisation)} : ${detail(m.raison)}`),
      );
    }
    if (aVerifier > 0) texte.push(`${nombre(aVerifier)} en attente de Mistral`);
    if (aRelire > 0) texte.push(`${nombre(aRelire)} à relire${aRelireDepuis ? `, la plus ancienne depuis le ${jour(aRelireDepuis)}` : ''}`);
    champs.push({ name: 'Lobbying', value: lignes(texte) });
  }
  if (erreurs.length > 0) {
    champs.push({
      name: 'Erreurs journalisées',
      value: lignes(erreurs.map((e) => `${detail(e.message)}${e.detail ? ` : ${detail(e.detail)}` : ''}${e.fois > 1 ? ` (${nombre(e.fois)} fois)` : ''}`)),
    });
  }
  if (d.aLaUne) champs.push({ name: 'À la une', value: d.aLaUne.length > 0 ? lignes(d.aLaUne.map((t) => `• ${detail(t)}`)) : 'Aucun sujet' });
  const longues = [...d.etapes].sort((a, b) => b.ms - a.ms).slice(0, ETAPES_AFFICHEES).filter((e) => e.ms >= 60_000);
  const temps = longues.map((e) => `\`${e.nom}\` ${duree(e.ms)}`);
  if (d.apresSourcesMs !== null && d.apresSourcesMs >= 60_000) temps.push(`Rattachements, statistiques et IA ${duree(d.apresSourcesMs)}`);
  if (temps.length > 0) champs.push({ name: 'Le plus long', value: lignes(temps) });

  const title = `${PASTILLES[niveau]} Nuit du ${jour(d.debut)} : ${soucis.length > 0 ? soucis.join(', ') : 'tout est passé'}`;
  const description = `Synchronisation en ${duree(d.fin.getTime() - d.debut.getTime())}, de ${heure(d.debut)} à ${heure(d.fin)}. ${pluriel(synchronisees, 'source synchronisée', 'sources synchronisées')}, ${pluriel(inchangees, 'inchangée')}.`;
  return {
    alerte: niveau === 'rouge',
    embeds: [{ title, description, color: COULEURS[niveau], fields: tenirDans(champs, ENCADRE_MAX - title.length - description.length) }],
  };
}

type Champ = { name: string; value: string; inline?: boolean };

/** Discord refuse le message entier s'il est trop long : les derniers champs, les moins urgents, cèdent leur place. */
function tenirDans(champs: readonly Champ[], place: number): Champ[] {
  const gardes: Champ[] = [];
  let reste = place;
  for (const c of champs) {
    const taille = c.name.length + c.value.length;
    if (taille > reste) continue;
    gardes.push(c);
    reste -= taille;
  }
  return gardes;
}

function alerte(titre: string, description: string): MessageDiscord {
  return { alerte: true, embeds: [{ title: `🔴 ${titre}`, description, color: COULEURS.rouge }] };
}

export function messageDEchec(debut: Date, erreur: string): MessageDiscord {
  return alerte(
    `Nuit du ${jour(debut)} : la synchronisation s'est arrêtée`,
    `Partie à ${heure(debut)}, elle a échoué : ${detail(erreur)}\nRailway la relance de lui-même.`,
  );
}

export type Anomalie = { type: 'pas_partie' } | { type: 'pas_finie'; debut: Date } | { type: 'base_injoignable'; erreur: string };

export function messageDAnomalie(anomalie: Anomalie, maintenant: Date): MessageDiscord {
  switch (anomalie.type) {
    case 'pas_partie':
      return alerte(`Nuit du ${jour(maintenant)} : la synchronisation n'est pas partie`, `Aucun passage n'est enregistré à ${heure(maintenant)}. Regarder le service « Ingestion nightly » sur Railway.`);
    case 'pas_finie':
      return alerte(
        `Nuit du ${jour(anomalie.debut)} : la synchronisation n'est pas finie`,
        `Partie à ${heure(anomalie.debut)}, elle n'a toujours pas rendu son bilan à ${heure(maintenant)}. Elle tourne encore ou a été coupée : regarder le service « Ingestion nightly » sur Railway.`,
      );
    case 'base_injoignable':
      return alerte('La base de données ne répond pas', `Constaté à ${heure(maintenant)} : ${detail(anomalie.erreur)}`);
  }
}
