import "dotenv/config";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getPool } from "@/db";
import {
  applyImportBatch,
  previewAndStageExcelBatch,
} from "@/modules/imports/import-service";

const DEFAULT_EXCEL_FILES = [
  "data for your analyze/মাদ্রাসা পুরো বাংলাদেশ.xlsx",
  "data for your analyze/স্কুল এন্ড কলেজ পুরো বাংলাদেশ.xlsx",
  "data for your analyze/স্কুল পুরো বাংলাদেশ.xlsx",
];

async function run() {
  const args = process.argv.slice(2);
  const targets = args.length > 0 ? args : DEFAULT_EXCEL_FILES;

  for (const relPath of targets) {
    const absPath = path.isAbsolute(relPath)
      ? relPath
      : path.resolve(process.cwd(), relPath);
    const fileName = path.basename(absPath);
    const buffer = await readFile(absPath);

    console.log(`[Import] Staging ${fileName} (${buffer.byteLength} bytes)...`);
    const staged = await previewAndStageExcelBatch(null, {
      fileName,
      buffer,
    });
    console.log(
      `[Import] Staged batch=${staged.batch.id} total=${staged.batch.totalRows} valid=${staged.batch.validRows} invalid=${staged.batch.invalidRows} dupes=${staged.batch.duplicateInFileRows} warnings=${staged.batch.warningRows}`
    );

    const applied = await applyImportBatch(null, staged.batch.id);
    console.log(
      `[Import] Applied ${fileName}: status=${applied.status} inserted=${applied.insertedCount} updated=${applied.updatedCount} skipped=${applied.skippedCount}`
    );
  }
}

run()
  .then(async () => {
    await getPool().end();
  })
  .catch(async (err) => {
    console.error("[Import] Failed:", err);
    await getPool().end().catch(() => undefined);
    process.exit(1);
  });
