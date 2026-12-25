const { lesestrom } = require('./medien');
const { ZipArchive } = require('archiver'); // archiver 8 ist ein ES-Modul (require(esm): Node >= 22.12)

// Streamt ein ZIP mit den angegebenen Dateien direkt in die HTTP-Response.
// files: [{ filePath, arcName }]
function streamZip(res, zipFilename, files) {
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${zipFilename}"`);

  const archive = new ZipArchive({ zlib: { level: 6 } });
  archive.on('error', (err) => {
    if (!res.headersSent) res.status(500);
    res.end(`Fehler beim Erstellen des ZIP-Archivs: ${err.message}`);
  });
  archive.pipe(res);

  for (const f of files) {
    archive.append(lesestrom(f.filePath), { name: f.arcName });
  }

  return archive.finalize();
}

module.exports = { streamZip };
