import type { ReactNode } from 'react';
import Link from 'next/link';
import { Quote } from 'lucide-react';
import { RESERVE_CONCORDANCE } from '@/lib/origine-texte';
import { statsSiOuvert } from '@/lib/lobbying-serveur';

const nombre = (n: number | undefined): string => (n ?? 0).toLocaleString('fr-FR');

const Bloc = ({ titre, children }: { titre: string; children: ReactNode }) => (
  <div className="rounded-lg border p-6">
    <h3 className="font-semibold">{titre}</h3>
    <ul className="mt-4 space-y-3 text-sm text-muted-foreground">{children}</ul>
  </div>
);

const Point = ({ titre, children }: { titre: string; children: ReactNode }) => (
  <li>
    <strong>{titre}</strong> : {children}
  </li>
);

/** Section de /methodologie : ce que CLAIR rapproche entre lobbying et amendements. Absente tant que ce n'est pas ouvert. */
export async function MethodologiePreuves() {
  const stats = await statsSiOuvert();
  if (!stats) return null;

  return (
    <div id="lobbying" className="mx-auto mt-16 max-w-4xl scroll-mt-20">
      <h2 className="flex items-center gap-2 text-2xl font-bold">
        <Quote className="h-6 w-6" />
        Lobbying : d&apos;où viennent les amendements
      </h2>
      <p className="mt-4 text-muted-foreground">
        CLAIR publie trois faits, chacun vérifiable dans un document public. Aucun ne dit qui a rédigé l&apos;amendement, ni pourquoi il a été déposé. La recherche porte sur
        les amendements de l&apos;Assemblée depuis juillet 2024 (17<sup>e</sup> législature) et sur ceux du Sénat depuis 2023.
      </p>

      <div className="mt-8 space-y-6">
        <Bloc titre="1. L’auteur cite une organisation">
          <li>
            Dans {nombre(stats.amendementsCitants)} amendements, l&apos;exposé dit d&apos;où vient le texte : « travaillé avec », « proposé par », « à la demande de ».
            CLAIR montre la phrase exacte. {nombre(stats.organisationsCitees)} organisations sont citées.
          </li>
          <Point titre="Comment elles sont trouvées">
            sans IA, chaque nuit, avec des tournures et un dictionnaire de noms. La phrase doit parler de l&apos;amendement lui-même : « comme le demande X » est un
            argument, pas une source.
          </Point>
          <Point titre="Une citation ambiguë est vérifiée avant d’être publiée">
            depuis fin décembre 2026, une IA relit tous les trois jours les nouvelles citations où l&apos;organisation n&apos;est nommée que par un sigle, ou dont la phrase est
            inhabituelle. Si elle a un doute, la citation attend une seconde relecture, par une IA elle aussi.
          </Point>
          <Point titre="Un nom inconnu n’est pas publié">il attend d&apos;être relu, par une IA lui aussi, avant de rejoindre ou non le dictionnaire.</Point>
          <Point titre="Une antenne locale n’est pas l’organisation nationale">
            elle est nommée telle quelle, sans lien, sauf si elle a sa propre inscription à la HATVP.
          </Point>
          <Point titre="Fiabilité">
            le 26 décembre 2026, deux IA ont relu, chacune de son côté, 250 citations tirées au hasard, dont 110 parmi les plus récentes, mêlées à 30 pièges. Deux étaient
            fausses. CLAIR a ensuite cherché les erreurs du même genre dans toute la liste : 46 sur 15 880, corrigées depuis. Le plus souvent, un même sigle désignait deux
            organisations. Il peut en rester : aucun humain n&apos;a relu toute la liste.
          </Point>
          <Point titre="Ce qui manque">
            CLAIR ne reconnaît pas toutes les formulations et ne sait pas combien lui échappent. Un amendement sans citation affichée peut très bien en contenir une.
          </Point>
        </Bloc>

        <Bloc titre="2. Un amendement de même texte cite une organisation">
          <li>
            Plusieurs élus déposent parfois le même amendement, et certains seulement disent d&apos;où il vient. CLAIR le signale sur les autres : « un amendement identique, déposé par Y, cite
            X comme source ». Le fait porte sur l&apos;amendement de Y, pas sur celui qu&apos;on lit.
          </li>
          <Point titre="Ce qui compte comme même texte">
            dans le même dossier, une même modification de la loi d&apos;au moins 25 mots, ou un exposé largement commun ; ou des amendements que l&apos;assemblée déclare
            identiques, s&apos;ils ont plus en commun que « Supprimer cet article ».
          </Point>
        </Bloc>

        <Bloc titre="3. Un passage commun avec une déclaration à la HATVP">
          <li>
            Dans {nombre(stats.amendementsConcordants)} amendements, on lit mot pour mot un passage qu&apos;une organisation a écrit dans ses déclarations, pour l&apos;exercice où
            l&apos;amendement a été déposé. CLAIR montre les deux textes côte à côte.
          </li>
          <Point titre="Comment ils sont trouvés">
            chaque semaine, CLAIR cherche des suites d&apos;au moins 8 mots identiques, puis garde les passages d&apos;au moins 14 mots, sans compter les titres de lois, les renvois
            et les dates, que peu d&apos;organisations emploient. L&apos;idée vient de{' '}
            <a href="https://lobby.lexmachine.net" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
              Wiki-Lobby
            </a>
            .
          </Point>
          <Point titre="Aucun n’est publié sans relecture">
            seul l&apos;est celui où l&apos;amendement fait ce que l&apos;organisation déclare demander. Une demande voisine ou opposée est écartée, comme une simple formule.
          </Point>
          <Point titre="Qui relit">
            une IA, sans contrôle humain systématique. De faux rapprochements sont glissés dans chaque lot pour la tester : sur 131, elle en a accepté deux, qui se sont révélés
            exacts.
          </Point>
          <Point titre="Ce qu’il ne prouve pas">
            {RESERVE_CONCORDANCE} Une organisation peut aussi déclarer après coup une mesure déjà déposée.
          </Point>
        </Bloc>

        <Bloc titre="Comment les lire">
          <Point titre="Un décompte, pas un classement de pouvoir">
            la liste des organisations se trie par nombre d&apos;amendements qui les citent. Ce nombre dépend des élus qui choisissent de citer leur source, et c&apos;est une
            bonne pratique. Il ne dit pas quelle organisation est la plus écoutée.
          </Point>
          <Point titre="Les passages mis en avant">
            choisis par une règle, jamais à la main : ceux qu&apos;on lit chez le plus de groupes politiques, un seul par organisation et par domaine.
          </Point>
          <Point titre="Le groupe d’un auteur">celui qu&apos;il avait le jour du dépôt.</Point>
          <Point titre="Une organisation absente du répertoire">
            ce n&apos;est pas forcément une anomalie. La loi dispense d&apos;inscription les associations représentatives d&apos;élus dans leurs missions statutaires, les partis,
            les syndicats de fonctionnaires et les associations cultuelles. Un collectif sans personnalité juridique, ou une organisation qui contacte rarement les
            responsables publics, n&apos;a pas non plus à s&apos;inscrire.
          </Point>
          <Point titre="Ce que CLAIR ne publie pas">
            aucune note, aucun total de dépenses, aucune part d&apos;amendements adoptés par organisation, aucun décompte par élu.
          </Point>
          <Point titre="Une erreur">
            écrivez à{' '}
            <a href="mailto:contact@clair.vote" className="text-primary hover:underline">
              contact@clair.vote
            </a>
            . Un lien faux est retiré sans attendre la mise à jour suivante.
          </Point>
        </Bloc>
      </div>
      <p className="mt-6 text-sm">
        <Link href="/lobbying" className="text-primary hover:underline">
          Voir la page Lobbying
        </Link>
      </p>
    </div>
  );
}
