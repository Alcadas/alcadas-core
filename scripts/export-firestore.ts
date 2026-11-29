/**
 * Exportação manual do Cloud Firestore (Checkpoint 4 — Operação e Custo / Issue #130 / ADR-011).
 *
 * No plano Firebase Spark (Custo Zero), o comando gerenciado `gcloud firestore export` para
 * buckets do Cloud Storage não está disponível (exige plano Blaze). Este script realiza uma
 * exportação recursiva completa de todas as coleções e subcoleções via Firebase Admin SDK,
 * gerando um snapshot JSON local + checksum SHA-256 fora do Git (`backups/` no `.gitignore`).
 *
 * Privacidade (RNF09): nunca imprime dados pessoais nem credenciais no console.
 *
 * Uso em produção:
 *   FIREBASE_PROJECT_ID=alcadas-producao-f40ec \
 *   FIREBASE_SERVICE_ACCOUNT_JSON='<json puro ou base64>' \
 *   npm run firestore:export
 *
 * Ensaio nos emuladores locais (sem credencial):
 *   FIRESTORE_EMULATOR_HOST=localhost:8080 \
 *   FIREBASE_PROJECT_ID=demo-alcadas \
 *   npm run firestore:export
 */
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { cert, getApps, initializeApp, ServiceAccount } from 'firebase-admin/app';
import { CollectionReference, Firestore, getFirestore, Timestamp } from 'firebase-admin/firestore';

interface ExportedDocument {
  data: Record<string, unknown>;
  subcollections?: Record<string, Record<string, ExportedDocument>>;
}

interface ExportCounters {
  collections: number;
  documents: number;
}

function parseServiceAccount(raw: string): ServiceAccount {
  const trimmed = raw.trim();
  const decoded = trimmed.startsWith('{') ? trimmed : Buffer.from(trimmed, 'base64').toString('utf8');
  return JSON.parse(decoded) as ServiceAccount;
}

function initFirestore(): { db: Firestore; projectId: string; modo: 'emulador' | 'producao' } {
  const isEmulator = Boolean(process.env['FIRESTORE_EMULATOR_HOST']);
  const projectId = process.env['FIREBASE_PROJECT_ID'] || (isEmulator ? 'demo-alcadas' : '');

  if (!projectId) {
    throw new Error('Defina FIREBASE_PROJECT_ID (ou FIRESTORE_EMULATOR_HOST para ensaio local).');
  }

  if (getApps().length === 0) {
    if (isEmulator) {
      initializeApp({ projectId });
    } else {
      const saRaw = process.env['FIREBASE_SERVICE_ACCOUNT_JSON'];
      if (saRaw) {
        initializeApp({ projectId, credential: cert(parseServiceAccount(saRaw)) });
      } else {
        initializeApp({ projectId });
      }
    }
  }

  return {
    db: getFirestore(),
    projectId,
    modo: isEmulator ? 'emulador' : 'producao',
  };
}

function serializarValor(valor: unknown): unknown {
  if (valor instanceof Timestamp) {
    return valor.toDate().toISOString();
  }
  if (valor instanceof Date) {
    return valor.toISOString();
  }
  if (Array.isArray(valor)) {
    return valor.map((item) => serializarValor(item));
  }
  if (valor && typeof valor === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(valor as Record<string, unknown>).sort()) {
      out[key] = serializarValor((valor as Record<string, unknown>)[key]);
    }
    return out;
  }
  return valor;
}

async function exportarColecao(
  colRef: CollectionReference,
  counters: ExportCounters,
): Promise<Record<string, ExportedDocument>> {
  counters.collections += 1;
  // listDocuments() retorna inclusive documentos "virtuais" que só possuem subcoleções (ex.: tenants/startop)
  const docRefs = await colRef.listDocuments();
  const docs: Record<string, ExportedDocument> = {};

  for (const docRef of docRefs) {
    const docSnap = await docRef.get();
    const rawData = docSnap.exists ? (docSnap.data() as Record<string, unknown>) : {};
    if (docSnap.exists) {
      counters.documents += 1;
    }

    const entry: ExportedDocument = {
      data: serializarValor(rawData) as Record<string, unknown>,
    };

    const subcols = await docRef.listCollections();
    if (subcols.length > 0) {
      entry.subcollections = {};
      for (const subcol of subcols) {
        entry.subcollections[subcol.id] = await exportarColecao(subcol, counters);
      }
    }

    docs[docRef.id] = entry;
  }

  return docs;
}

async function main(): Promise<void> {
  const { db, projectId, modo } = initFirestore();
  const inicio = performance.now();
  const counters: ExportCounters = { collections: 0, documents: 0 };

  const rootCollections = await db.listCollections();
  const colecoes: Record<string, Record<string, ExportedDocument>> = {};

  for (const col of rootCollections) {
    colecoes[col.id] = await exportarColecao(col, counters);
  }

  const exportedAtUtc = new Date().toISOString();
  const stamp = exportedAtUtc.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const outputPath =
    process.env['EXPORT_OUTPUT_PATH'] ||
    path.resolve(process.cwd(), 'backups', `firestore-export-${projectId}-${stamp}.json`);

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  const payload = {
    metadata: {
      projectId,
      modo,
      exportedAtUtc,
      totalCollections: counters.collections,
      totalDocuments: counters.documents,
    },
    collections: colecoes,
  };

  const jsonContent = JSON.stringify(payload, null, 2);
  fs.writeFileSync(outputPath, jsonContent, 'utf8');

  const sha256 = crypto.createHash('sha256').update(jsonContent, 'utf8').digest('hex');
  fs.writeFileSync(`${outputPath}.sha256`, `${sha256}  ${path.basename(outputPath)}\n`, 'utf8');

  const duracaoMs = Math.round(performance.now() - inicio);
  console.log('\n=== Exportação Manual do Firestore Concluída ===');
  console.log(`Projeto:   ${projectId} (${modo})`);
  console.log(`Coleções:  ${counters.collections}`);
  console.log(`Documentos:${counters.documents}`);
  console.log(`Duração:   ${duracaoMs} ms`);
  console.log(`Arquivo:   ${path.relative(process.cwd(), outputPath)}`);
  console.log(`SHA-256:   ${sha256}`);
  console.log('================================================\n');
}

main().catch((err) => {
  console.error(`\n✖ Erro na exportação manual do Firestore: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
