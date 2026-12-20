const integers = new Intl.NumberFormat("fr-FR");
const dates = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "medium",
  timeStyle: "short",
});

export function number(value: number) {
  return integers.format(value);
}

export function dateTime(iso: string) {
  return dates.format(new Date(iso));
}

// Séparer les trois derniers chiffres évite un arrondi sur les très grands soldes.
export function dinars(millimes: number) {
  const fraction = String(millimes % 1000).padStart(3, "0");
  return `${number(Math.floor(millimes / 1000))},${fraction} TND`;
}

export function actionName(code: string) {
  return code.replace("_", " ");
}
