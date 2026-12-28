import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test-utils.tsx";
import { MultiSelectFilter } from "./MultiSelectFilter.tsx";

const options = [
  { value: "energie", label: "Énergie", count: 1280 },
  { value: "sante", label: "Santé" },
  { value: "agriculture", label: "Agriculture" },
];

const Controlled = ({ onChange }: { onChange: (value: string[]) => void }) => {
  const [value, setValue] = useState<string[]>([]);
  return (
    <MultiSelectFilter
      label="Secteurs"
      options={options}
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
};

describe("MultiSelectFilter", () => {
  it("est nommé, montre l'invite et annonce qu'aucun élément n'est choisi", () => {
    const { getByRole } = renderWithProviders(
      <MultiSelectFilter
        label="Secteurs"
        placeholder="Tous les secteurs"
        options={options}
        value={[]}
        onChange={() => {}}
      />,
    );
    const bouton = getByRole("button", { name: "Secteurs : Tous les secteurs" });
    expect(bouton).toHaveAttribute("aria-expanded", "false");
    expect(getByRole("status")).toHaveTextContent("Aucun élément choisi");
  });

  it("affiche et annonce le nombre d'éléments choisis", () => {
    const { getByRole } = renderWithProviders(
      <MultiSelectFilter
        label="Secteurs"
        plural="secteurs"
        options={options}
        value={["energie", "sante"]}
        onChange={() => {}}
      />,
    );
    expect(getByRole("button", { name: "Secteurs : 2 secteurs" })).toHaveAccessibleDescription(
      "2 éléments choisis",
    );
  });

  it("choisit au clavier, puis se ferme avec Échap en rendant le focus", async () => {
    const onChange = vi.fn();
    const { getByRole, queryByRole } = renderWithProviders(<Controlled onChange={onChange} />);
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    await userEvent.tab();
    expect(getByRole("checkbox", { name: /Énergie/ })).toHaveFocus();
    await userEvent.keyboard(" ");
    expect(onChange).toHaveBeenLastCalledWith(["energie"]);
    expect(getByRole("status")).toHaveTextContent("1 élément choisi");
    await userEvent.keyboard("{Escape}");
    expect(queryByRole("checkbox")).toBeNull();
    expect(getByRole("button", { name: "Secteurs : Énergie" })).toHaveFocus();
  });

  it("cherche sans tenir compte des accents au-delà de huit choix", async () => {
    const beaucoup = [
      ...options,
      ...Array.from({ length: 8 }, (_, i) => ({ value: `x${i}`, label: `Exemple ${i}` })),
    ];
    const { getByRole, getAllByRole, getByText } = renderWithProviders(
      <MultiSelectFilter label="Secteurs" options={beaucoup} value={[]} onChange={() => {}} />,
    );
    await userEvent.click(getByRole("button", { name: /Secteurs/ }));
    const champ = getByRole("textbox", { name: "Rechercher : Secteurs" });
    expect(champ).toHaveFocus();
    await userEvent.type(champ, "energ");
    expect(getAllByRole("checkbox")).toHaveLength(1);
    expect(getByText(/^1\s280$/)).toBeInTheDocument();
    await userEvent.type(champ, "zzz");
    expect(getByText("Aucun résultat")).toBeInTheDocument();
  });

  it("se ferme au clic dehors", async () => {
    const { getByRole, queryByRole } = renderWithProviders(<Controlled onChange={() => {}} />);
    await userEvent.click(getByRole("button", { name: /Secteurs/ }));
    expect(getByRole("group", { name: "Secteurs" })).toBeInTheDocument();
    await userEvent.click(document.body);
    expect(queryByRole("group", { name: "Secteurs" })).toBeNull();
  });

  it("vide la sélection avec le bouton accessible", async () => {
    const onChange = vi.fn();
    const { getByRole } = renderWithProviders(
      <MultiSelectFilter
        label="Secteurs"
        options={options}
        value={["sante"]}
        onChange={onChange}
      />,
    );
    await userEvent.click(getByRole("button", { name: "Tout désélectionner : Secteurs" }));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it("annonce la limite de choix et bloque les autres cases quand elle est atteinte", async () => {
    const { getByRole } = renderWithProviders(
      <MultiSelectFilter
        label="Secteurs"
        options={options}
        value={["energie", "sante"]}
        onChange={() => {}}
        maxValues={2}
      />,
    );
    expect(getByRole("status")).toHaveTextContent(
      "2 éléments choisis. Limite de 2 choix atteinte.",
    );
    await userEvent.click(getByRole("button", { name: /^Secteurs/ }));
    expect(getByRole("checkbox", { name: "Agriculture" })).toBeDisabled();
    expect(getByRole("checkbox", { name: "Santé" })).toBeEnabled();
  });
});
