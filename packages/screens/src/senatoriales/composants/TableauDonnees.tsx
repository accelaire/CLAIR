export type ColonneDonnees = { cle: string; libelle: string; numerique?: boolean };

/**
 * Alternative textuelle d'un graphique (RGAA) : les mêmes données en tableau, pour les lecteurs
 * d'écran seulement (l'actuel n'affiche pas de tableau sous ses graphiques).
 */
export const TableauDonnees = ({
  legende,
  colonnes,
  lignes,
}: {
  legende: string;
  colonnes: ColonneDonnees[];
  lignes: Record<string, string | number>[];
}) => (
  <div className="clair-visually-hidden">
    <table>
      <caption>{legende}</caption>
      <thead>
        <tr>
          {colonnes.map((colonne) => (
            <th key={colonne.cle} scope="col">
              {colonne.libelle}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {lignes.map((ligne, index) => (
          <tr key={`${index}-${String(ligne[colonnes[0]?.cle ?? ""])}`}>
            {colonnes.map((colonne, rang) => {
              const valeur = ligne[colonne.cle] ?? "—";
              const contenu = typeof valeur === "number" ? valeur.toLocaleString("fr-FR") : valeur;
              return rang === 0 ? (
                <th key={colonne.cle} scope="row">
                  {contenu}
                </th>
              ) : (
                <td key={colonne.cle} className="clair-chiffres">
                  {contenu}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
