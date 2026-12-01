export const protocolVersion: 1;
export function studioSnapshot<State>(stationId: string, revision: string, state: State): {
  type: 'studio.snapshot';
  protocolVersion: 1;
  stationId: string;
  revision: string;
  state: State;
};
