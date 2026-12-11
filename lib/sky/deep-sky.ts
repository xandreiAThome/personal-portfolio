import catalog from "@/data/sky/deep-sky.json";
import distances from "@/data/sky/deep-sky-distances.json";
import type { SkyPosition } from "./coordinates";

/**
 * A deep-sky object from OpenNGC. See data/sky/README.md.
 *
 * The catalog is large, so import this module only on the server. The scene
 * gets the objects it needs as props.
 */
export interface DeepSkyObject extends SkyPosition {
  /** The catalog name, such as "NGC 1976". */
  name: string;
  /** The name to show: the Messier name if there is one, such as "M42", else `name`. */
  label: string;
  /** The Messier number, or null. */
  messier: number | null;
  /** The best-known common name, such as "Pleiades", or null. */
  commonName: string | null;
  /** The distance from Earth, or undefined if the distance table has no row for the object. */
  distance?: DeepSkyDistance;
}

/** One row of the hand-made distance table, data/sky/deep-sky-distances.json. */
export interface DeepSkyDistance {
  /** Rounded from `parsecs`. */
  lightYears: number;
  parsecs: number;
  /** A short citation for the credits, such as "Menten et al. 2007". */
  cite: string;
  /** The paper the distance comes from. */
  source: string;
  url: string;
}

/**
 * The distances of the deep-sky objects, by catalog name. OpenNGC has no
 * distances for most objects, so each row comes from a published paper. See
 * data/sky/README.md.
 */
export const DEEP_SKY_DISTANCES: Readonly<Record<string, DeepSkyDistance>> = distances;

type Row = [name: string, ra: number, dec: number, messier: number | null, commonName: string | null];

const { objects, aliases } = catalog as { objects: Row[]; aliases: [string, string][] };

/**
 * The form of a name that the lookup compares: upper case, no spaces, no
 * zeros after the letters. So "NGC 0224", "ngc224" and "NGC 224" are equal.
 */
function key(name: string): string {
  return name
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/^([A-Z]+)0+(?=\d)/, "$1");
}

const byName = new Map<string, Row>(objects.map((row) => [key(row[0]), row]));
const byMessier = new Map<number, Row>(
  objects.filter((row) => row[3] !== null).map((row) => [row[3]!, row]),
);
const aliasOf = new Map(aliases.map(([alias, main]) => [key(alias), main]));

function toObject([name, ra, dec, messier, commonName]: Row): DeepSkyObject {
  const distance = DEEP_SKY_DISTANCES[name];
  const label = messier === null ? name : `M${messier}`;
  return { name, label, ra, dec, messier, commonName, ...(distance && { distance }) };
}

/**
 * Finds a deep-sky object by its catalog name, such as "M42", "NGC 7000",
 * "IC 434" or "Mel 22". Case, spaces and leading zeros do not matter. A
 * Messier name finds the object with that Messier number. A duplicate
 * designation, such as "IC 11", finds its main entry.
 */
export function findDeepSkyObject(name: string): DeepSkyObject | undefined {
  const wanted = key(name);
  const messier = wanted.match(/^M(?:ESSIER)?(\d+)$/);
  const row = (messier && byMessier.get(Number(messier[1]))) || byName.get(wanted);
  if (row) return toObject(row);
  const main = aliasOf.get(wanted);
  return main === undefined ? undefined : findDeepSkyObject(main);
}
