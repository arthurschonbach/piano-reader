/**
 * The user's own pieces, imported from MusicXML files and kept on this
 * device (localStorage), next to the progress.
 */
import { parseMusicXml, readScoreFile } from '../core/musicxml';
import { setImportedPieces, type Piece } from '../curriculum/pieces';

const KEY = 'piano-reader:imports:v1';

export function loadImports(): Piece[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as Piece[]) : [];
    return Array.isArray(list) ? list.filter((p) => p?.imported?.measures?.length) : [];
  } catch {
    return [];
  }
}

function saveImports(list: Piece[]): void {
  // tieTarget points to another note: rebuilt when the score is made, never stored.
  const json = JSON.stringify(list, (k, v) => (k === 'tieTarget' ? undefined : v));
  try {
    localStorage.setItem(KEY, json);
  } catch {
    throw new Error('Plus de place sur cet appareil pour garder ce morceau : supprimes-en un autre.');
  }
  setImportedPieces(list);
}

/** Load the stored pieces into the library (once, at start). */
export function initImports(): void {
  setImportedPieces(loadImports());
}

/** Read a picked file and keep it as a piece. Throws a message to show if it can't. */
export async function importFile(file: File): Promise<Piece> {
  const xml = await readScoreFile(file);
  const s = parseMusicXml(xml, file.name);
  const piece: Piece = {
    id: `perso-${Date.now().toString(36)}`,
    title: s.title,
    origin: s.composer ? `${s.composer} · importé` : `Importé de ${file.name}`,
    level: 3,
    bpm: s.bpm,
    keyFifths: s.keyFifths,
    time: s.time,
    pickup: s.pickup || undefined,
    lhClef: s.clefs[1] === 'G' ? 'G' : 'F',
    setup: 'Morceau importé : choisis ton doigté, puis avance étape par étape.',
    tips: [],
    rh: '',
    lh: '',
    imported: { staves: s.staves, clefs: s.clefs, measures: s.measures, file: file.name, added: new Date().toISOString().slice(0, 10) }
  };
  saveImports([...loadImports(), piece]);
  return piece;
}

export function deleteImport(id: string): void {
  saveImports(loadImports().filter((p) => p.id !== id));
}
