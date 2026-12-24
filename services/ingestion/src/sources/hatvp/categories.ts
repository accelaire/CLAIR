/**
 * Type d'une organisation, d'après le libellé exact de sa catégorie au
 * répertoire HATVP. Le type ne sert qu'au filtre de la liste : la fiche affiche
 * le libellé officiel (`lobbyistes.categorie_libelle`), que cinq ou six types ne
 * peuvent pas rendre (« Organisation syndicale et professionnelle » réunit le
 * MEDEF et la FNSEA).
 */
export type TypeLobbyiste = 'entreprise' | 'association' | 'cabinet' | 'syndicat' | 'organisation_pro' | 'autre';

/** Les libellés du registre, relevés le 24/12/2026 (23) et en août 2026. */
export const CATEGORIES_HATVP: Record<string, TypeLobbyiste> = {
  'Société commerciale et civile (autre que cabinet d’avocats et société de conseil)': 'entreprise',
  'Société commerciale': 'entreprise',
  'Société civile (autre que cabinet d’avocats)': 'entreprise',
  'Coopérative agricole': 'entreprise',
  'Établissement public exerçant une activité industrielle et commerciale': 'entreprise',
  'Organisation syndicale et professionnelle': 'organisation_pro',
  'Fédération professionnelle': 'organisation_pro',
  'Organisation professionnelle': 'organisation_pro',
  'Chambre consulaire': 'organisation_pro',
  'Syndicat': 'syndicat',
  'Association': 'association',
  'Fondation': 'association',
  'Cabinet de conseil': 'cabinet',
  'Cabinet de conseils': 'cabinet',
  'Cabinet d’avocats': 'cabinet',
  'Avocat indépendant': 'cabinet',
  'Consultant indépendant': 'cabinet',
  // La catégorie ne dit pas de quel métier : « cabinet de conseil » serait une supposition.
  'Travailleur indépendant': 'autre',
  'Autre organisation': 'autre',
  'Autres organisations': 'autre',
  'Organisme de recherche': 'autre',
  'Organisme de recherche ou de réflexion': 'autre',
  'Groupe de réflexion (think tank)': 'autre',
};

/** La HATVP écrit la même catégorie avec ' ou ’, avec ou sans accent sur la capitale. */
export function cleCategorie(libelle: string): string {
  return libelle
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const PAR_CLE = new Map(Object.entries(CATEGORIES_HATVP).map(([libelle, type]) => [cleCategorie(libelle), type]));

/** `null` pour une catégorie absente de la table : à signaler, jamais à deviner. */
export function typeDeCategorie(libelle: string): TypeLobbyiste | null {
  return PAR_CLE.get(cleCategorie(libelle)) ?? null;
}
