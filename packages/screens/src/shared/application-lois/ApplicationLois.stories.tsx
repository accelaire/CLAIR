import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { enErreur, jamais, parametresEcran } from "../../story-utils.ts";
import { LoiPromulguee } from "../loi-promulguee/LoiPromulguee.tsx";
import { ApplicationGouvernement } from "./ApplicationGouvernement.tsx";
import { ApplicationMembre } from "./ApplicationMembre.tsx";
import {
  applicationDuDossierExemple,
  applicationGouvernementExemple,
  applicationMembreExemple,
  mesuresDuDossierExemple,
} from "./fixtures.ts";
import { MesuresApplication } from "./MesuresApplication.tsx";

const PATH = "/dossiers/EXEMPLE-DOSSIER-1";
const API = `${PATH}/application`;

const meta = {
  title: "Écrans/Éléments partagés/Application des lois",
  component: MesuresApplication,
  args: { uid: "EXEMPLE-DOSSIER-1" },
  parameters: {
    ...parametresEcran(PATH, { [API]: mesuresDuDossierExemple }),
    docs: {
      description: {
        component:
          "Mesures d'application des lois : liste des mesures (dossier), carte « Loi promulguée » (dossier, sujet), chiffres et lois d'un gouvernement ou d'un ministre. Données fictives.",
      },
    },
  },
} satisfies Meta<typeof MesuresApplication>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Mesures: Story = {
  play: async ({ canvasElement }) => {
    const [premiere] = await within(canvasElement).findAllByRole("listitem");
    await expect(premiere).toHaveTextContent("Article 3");
  },
};

export const MesuresChargement: Story = { parameters: parametresEcran(PATH, { [API]: jamais }) };

export const MesuresErreur: Story = {
  parameters: parametresEcran(PATH, { [API]: enErreur(500, API) }),
};

export const CarteLoi: Story = {
  render: () => (
    <LoiPromulguee
      loiNumero="2026-9001"
      loiTitre="Loi relative aux jardins publics (exemple)"
      loiDateJO="2026-02-11T00:00:00.000Z"
      urlLegifrance="https://example.org/legifrance/1"
      urlJournalOfficiel="https://example.org/jo/1"
      application={applicationDuDossierExemple()}
      mesuresHref={`${PATH}#application`}
    />
  ),
};

export const Gouvernement: Story = {
  render: () => <ApplicationGouvernement reponse={applicationGouvernementExemple} />,
};

export const Membre: Story = {
  render: () => <ApplicationMembre reponse={applicationMembreExemple} enFonction />,
};

export const Mobile: Story = { ...Gouvernement, globals: { viewport: { value: "xs" } } };

export const Sombre: Story = { ...CarteLoi, globals: { theme: "dark" } };
