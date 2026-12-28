const OSRM_BASE_URL = 'https://router.project-osrm.org';
const OSRM_ROUTE_URL = `${OSRM_BASE_URL}/route/v1/driving`;
const OSRM_TABLE_URL = `${OSRM_BASE_URL}/table/v1/driving`;

export interface OsrmRouteResponse {
	code: string;
	routes: {
		geometry: { coordinates: [number, number][] };
		legs: {
			distance?: number;
			annotation?: { duration?: number[]; distance?: number[] };
			steps?: {
				ref?: string;
				geometry?: { coordinates: [number, number][] };
				distance: number;
				duration: number;
				maneuver?: {
					bearing_before?: number;
					bearing_after?: number;
					modifier?: string;
					type: string;
					location: [number, number];
				};
				intersections?: {
					location: [number, number];
					lanes?: { valid: boolean; indications?: string[] }[];
				}[];
			}[];
		}[];
		duration: number;
		distance: number;
	}[];
}

export interface OsrmTableResponse {
	code: string;
	distances?: (number | null)[][];
}

export const OSRM_MAX_ALTERNATIVES = 3;

export function routeUrl(coords: string, bearings?: string, alternatives = false): string {
	const base = `${OSRM_ROUTE_URL}/${coords}?overview=full&geometries=geojson&annotations=duration,distance&steps=true`;
	const url = alternatives ? `${base}&alternatives=${OSRM_MAX_ALTERNATIVES}` : base;
	return bearings ? `${url}&bearings=${bearings}` : url;
}

export function tableUrl(coords: string): string {
	return `${OSRM_TABLE_URL}/${coords}?annotations=distance`;
}
