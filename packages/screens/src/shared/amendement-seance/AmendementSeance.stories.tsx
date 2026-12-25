import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { enErreur, jamais, parametresEcran } from "../../story-utils.ts";
import { DiscussionsEtSousAmendements } from "./AmendementSeance.tsx";
import { enSeanceExemple, lieExemple } from "./fixtures.ts";

const CHEMIN = "/dossiers/DLEXEMPLE1/amendements";
const page = (data: unknown[]) => ({
  data,
  meta: { total: data.length, page: 1, limit: 100, totalPages: 1 },
});
const liste = page([
  lieExemple({ id: "am-1", uid: "AMEXEMPLE1", numero: "7", scrutins: [] }),
  lieExemple(),
]);

const meta = {
  title: "Écrans/Éléments partagés/Amendement en séance",
  component: DiscussionsEtSousAmendements,
  args: { amendement: enSeanceExemple, dossierUid: "DLEXEMPLE1" },
  parameters: {
    ...parametresEcran("/", { [CHEMIN]: liste }),
    docs: {
      description: {
        component:
          "Pastilles d'un amendement en séance : sous-amendements, discussion commune, amendements identiques. Chacune déplie sa liste, chargée à l'ouverture. Données fictives.",
      },
    },
  },
} satisfies Meta<typeof DiscussionsEtSousAmendements>;

export default meta;
type Story = StoryObj<typeof meta>;

const ouvrir: Story["play"] = async ({ canvasElement }) => {
  const bloc = within(canvasElement);
  const pastille = bloc.getByRole("button", { name: "Discussion commune" });
  await userEvent.click(pastille);
  await expect(pastille).toHaveAttribute("aria-expanded", "true");
};

export const Defaut: Story = {};
export const ListeOuverte: Story = {
  play: async (contexte) => {
    await ouvrir(contexte);
    await expect(
      await within(contexte.canvasElement).findByRole("link", { name: /n°12/ }),
    ).toBeInTheDocument();
  },
};
/** Sans dossier connu, les pastilles restent du texte. */
export const SansDossier: Story = { args: { dossierUid: null } };
export const Vide: Story = {
  parameters: parametresEcran("/", { [CHEMIN]: page([]) }),
  play: ouvrir,
};
export const Chargement: Story = {
  parameters: parametresEcran("/", { [CHEMIN]: jamais }),
  play: ouvrir,
};
export const Erreur: Story = {
  parameters: parametresEcran("/", { [CHEMIN]: enErreur(500, CHEMIN) }),
  play: ouvrir,
};
export const Mobile: Story = { ...ListeOuverte, globals: { viewport: { value: "xs" } } };
export const Sombre: Story = { ...ListeOuverte, globals: { theme: "dark" } };
