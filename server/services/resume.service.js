const fs = require('fs/promises');
const { PDFParse } = require('pdf-parse');
const { AppError } = require('../middleware/error.middleware');

const PDF_SIGNATURE = Buffer.from('%PDF-');
const MIN_TEXT_LENGTH = 100;
const MAX_TEXT_LENGTH = 40000; // ~10+ pages of dense text — far beyond a normal resume
const MAX_PAGES = 15;

/** Normalizes whitespace while keeping line structure readable. */
function cleanResumeText(text) {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/-- \d+ of \d+ --/g, '') // pdf-parse page separators
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Extracts and cleans text from the PDF at `filePath`. Throws AppError on bad input. */
async function extractResumeText(filePath) {
  const buffer = await fs.readFile(filePath);

  // Don't trust the extension or declared MIME type: check the file signature.
  // The spec allows the header within the first 1 KB.
  const headerIndex = buffer.subarray(0, 1024).indexOf(PDF_SIGNATURE);
  if (headerIndex === -1) {
    throw new AppError('The uploaded file is not a valid PDF.', 415, 'INVALID_PDF');
  }

  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  let result;
  try {
    result = await parser.getText({ first: MAX_PAGES });
  } catch (err) {
    const msg = String(err?.message || '');
    if (/password/i.test(msg)) {
      throw new AppError('This PDF is password-protected. Please upload an unlocked copy.', 422, 'PDF_ENCRYPTED');
    }
    throw new AppError('We could not read this PDF. It may be corrupted — try exporting it again.', 422, 'PDF_UNREADABLE');
  } finally {
    await parser.destroy().catch(() => {});
  }

  const text = cleanResumeText(result?.text || '');

  if (text.length < MIN_TEXT_LENGTH) {
    throw new AppError(
      'We could not find readable text in this PDF. If it is a scanned image, export a text-based PDF from your editor instead.',
      422,
      'PDF_EMPTY',
    );
  }
  if (text.length > MAX_TEXT_LENGTH) {
    throw new AppError(
      'This PDF contains far more text than a typical resume. Please upload a resume of a few pages.',
      422,
      'PDF_TOO_LONG',
    );
  }

  return { text, pageCount: result.total ?? null };
}

/** Deletes a temp file, ignoring "already gone". Never throws. */
async function deleteTempFile(filePath) {
  if (!filePath) return;
  try {
    await fs.unlink(filePath);
  } catch (err) {
    if (err.code !== 'ENOENT') console.error(`Failed to delete temp upload: ${err.code}`);
  }
}

module.exports = { extractResumeText, deleteTempFile, cleanResumeText };
