import { locutionDepuisCode } from './senatoriales/departements';

/**
 * « élu dans le Rhône », « élue en Vendée » : la préposition ne se déduit pas du
 * nom. Les 64 circonscriptions de la série 2 du Sénat sont déjà écrites dans
 * `senatoriales/departements` ; celles-ci sont les autres.
 */
const AUTRES: Readonly<Record<string, string>> = {
  '997': 'par les Français établis hors de France',
  '37': 'en Indre-et-Loire',
  '38': 'en Isère',
  '39': 'dans le Jura',
  '40': 'dans les Landes',
  '41': 'dans le Loir-et-Cher',
  '42': 'dans la Loire',
  '43': 'en Haute-Loire',
  '44': 'en Loire-Atlantique',
  '45': 'dans le Loiret',
  '46': 'dans le Lot',
  '47': 'dans le Lot-et-Garonne',
  '48': 'en Lozère',
  '49': 'dans le Maine-et-Loire',
  '50': 'dans la Manche',
  '51': 'dans la Marne',
  '52': 'en Haute-Marne',
  '53': 'en Mayenne',
  '54': 'en Meurthe-et-Moselle',
  '55': 'dans la Meuse',
  '56': 'dans le Morbihan',
  '57': 'en Moselle',
  '58': 'dans la Nièvre',
  '59': 'dans le Nord',
  '60': 'dans l’Oise',
  '61': 'dans l’Orne',
  '62': 'dans le Pas-de-Calais',
  '63': 'dans le Puy-de-Dôme',
  '64': 'dans les Pyrénées-Atlantiques',
  '65': 'dans les Hautes-Pyrénées',
  '66': 'dans les Pyrénées-Orientales',
  '75': 'à Paris',
  '77': 'en Seine-et-Marne',
  '78': 'dans les Yvelines',
  '91': 'en Essonne',
  '92': 'dans les Hauts-de-Seine',
  '93': 'en Seine-Saint-Denis',
  '94': 'dans le Val-de-Marne',
  '95': 'dans le Val-d’Oise',
  '971': 'en Guadeloupe',
  '972': 'en Martinique',
  '974': 'à La Réunion',
  '975': 'à Saint-Pierre-et-Miquelon',
  '976': 'à Mayotte',
  '988': 'en Nouvelle-Calédonie',
  '998': 'par les Français établis hors de France',
  '099': 'par les Français établis hors de France',
};

/** La locution de lieu d'un département, ou `null` pour un code inconnu. */
export function locutionDuDepartement(code: string): string | null {
  const locution = locutionDepuisCode(code, '');
  return AUTRES[code] ?? (locution === 'en ' ? null : locution);
}
