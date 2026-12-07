// Disposizione dell'Ufficio Boss (decisione del Boss, riunioni del 1 dicembre):
// chi parla con il Boss sta DI FRONTE a lui, dall'altra parte della scrivania, mai di fianco. Vale anche per Claudia.
// Sedia del Boss a (-25,-4); il Boss guarda verso -z (i monitor), quindi «di fronte» = z più piccola, x vicina a quella della sedia.
export const BOSS_SEAT = Object.freeze([-25, -4]);
// Claudia: al centro, davanti alla scrivania (distanza dalla sedia, misurata nella direzione in cui guarda il Boss)
export const SECRETARY_AHEAD = 3.6;
// convocati: due in prima fila ai lati di Claudia, due in seconda fila; tutti rivolti verso il Boss
export const OFFICE_SPOTS = Object.freeze([[-26.3, -7.0], [-23.7, -7.0], [-27.1, -7.9], [-22.9, -7.9]].map(Object.freeze));
// entro questa distanza dalla sedia un collega è «nell'ufficio» (pulsanti 💬 quando il Boss è seduto): copre tutti i posti
export const OFFICE_REACH = 4.6;
// controllo usato dai test: dall'altra parte della scrivania e entro un cono davanti al Boss (non di fianco)
export function facesBoss([x, z], seat = BOSS_SEAT) {
  const ahead = seat[1] - z, side = Math.abs(x - seat[0]);
  return ahead >= 2.5 && side <= ahead * 0.75;
}
