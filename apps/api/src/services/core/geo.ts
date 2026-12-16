import { lineageOf, mapById, pathOf, placeSchema, type GeoPoint, type PlaceInput, type TravelMode } from '@ordo/shared';
import { env } from '../../env';
import { subtreeIds, treeListService, type TreeListRows } from './trees';
import { inTransaction, prisma } from '../../db';
import { type Place, type Prisma } from '../../generated/prisma/client';
import { clientError, orNotFound, parseInput, rethrowUnique } from '../../graphql/errors';
import { deleteOrNotFound } from './lookup';
import { BY_POSITION } from './ordering';
import { refuseArchived, archivedRows, type ArchiveWrites } from './archive';
import { assertLabelFree } from './labels';

/** Address found by a search: the address in words, the label of the place and its point (as a `Place`). */
export interface AddressSuggestion {
  address: string;
  /** Label of the place, when it has one (a station, a shop…). */
  label: string | null;
  lat: number;
  lon: number;
}

/** Route between two points. */
export interface TravelTime {
  seconds: number;
  meters: number;
}

/** Waits at most this long for the services. */
const TIMEOUT = 8_000;
const HEADERS = { 'User-Agent': 'Ordo (self-hosted calendar)', Accept: 'application/json' };

/**
 * JSON of a request to a geographic service, or a user error when it fails.
 * @param {string} url URL.
 * @returns {Promise<unknown>} Body.
 */
async function getJson(url: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT) });
  } catch {
    throw clientError('SERVICE_UNAVAILABLE', 'Le service de cartographie ne répond pas.');
  }
  if (!response.ok) throw clientError('SERVICE_UNAVAILABLE', `Le service de cartographie a répondu ${response.status}.`);
  return response.json();
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: Record<string, string | undefined>;
}

/**
 * Address of a Photon result in words: "Gare de Lyon, 20 Boulevard Diderot, 75012 Paris, France".
 * @param {Record<string, string | undefined>} p Properties.
 * @returns {{ address: string, label: string | null }} Address, and label of the place when it has one.
 */
function photonAddress(p: Record<string, string | undefined>): { address: string; label: string | null } {
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const city = [p.postcode, p.city ?? p.town ?? p.village ?? p.district].filter(Boolean).join(' ');
  // A street or a city found as such has its name in "name".
  const label = p.name && p.name !== p.street && p.name !== p.city ? p.name : null;
  const parts = [label, street || (p.type === 'street' ? p.name : null), city || (p.type === 'city' ? p.name : null), p.country].filter(Boolean) as string[];
  return { address: [...new Set(parts)].join(', '), label };
}

/**
 * Points of Photon results.
 * @param {unknown} body Response.
 * @returns {AddressSuggestion[]} Addresses.
 */
function photonSuggestions(body: unknown): AddressSuggestion[] {
  const features = ((body as { features?: PhotonFeature[] })?.features ?? []).filter((feature) => feature.geometry?.coordinates);
  const seen = new Set<string>();
  return features.flatMap((feature) => {
    const [lon, lat] = feature.geometry!.coordinates!;
    const { address, label } = photonAddress(feature.properties ?? {});
    if (!address || seen.has(address)) return [];
    seen.add(address);
    return [{ address, label, lat, lon }];
  });
}

/**
 * Addresses and places matching a text (OpenStreetMap, through Photon), the closest to a point first when given.
 * @param {string} text Text typed.
 * @param {GeoPoint | null} near Point to favor (a saved place…).
 * @returns {Promise<AddressSuggestion[]>} Up to 6 addresses.
 */
export async function searchAddresses(text: string, near: GeoPoint | null): Promise<AddressSuggestion[]> {
  const query = text.trim();
  if (query.length < 3) return [];
  const params = new URLSearchParams({ q: query.slice(0, 200), limit: '6', lang: 'fr' });
  if (near) {
    params.set('lat', String(near.lat));
    params.set('lon', String(near.lon));
  }
  return photonSuggestions(await getJson(`${env.PHOTON_URL}/api/?${params}`));
}

/**
 * Address of a point (a click on the map).
 * @param {GeoPoint} point Point.
 * @returns {Promise<AddressSuggestion | null>} Closest address, none when nothing is around.
 */
export async function reverseAddress(point: GeoPoint): Promise<AddressSuggestion | null> {
  const params = new URLSearchParams({ lat: String(point.lat), lon: String(point.lon), limit: '1', lang: 'fr' });
  const [found] = photonSuggestions(await getJson(`${env.PHOTON_URL}/reverse?${params}`));
  return found ? { ...found, lat: point.lat, lon: point.lon } : null;
}

const PROFILES: Record<TravelMode, string> = { CAR: 'car', BIKE: 'bike', FOOT: 'foot' };
/** Routes already computed (they hardly change): key → route. */
const routes = new Map<string, TravelTime>();

/**
 * Travel time between two points (OpenStreetMap roads, through OSRM).
 * @param {GeoPoint} from Start.
 * @param {GeoPoint} to End.
 * @param {TravelMode} mode Car, bike or foot.
 * @returns {Promise<TravelTime>} Route.
 */
export async function travelTime(from: GeoPoint, to: GeoPoint, mode: TravelMode): Promise<TravelTime> {
  const coordinates = `${from.lon.toFixed(6)},${from.lat.toFixed(6)};${to.lon.toFixed(6)},${to.lat.toFixed(6)}`;
  const key = `${mode}:${coordinates}`;
  const known = routes.get(key);
  if (known) return known;
  const base = env.ROUTING_URL.replace('{profile}', PROFILES[mode]);
  const body = (await getJson(`${base}/route/v1/driving/${coordinates}?overview=false`)) as { code?: string; routes?: { duration: number; distance: number }[] };
  const route = body.code === 'Ok' ? body.routes?.[0] : undefined;
  if (!route) throw clientError('BAD_USER_INPUT', 'Aucun itinéraire trouvé entre ces deux points.');
  const result = { seconds: Math.round(route.duration), meters: Math.round(route.distance) };
  if (routes.size > 1000) routes.clear();
  routes.set(key, result);
  return result;
}

/** Saved place with what its zones take from the place they are in: its point, and its full label. */
export interface PlaceView {
  id: string;
  label: string;
  address: string;
  parentId: string | null;
  /** Point of the place, or of the place a zone is in. */
  lat: number;
  lon: number;
  /** « Maison › Cuisine ». */
  path: string;
  /** Color of its avatar (none: gray). */
  color: string | null;
  /** Image shown as its avatar. */
  iconId: string | null;
  /** Manual order among its siblings. */
  position: number;
  /** Archived: hidden by default, read only. */
  archived: boolean;
}

/**
 * Saved places of the workspace, in their manual order (then by label): each zone with the point and the address of the
 * place it is in.
 * @returns {Promise<PlaceView[]>} Places.
 */
export async function places(): Promise<PlaceView[]> {
  const rows = await prisma.place.findMany({ orderBy: BY_POSITION });
  const byId = mapById(rows);
  return rows.flatMap((row) => {
    // From the place at the top down to this one.
    const chain = lineageOf(byId, row.id).reverse();
    const located = [...chain].reverse().find((item) => item.lat !== null && item.lon !== null);
    if (!located) return [];
    return [
      {
        id: row.id,
        label: row.label,
        address: row.address || located.address,
        parentId: row.parentId,
        lat: located.lat!,
        lon: located.lon!,
        path: pathOf(byId, row.id, (item) => item.label),
        color: row.color,
        iconId: row.iconId,
        position: row.position,
        archived: row.archivedAt !== null,
      },
    ];
  });
}

/**
 * A saved place as `places` gives it (a zone with the point and the address of the place it is in).
 * @param {PromiseLike<{ id: string }>} saved Its saving.
 * @returns {Promise<PlaceView>} Place (« Lieu introuvable. » when missing).
 */
export async function placeView(saved: PromiseLike<{ id: string }>): Promise<PlaceView> {
  const { id } = await saved;
  return orNotFound(
    places().then((views) => views.find((view) => view.id === id) ?? null),
    'Lieu',
  );
}

/** Conflicts of a place label: among the places at the top, among the zones of a place (the database checks these). */
const PLACE_TAKEN = 'Un lieu porte déjà ce libellé.';
const ZONE_TAKEN = 'Une zone de ce lieu porte déjà ce libellé.';

/** Refusals of a place made a zone, of a zone made a place. */
const PLACE_STAYS_PLACE = 'Un lieu garde son adresse : il ne peut pas devenir une zone.';
const ZONE_STAYS_ZONE = 'Une zone n’a pas d’adresse : elle ne peut pas devenir un lieu.';

/** Writes of the places and their zones. */
export const PLACE_ROWS: TreeListRows<Place> = {
  insertOne: (data) => prisma.place.create({ data: data as Prisma.PlaceUncheckedCreateInput }),
  writeOne: (id, data) => prisma.place.update({ where: { id }, data }),
  liftChildren: (id, parentId) => prisma.place.updateMany({ where: { parentId: id }, data: { parentId } }),
  removeOne: (id) => prisma.place.delete({ where: { id } }),
};

/** Places and their zones, as every settings tree (deleting a place deletes its zones, though: see deletePlace). */
const placeTree = treeListService<Place, ReturnType<typeof placeSchema.parse>>(
  'place',
  PLACE_ROWS,
  { notFound: 'Lieu', missingParent: 'Lieu' },
  {
    parse: async (input, current) => {
      // A place keeps its address (never a zone), a zone has none (never a place): refused before the address is checked.
      const parentId = (input as { parentId?: string | null }).parentId ?? null;
      if (current && (current.parentId === null) !== (parentId === null)) throw clientError('BAD_USER_INPUT', current.parentId === null ? PLACE_STAYS_PLACE : ZONE_STAYS_ZONE);
      const data = parseInput(placeSchema, input);
      // A zone has no address of its own.
      if (data.parentId) Object.assign(data, { address: '', lat: null, lon: null });
      // A label is unique among the places at the top, checked first here when new or changed (the database holds it
      // too, as for the zones).
      if (!data.parentId && (!current || data.label !== current.label)) await assertLabelFree('place', data.label, { message: PLACE_TAKEN, exceptId: current?.id, where: { parentId: null } });
      return data;
    },
    moveInput: (current, parentId) => ({ label: current.label, address: current.address, lat: current.lat, lon: current.lon, parentId }),
    save: (id, data, _current, parsed) => prisma.place.update({ where: { id }, data }).catch((error: unknown) => rethrowUnique(error, parsed.parentId ? ZONE_TAKEN : PLACE_TAKEN)),
  },
);

/**
 * Changes some fields of a place or a zone (`undefined`: unchanged), checked as the place will be (refused when
 * archived, under a new parent archived, or when a place would become a zone or a zone a place); only the fields that
 * change are written; under another parent, it goes last.
 * @param {string} id Place.
 * @param {Partial<PlaceInput>} changes Fields given.
 * @returns {Promise<Place>} Place.
 */
export function updatePlace(id: string, changes: Partial<PlaceInput>): Promise<Place> {
  return placeTree.update(id, changes);
}

/**
 * Saves a place (refused when archived, under a new parent archived, or when a place would become a zone or a zone a
 * place); only the fields that change are written; under another parent, it goes last.
 * @param {string | null} id Place to change, or null to create one.
 * @param {PlaceInput} input Label, address and point.
 * @returns {Promise<Place>} Place.
 */
export async function savePlace(id: string | null, input: PlaceInput): Promise<Place> {
  if (id) return placeTree.update(id, input);
  try {
    return await placeTree.create(input);
  } catch (error) {
    rethrowUnique(error, input.parentId ? ZONE_TAKEN : PLACE_TAKEN);
  }
}

/**
 * Deletes a place and its zones (cascade; events keep their address), in one transaction (that of its caller when it
 * has one): their ids then go to `forget` (dropped from the saved filters by its caller, `forgetFilterValues`).
 * @param {string} id Place.
 * @param {(ids: readonly string[]) => Promise<void>} [forget] Run once deleted, with the ids of the place and its zones. Optional. Default = none.
 * @returns {Promise<void>}
 */
export async function deletePlace(id: string, forget?: (ids: readonly string[]) => Promise<void>): Promise<void> {
  await inTransaction(async () => {
    const gone = await subtreeIds('place', id);
    await deleteOrNotFound(prisma.place.deleteMany({ where: { id } }), 'Lieu');
    await forget?.(gone);
  });
}

/**
 * Moves a place among its siblings, or a zone under another place or zone: a place keeps its address (it never becomes
 * a zone), a zone never becomes a place (it has no address); never into itself nor one of its zones.
 * @param {string} id Place or zone moved.
 * @param {string | null} parentId New parent: null for a place, a place or a zone for a zone.
 * @param {number} index Index among its new siblings.
 * @returns {Promise<void>}
 */
export async function movePlace(id: string, parentId: string | null, index: number): Promise<void> {
  const place = await orNotFound(prisma.place.findUnique({ where: { id }, select: { parentId: true, archivedAt: true } }), 'Lieu');
  refuseArchived(place);
  // A place made a zone, or a zone a place, is refused by the checks of the tree.
  await placeTree.move(id, parentId, index);
}

/** Location of an item (event, routine, task): its text and the point of its place. */
interface StoredLocation {
  location: string | null;
  locationLat: number | null;
  locationLon: number | null;
}

/**
 * Location of an item as stored: a point goes with a location, both coordinates or none.
 * @param {StoredLocation} value Location checked by its schema.
 * @returns {StoredLocation} Columns.
 */
export function storedLocation({ location, locationLat, locationLon }: StoredLocation): StoredLocation {
  const located = Boolean(location) && locationLat !== null && locationLon !== null;
  return { location, locationLat: located ? locationLat : null, locationLon: located ? locationLon : null };
}

/** Writes of the archive of the elements of the places archived through the generic mutation (`setArchived`). */
export const PLACE_ARCHIVE_WRITES = {
  PLACE: (ids, archivedAt) => prisma.place.updateMany(archivedRows(ids, archivedAt)),
} satisfies Partial<ArchiveWrites>;
