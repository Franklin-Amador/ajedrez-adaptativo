// «PC»: la misma consulta que usa el CSS (ancho de sobra y no un teléfono
// tumbado). Lo que solo existe en PC no se calcula fuera de ella.

export const wideQuery = window.matchMedia('(min-width: 900px) and (min-height: 501px)');
export const isWide = () => wideQuery.matches;
