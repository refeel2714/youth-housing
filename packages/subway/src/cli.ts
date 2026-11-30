// 지하철 데이터 다시 만들기: Overpass 결과(JSON)를 받아 data/subway.json 으로 줄인다.
//   1) https://overpass-turbo.eu 에서 build.ts 의 OVERPASS_QUERY 를 실행해 JSON 으로 내려받거나
//      curl -d "data=$(…)" https://overpass-api.de/api/interpreter > overpass.json
//   2) pnpm --filter @yh/subway build-data overpass.json
import { readFileSync, writeFileSync } from 'node:fs';
import { buildNetwork, type OverpassResult } from './build';

const input = process.argv[2];
if (!input) { console.error('사용법: build-data <overpass.json>'); process.exit(1); }
const data = buildNetwork(JSON.parse(readFileSync(input, 'utf8')) as OverpassResult);
writeFileSync(new URL('../data/subway.json', import.meta.url), JSON.stringify(data) + '\n');
console.log(`역 ${data.stations.length}개, 구간 ${data.links.length}개, 노선 ${data.lines.length}개 (OSM ${data.osmBase})`);
