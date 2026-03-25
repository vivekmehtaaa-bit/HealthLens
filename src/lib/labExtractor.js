/**
 * Lab Value Extraction Pipeline
 * 1. Regex-based extraction for common lab formats (instant, no API cost)
 * 2. LLM-powered extraction for complex/unstructured reports (uses user's key)
 * Extracted values are stored in IndexedDB for trending
 */
import * as DB from './db.js';

// ─── Common lab patterns (regex-based, instant) ────────────────────

const LAB_PATTERNS = [
  // Format: "Test Name    Value    Unit    RefRange"
  // e.g., "WBC           6.2     K/uL    4.5-11.0"
  { name: 'WBC', regex: /WBC[:\s]+(\d+\.?\d*)\s*(K\/uL|x10\^?3|thou)/i, unit: 'K/uL', refLow: 4.5, refHigh: 11.0, loinc: '6690-2' },
  { name: 'RBC', regex: /RBC[:\s]+(\d+\.?\d*)\s*(M\/uL|x10\^?6|mil)/i, unit: 'M/uL', refLow: 4.2, refHigh: 5.9, loinc: '789-8' },
  { name: 'Hemoglobin', regex: /(?:Hemoglobin|Hgb|HGB)[:\s]+(\d+\.?\d*)\s*(g\/dL)?/i, unit: 'g/dL', refLow: 12.0, refHigh: 17.5, loinc: '718-7' },
  { name: 'Hematocrit', regex: /(?:Hematocrit|Hct|HCT)[:\s]+(\d+\.?\d*)\s*(%)?/i, unit: '%', refLow: 36, refHigh: 51, loinc: '4544-3' },
  { name: 'Platelet Count', regex: /(?:Platelet|PLT)[:\s]+(\d+)\s*(K\/uL|x10\^?3|thou)?/i, unit: 'K/uL', refLow: 150, refHigh: 400, loinc: '777-3' },
  { name: 'ESR', regex: /(?:ESR|Sed\s*Rate|Sedimentation)[:\s]+(\d+\.?\d*)\s*(mm\/hr)?/i, unit: 'mm/hr', refLow: 0, refHigh: 20, loinc: '4537-7' },
  { name: 'CRP', regex: /(?:CRP|C-Reactive|C Reactive)[:\s]+(\d+\.?\d*)\s*(mg\/L|mg\/dL)?/i, unit: 'mg/L', refLow: 0, refHigh: 0.5, loinc: '1988-5' },
  { name: 'Glucose', regex: /(?:Glucose|Gluc|GLU)[:\s]+(\d+\.?\d*)\s*(mg\/dL)?/i, unit: 'mg/dL', refLow: 70, refHigh: 100, loinc: '2345-7' },
  { name: 'BUN', regex: /(?:BUN|Blood Urea)[:\s]+(\d+\.?\d*)\s*(mg\/dL)?/i, unit: 'mg/dL', refLow: 7, refHigh: 20, loinc: '3094-0' },
  { name: 'Creatinine', regex: /(?:Creatinine|Creat|CREA)[:\s]+(\d+\.?\d*)\s*(mg\/dL)?/i, unit: 'mg/dL', refLow: 0.7, refHigh: 1.3, loinc: '2160-0' },
  { name: 'eGFR', regex: /(?:eGFR|GFR)[:\s]+[>]?(\d+\.?\d*)\s*(mL\/min)?/i, unit: 'mL/min', refLow: 60, refHigh: 999, loinc: '33914-3' },
  { name: 'Sodium', regex: /(?:Sodium|Na\b)[:\s]+(\d+\.?\d*)\s*(mEq\/L|mmol\/L)?/i, unit: 'mEq/L', refLow: 136, refHigh: 145, loinc: '2951-2' },
  { name: 'Potassium', regex: /(?:Potassium|K\b)[:\s]+(\d+\.?\d*)\s*(mEq\/L|mmol\/L)?/i, unit: 'mEq/L', refLow: 3.5, refHigh: 5.0, loinc: '2823-3' },
  { name: 'Chloride', regex: /(?:Chloride|Cl\b)[:\s]+(\d+\.?\d*)\s*(mEq\/L|mmol\/L)?/i, unit: 'mEq/L', refLow: 98, refHigh: 106, loinc: '2075-0' },
  { name: 'CO2', regex: /(?:CO2|Bicarbonate|HCO3)[:\s]+(\d+\.?\d*)\s*(mEq\/L|mmol\/L)?/i, unit: 'mEq/L', refLow: 22, refHigh: 29, loinc: '2028-9' },
  { name: 'Calcium', regex: /(?:Calcium|Ca\b)[:\s]+(\d+\.?\d*)\s*(mg\/dL)?/i, unit: 'mg/dL', refLow: 8.5, refHigh: 10.5, loinc: '17861-6' },
  { name: 'Total Protein', regex: /(?:Total Protein|TP)[:\s]+(\d+\.?\d*)\s*(g\/dL)?/i, unit: 'g/dL', refLow: 6.0, refHigh: 8.3, loinc: '2885-2' },
  { name: 'Albumin', regex: /(?:Albumin|Alb\b)[:\s]+(\d+\.?\d*)\s*(g\/dL)?/i, unit: 'g/dL', refLow: 3.5, refHigh: 5.5, loinc: '1751-7' },
  { name: 'ALT', regex: /(?:ALT|SGPT|Alanine)[:\s]+(\d+\.?\d*)\s*(U\/L|IU\/L)?/i, unit: 'U/L', refLow: 7, refHigh: 56, loinc: '1742-6' },
  { name: 'AST', regex: /(?:AST|SGOT|Aspartate)[:\s]+(\d+\.?\d*)\s*(U\/L|IU\/L)?/i, unit: 'U/L', refLow: 10, refHigh: 40, loinc: '1920-8' },
  { name: 'Alkaline Phosphatase', regex: /(?:Alk\s*Phos|ALP|Alkaline Phosphatase)[:\s]+(\d+\.?\d*)\s*(U\/L|IU\/L)?/i, unit: 'U/L', refLow: 44, refHigh: 147, loinc: '6768-6' },
  { name: 'Bilirubin Total', regex: /(?:Bilirubin|Bili)\s*(?:Total)?[:\s]+(\d+\.?\d*)\s*(mg\/dL)?/i, unit: 'mg/dL', refLow: 0.1, refHigh: 1.2, loinc: '1975-2' },
  { name: 'Total Cholesterol', regex: /(?:Total Cholesterol|Cholesterol|TC)[:\s]+(\d+\.?\d*)\s*(mg\/dL)?/i, unit: 'mg/dL', refLow: 0, refHigh: 200, loinc: '2093-3' },
  { name: 'LDL Cholesterol', regex: /(?:LDL)[:\s]+(\d+\.?\d*)\s*(mg\/dL)?/i, unit: 'mg/dL', refLow: 0, refHigh: 100, loinc: '2089-1' },
  { name: 'HDL Cholesterol', regex: /(?:HDL)[:\s]+(\d+\.?\d*)\s*(mg\/dL)?/i, unit: 'mg/dL', refLow: 40, refHigh: 200, loinc: '2085-9' },
  { name: 'Triglycerides', regex: /(?:Triglyceride|Trig|TG)[:\s]+(\d+\.?\d*)\s*(mg\/dL)?/i, unit: 'mg/dL', refLow: 0, refHigh: 150, loinc: '2571-8' },
  { name: 'TSH', regex: /(?:TSH)[:\s]+(\d+\.?\d*)\s*(mIU\/L|uIU\/mL)?/i, unit: 'mIU/L', refLow: 0.4, refHigh: 4.0, loinc: '3016-3' },
  { name: 'Free T4', regex: /(?:Free T4|FT4)[:\s]+(\d+\.?\d*)\s*(ng\/dL)?/i, unit: 'ng/dL', refLow: 0.8, refHigh: 1.8, loinc: '3024-7' },
  { name: 'Vitamin D', regex: /(?:Vitamin D|25-OH|25-Hydroxy)[:\s]+(\d+\.?\d*)\s*(ng\/mL)?/i, unit: 'ng/mL', refLow: 30, refHigh: 100, loinc: '1989-3' },
  { name: 'HbA1c', regex: /(?:HbA1c|A1C|Hemoglobin A1c)[:\s]+(\d+\.?\d*)\s*(%)?/i, unit: '%', refLow: 4.0, refHigh: 5.7, loinc: '4548-4' },
  { name: 'Uric Acid', regex: /(?:Uric Acid|UA)[:\s]+(\d+\.?\d*)\s*(mg\/dL)?/i, unit: 'mg/dL', refLow: 2.5, refHigh: 7.0, loinc: '3084-1' },
  { name: 'Iron', regex: /(?:Iron|Fe\b)[:\s]+(\d+\.?\d*)\s*(mcg\/dL|ug\/dL)?/i, unit: 'mcg/dL', refLow: 60, refHigh: 170, loinc: '2498-4' },
  { name: 'Ferritin', regex: /(?:Ferritin)[:\s]+(\d+\.?\d*)\s*(ng\/mL)?/i, unit: 'ng/mL', refLow: 12, refHigh: 300, loinc: '2276-4' },
  { name: 'Vitamin B12', regex: /(?:B12|Vitamin B12|Cobalamin)[:\s]+(\d+\.?\d*)\s*(pg\/mL)?/i, unit: 'pg/mL', refLow: 200, refHigh: 900, loinc: '2132-9' },
  { name: 'Folate', regex: /(?:Folate|Folic Acid)[:\s]+(\d+\.?\d*)\s*(ng\/mL)?/i, unit: 'ng/mL', refLow: 2.7, refHigh: 17.0, loinc: '2284-8' },
  // Rheum-specific
  { name: 'ANA', regex: /(?:ANA|Antinuclear)[:\s]+(\d+\.?\d*)\s*/i, unit: 'titer', refLow: 0, refHigh: 1, loinc: '8061-4' },
  { name: 'RF', regex: /(?:Rheumatoid Factor|RF)[:\s]+(\d+\.?\d*)\s*(IU\/mL)?/i, unit: 'IU/mL', refLow: 0, refHigh: 14, loinc: '11572-5' },
  { name: 'Anti-CCP', regex: /(?:Anti-CCP|CCP|Cyclic Citrullinated)[:\s]+(\d+\.?\d*)\s*(U\/mL)?/i, unit: 'U/mL', refLow: 0, refHigh: 20, loinc: '53027-9' },
];

/**
 * Extract lab values from text using regex patterns
 * @param {string} text - Record text content
 * @returns {Array<{name, value, unit, refLow, refHigh, loinc}>}
 */
export function extractLabsRegex(text) {
  if (!text) return [];
  const results = [];
  const seen = new Set();

  for (const pattern of LAB_PATTERNS) {
    const match = text.match(pattern.regex);
    if (match && !seen.has(pattern.name)) {
      const value = parseFloat(match[1]);
      if (!isNaN(value) && value > 0 && value < 100000) {
        results.push({
          testName: pattern.name,
          value,
          unit: match[2] || pattern.unit,
          refLow: pattern.refLow,
          refHigh: pattern.refHigh,
          loinc: pattern.loinc,
          isAbnormal: value < pattern.refLow || value > pattern.refHigh,
          extractionMethod: 'regex',
        });
        seen.add(pattern.name);
      }
    }
  }

  return results;
}

/**
 * Try to extract the date from a record's text
 */
export function extractDateFromText(text) {
  if (!text) return null;
  // Common patterns: "Collection Date: 03/15/2026", "Date: March 15, 2026", "2026-03-15"
  const patterns = [
    /(?:Collection|Report|Test|Lab)\s*Date[:\s]+(\d{1,2}\/\d{1,2}\/\d{2,4})/i,
    /(\d{4}-\d{2}-\d{2})/,
    /(\d{1,2}\/\d{1,2}\/\d{4})/,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) {
      try {
        const d = new Date(m[1]);
        if (!isNaN(d.getTime())) return d.toISOString().split('T')[0];
      } catch {}
    }
  }
  return null;
}

/**
 * Process a record: extract lab values and save to DB
 * @param {object} record - Record from DB with id, text, date, type
 * @returns {Array} Extracted lab results
 */
export async function extractAndSaveLabValues(record) {
  if (!record.text) return [];

  const labs = extractLabsRegex(record.text);
  const recordDate = extractDateFromText(record.text) || record.date;

  const saved = [];
  for (const lab of labs) {
    const result = {
      recordId: record.id,
      testName: lab.testName,
      value: lab.value,
      unit: lab.unit,
      refLow: lab.refLow,
      refHigh: lab.refHigh,
      loinc: lab.loinc,
      date: recordDate,
      isAbnormal: lab.isAbnormal,
    };
    await DB.saveLabResult(result);
    saved.push(result);
  }

  return saved;
}

/**
 * LLM-powered lab extraction prompt (for when regex misses values)
 * Returns a prompt the user can send to their LLM
 */
export function buildLabExtractionPrompt(text) {
  return `Extract ALL lab test results from the following medical record text. Return ONLY a JSON array with no other text, where each item has:
- "testName": standard lab test name
- "value": numeric value
- "unit": measurement unit
- "refLow": lower reference range (number or null)
- "refHigh": upper reference range (number or null)
- "isAbnormal": true if outside reference range

Example: [{"testName":"WBC","value":6.2,"unit":"K/uL","refLow":4.5,"refHigh":11.0,"isAbnormal":false}]

RECORD TEXT:
${text.substring(0, 8000)}`;
}

/**
 * Get unique test names that have been extracted
 */
export async function getAvailableLabTests() {
  const all = await DB.getAllLabResults();
  const tests = new Map();
  for (const r of all) {
    if (!tests.has(r.testName)) {
      tests.set(r.testName, { name: r.testName, unit: r.unit, refLow: r.refLow, refHigh: r.refHigh, count: 0 });
    }
    tests.get(r.testName).count++;
  }
  return Array.from(tests.values()).sort((a, b) => b.count - a.count);
}
