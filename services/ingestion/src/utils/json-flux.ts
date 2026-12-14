// =============================================================================
// Lecture en flux des éléments d'un grand tableau JSON
// =============================================================================
//
// Les archives de la 14e législature de l'Assemblée sont un seul JSON par
// archive (575 Mo pour les questions écrites), et non un fichier par objet
// comme depuis la 15e. V8 ne crée pas de chaîne de plus de 512 Mo : le fichier
// ne peut pas être lu d'un bloc. On le parcourt caractère par caractère et on
// ne garde en mémoire qu'un élément à la fois.
// =============================================================================

import { StringDecoder } from 'string_decoder';

const ACCOLADE_OUVRANTE = 0x7b; // {
const ACCOLADE_FERMANTE = 0x7d; // }
const CROCHET_OUVRANT = 0x5b; // [
const CROCHET_FERMANT = 0x5d; // ]
const GUILLEMET = 0x22; // "
const ANTISLASH = 0x5c; // \

/**
 * Les objets placés directement dans un tableau qui est le `niveau`-ième
 * conteneur ouvert, tableau compris. Pour `{"a": {"b": [ {…}, {…} ]}}`, le
 * tableau est au niveau 3. Les autres valeurs du tableau sont ignorées.
 * Lève une erreur si le flux s'arrête au milieu d'un objet ou du document.
 */
export async function* objetsDuTableau(flux: AsyncIterable<Buffer | string> | Iterable<Buffer | string>, niveau: number): AsyncGenerator<unknown> {
  if (!Number.isInteger(niveau) || niveau < 1) throw new Error(`niveau de tableau invalide : ${niveau}`);
  const decodeur = new StringDecoder('utf8');
  // La pile des conteneurs ouverts : true pour un tableau.
  const pile: boolean[] = [];
  let dansChaine = false;
  let echappe = false;
  // L'élément en cours : les morceaux des blocs précédents, et son début dans le bloc courant.
  let morceaux: string[] | null = null;
  let debut = 0;

  const parcourir = function* (bloc: string): Generator<unknown> {
    if (morceaux) debut = 0;
    for (let i = 0; i < bloc.length; i++) {
      const c = bloc.charCodeAt(i);
      if (dansChaine) {
        if (echappe) echappe = false;
        else if (c === ANTISLASH) echappe = true;
        else if (c === GUILLEMET) dansChaine = false;
        continue;
      }
      if (c === GUILLEMET) dansChaine = true;
      else if (c === ACCOLADE_OUVRANTE || c === CROCHET_OUVRANT) {
        if (!morceaux && c === ACCOLADE_OUVRANTE && pile.length === niveau && pile[niveau - 1] === true) {
          morceaux = [];
          debut = i;
        }
        pile.push(c === CROCHET_OUVRANT);
      } else if (c === ACCOLADE_FERMANTE || c === CROCHET_FERMANT) {
        if (pile.length === 0) throw new Error('JSON mal formé : fermeture sans ouverture');
        pile.pop();
        if (morceaux && pile.length === niveau) {
          morceaux.push(bloc.slice(debut, i + 1));
          const texte = morceaux.join('');
          morceaux = null;
          yield JSON.parse(texte);
        }
      }
    }
    if (morceaux) morceaux.push(bloc.slice(debut));
  };

  for await (const bloc of flux) {
    yield* parcourir(typeof bloc === 'string' ? bloc : decodeur.write(bloc));
  }
  yield* parcourir(decodeur.end());
  if (morceaux || pile.length > 0 || dansChaine) throw new Error('JSON tronqué : le flux s’arrête avant la fin du document');
}
