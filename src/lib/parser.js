/**
 * Document parsing pipeline for medical records.
 * PDF text extraction, CCD/CDA XML, FHIR JSON, and file type detection.
 */

let pdfjsLib = null;

async function getPdfJs() {
  if (pdfjsLib) return pdfjsLib;
  pdfjsLib = await import('pdfjs-dist');
  pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;
  return pdfjsLib;
}

export async function extractPdfText(file) {
  const pdfjs = await getPdfJs();
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    pages.push({ pageNum: i, text: content.items.map(item => item.str).join(' ') });
  }
  return {
    totalPages: pdf.numPages, pages,
    fullText: pages.map(p => p.text).join('\n\n'),
    hasText: pages.some(p => p.text.trim().length > 50),
  };
}

export async function readImageAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function parseCcdXml(xmlString) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, 'text/xml');
  const ns = 'urn:hl7-org:v3';
  const getText = (el, tag) => el?.getElementsByTagNameNS?.(ns, tag)?.[0]?.textContent?.trim() || '';
  const patient = doc.getElementsByTagNameNS(ns, 'patient')?.[0];
  const patientName = patient ? `${getText(patient, 'given')} ${getText(patient, 'family')}` : 'Unknown';
  const sections = Array.from(doc.getElementsByTagNameNS(ns, 'section'));
  const result = { patientName, problems: [], medications: [], allergies: [], labs: [], vitals: [] };
  for (const section of sections) {
    const title = getText(section, 'title').toLowerCase();
    const texts = Array.from(section.getElementsByTagNameNS(ns, 'entry')).map(e => e.textContent?.trim()).filter(Boolean);
    if (title.includes('problem') || title.includes('diagnosis')) result.problems = texts;
    else if (title.includes('medication')) result.medications = texts;
    else if (title.includes('allerg')) result.allergies = texts;
    else if (title.includes('result') || title.includes('lab')) result.labs = texts;
    else if (title.includes('vital')) result.vitals = texts;
  }
  return result;
}

export function parseFhirBundle(json) {
  const bundle = typeof json === 'string' ? JSON.parse(json) : json;
  if (bundle.resourceType !== 'Bundle') return { resources: [bundle], summary: `Single ${bundle.resourceType}` };
  const entries = bundle.entry || [];
  const grouped = {};
  for (const entry of entries) {
    const r = entry.resource;
    if (!r) continue;
    if (!grouped[r.resourceType]) grouped[r.resourceType] = [];
    grouped[r.resourceType].push(r);
  }
  return { totalEntries: entries.length, resourceTypes: Object.keys(grouped), grouped,
    summary: `Bundle: ${Object.entries(grouped).map(([k, v]) => `${v.length} ${k}`).join(', ')}` };
}

export function detectFileType(file) {
  const name = file.name.toLowerCase();
  const type = file.type;
  if (type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (type.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|tiff|bmp)$/.test(name)) return 'image';
  if (name.endsWith('.xml') || name.endsWith('.cda') || name.endsWith('.ccd')) return 'xml';
  if (name.endsWith('.json') || type === 'application/json') return 'json';
  if (name.endsWith('.hl7')) return 'hl7';
  if (name.endsWith('.csv') || type === 'text/csv') return 'csv';
  if (type.startsWith('text/') || name.endsWith('.txt')) return 'text';
  return 'unknown';
}

export async function parseFile(file) {
  const fileType = detectFileType(file);
  const result = { fileName: file.name, fileType, fileSize: file.size, parsedAt: new Date().toISOString(), text: '', structured: null, needsOcr: false, error: null };
  try {
    switch (fileType) {
      case 'pdf': {
        const r = await extractPdfText(file);
        result.text = r.fullText;
        result.structured = { pages: r.totalPages, hasText: r.hasText };
        // If PDF has no extractable text (scanned), try OCR
        if (!r.hasText) {
          result.needsOcr = true;
          result.text = '[Scanned PDF — text extraction found no readable text. Use AI Analysis to interpret, or re-upload as an image for OCR.]';
        }
        break;
      }
      case 'image': {
        // Real OCR via Tesseract.js
        try {
          const Tesseract = await import('tesseract.js');
          const { data: { text: ocrText } } = await Tesseract.recognize(file, 'eng', {
            logger: () => {} // suppress logs
          });
          result.text = ocrText;
          result.needsOcr = false;
        } catch (ocrErr) {
          // Fallback: store as base64 for LLM vision analysis
          result.text = '[Image uploaded — OCR unavailable, use AI Analysis to read this image]';
          result.needsOcr = true;
        }
        // Always store base64 for LLM vision capability
        try {
          const b64 = await readImageAsBase64(file);
          result.imageBase64 = b64;
        } catch {}
        break;
      }
      case 'xml': { const t = await file.text(); if (t.includes('ClinicalDocument')) { result.structured = parseCcdXml(t); } result.text = t; break; }
      case 'json': { const t = await file.text(); const p = JSON.parse(t); if (p.resourceType) result.structured = parseFhirBundle(p); result.text = t; break; }
      case 'text': case 'csv': case 'hl7': { result.text = await file.text(); break; }
      default: result.error = 'Unsupported file type';
    }
  } catch (err) { result.error = err.message; }
  return result;
}

export function classifyRecordType(text) {
  const lower = text.toLowerCase();
  const patterns = [
    { type: 'Lab Results', keywords: ['reference range', 'hemoglobin', 'wbc', 'glucose', 'creatinine', 'cholesterol', 'esr', 'c-reactive', 'tsh', 'cbc', 'cmp', 'lipid panel'] },
    { type: 'Radiology Report', keywords: ['impression:', 'findings:', 'x-ray', 'ct scan', 'mri', 'ultrasound', 'radiology', 'no acute'] },
    { type: 'Clinical Note', keywords: ['chief complaint', 'history of present illness', 'assessment and plan', 'review of systems', 'physical exam'] },
    { type: 'Discharge Summary', keywords: ['discharge', 'admission date', 'hospital course', 'discharge instructions'] },
    { type: 'Pathology', keywords: ['pathology', 'biopsy', 'microscopic', 'gross description', 'histologic'] },
    { type: 'Procedure Note', keywords: ['procedure note', 'operative note', 'procedure performed', 'anesthesia'] },
  ];
  for (const p of patterns) { if (p.keywords.filter(k => lower.includes(k)).length >= 2) return p.type; }
  return 'Other';
}
