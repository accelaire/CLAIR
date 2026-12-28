// Les routes du lobbying de a1.mjs priment sur celles de a2.mjs.
const m = (await import("./a1.mjs")).default;
export default Object.fromEntries(
  Object.entries(m).filter(([k]) => k.startsWith("/api/v1/lobbying")),
);
