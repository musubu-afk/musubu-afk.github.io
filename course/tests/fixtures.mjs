// Test fixtures. TEST DATA ONLY — never imported by course/ runtime modules.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
export const snapshot = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../data/places-snapshot.json', import.meta.url)), 'utf8'));
export const places = snapshot.places;
export const ID = {
  tapjeong: '96403b1b-e074-412f-8f9a-eb3cc8864b97', donam: '5b0d517c-6abd-44be-bc44-9dbfcd0a25a3',
  onbit: 'eabd6699-3528-42f6-865a-fb583cab7a2e', ssanggye: 'ae611a9c-ec22-4fd6-8d3d-5e89fe473b58',
  sunshine: '2887ef08-b1a8-4ac4-94fc-c4e742d22337', gwanchok: '312e55ba-196c-4bc1-ad86-5f5bc5328cf3',
  gaetae: 'd6d73807-2a85-43d4-b148-72ad484f0d36', gyeonhwon: 'ff718453-06a2-494b-930c-23d4b6a68e6a',
  ohori: 'ceb3134d-f2f8-4203-b3ac-4df8a935edd0', yufuin: '15450b80-c5a8-404f-9a23-3fd57acedae0',
  resident: 'fc41a01a-e5c2-4bc6-a7cc-86ccfeb8b286'
};
// Dates: 2026-12-16 is a Wednesday (선샤인랜드 closed), 2026-12-14 a Monday.
export const WED = '2026-12-16', MON = '2026-12-14';
export function memoryStorage() {
  const m = new Map();
  return {getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), keys: () => [...m.keys()]};
}
