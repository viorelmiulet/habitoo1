/** „Zonă, Localitate” pentru fișa proprietății și poster; sectoarele Bucureștiului se scriu „Sector N, București”. */
export function cleanLocation(district: string | null, city: string | null): string {
  const normalizedCity = (city ?? "")
    .replace(/Bucure(?:ș|ş)ti\s+Sectorul\s+(\d)/i, "Sector $1, București")
    .replace(/Bucuresti\s+Sectorul\s+(\d)/i, "Sector $1, București");
  if (/^Sector \d, București$/i.test(normalizedCity)) return normalizedCity;
  return [district, normalizedCity].filter(Boolean).join(", ");
}
