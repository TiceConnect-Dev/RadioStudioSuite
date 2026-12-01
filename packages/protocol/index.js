/** Shared wire protocol version for studio applications. */
export const protocolVersion = 1;

export function studioSnapshot(stationId, revision, state) {
  return { type: 'studio.snapshot', protocolVersion, stationId, revision, state };
}
