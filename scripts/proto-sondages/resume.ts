// Écrit l'extrait lu par l'encart de l'accueil, à relancer après construire.py :
//   pnpm --filter @clair/ingestion exec tsx ../../scripts/proto-sondages/resume.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { resumeAccueil } from '../../apps/web/lib/sondages';

const dossier = join(__dirname, '../../apps/web/app/sondages');
const donnees = JSON.parse(readFileSync(join(dossier, 'donnees.json'), 'utf8'));
writeFileSync(join(dossier, 'resume.json'), `${JSON.stringify(resumeAccueil(donnees), null, 2)}\n`);
