/**
 * Local-first database using Dexie (IndexedDB wrapper).
 * All health data is stored locally — zero server dependency.
 */
import Dexie from 'dexie';

export const db = new Dexie('HealthLensDB');

db.version(2).stores({
  records: '++id, name, type, date, source, status, createdAt',
  findings: '++id, recordId, text, type, severity, date',
  labResults: '++id, recordId, testName, value, unit, refLow, refHigh, date, loinc',
  medications: '++id, name, dose, frequency, category, startDate, endDate, active',
  healthInfo: '++id, type, value, severity, notes, date',
  wearableData: '++id, source, metric, value, unit, timestamp',
  analyses: '++id, provider, model, recordIds, summary, sections, recommendations, createdAt',
  goals: '++id, title, category, target, unit, current, startDate, targetDate, status, notes, createdAt',
  goalEntries: '++id, goalId, value, date, notes',
  dashboardConfig: 'key',
  apiKeys: 'provider',
  settings: 'key',
});

// ─── Helper functions ────────────────────────────────────────────────

export async function saveRecord(record) {
  return db.records.add({
    ...record,
    createdAt: new Date().toISOString(),
    status: record.status || 'pending',
  });
}

export async function getRecords() {
  return db.records.orderBy('date').reverse().toArray();
}

export async function deleteRecord(id) {
  await db.findings.where('recordId').equals(id).delete();
  await db.labResults.where('recordId').equals(id).delete();
  return db.records.delete(id);
}

export async function saveLabResult(result) {
  return db.labResults.add(result);
}

export async function getLabTrend(testName) {
  return db.labResults.where('testName').equals(testName).sortBy('date');
}

export async function getAllLabResults() {
  return db.labResults.orderBy('date').toArray();
}

export async function saveMedication(med) {
  return db.medications.add({ ...med, active: true });
}

export async function getMedications() {
  return db.medications.orderBy('name').toArray();
}

export async function saveHealthInfo(info) {
  return db.healthInfo.add(info);
}

export async function getHealthInfo() {
  return db.healthInfo.orderBy('type').toArray();
}

export async function saveAnalysis(analysis) {
  return db.analyses.add({
    ...analysis,
    createdAt: new Date().toISOString(),
  });
}

export async function getAnalyses() {
  return db.analyses.orderBy('createdAt').reverse().toArray();
}

export async function saveDashboardConfig(config) {
  return db.dashboardConfig.put({ key: 'main', ...config });
}

export async function getDashboardConfig() {
  return db.dashboardConfig.get('main');
}

export async function saveApiKey(provider, key) {
  // Encrypt the API key using a device-derived passphrase
  // This prevents casual reading of keys from IndexedDB inspection
  try {
    const { encrypt } = await import('./encryption.js');
    const deviceId = await getOrCreateDeviceId();
    const encrypted = await encrypt(key, deviceId);
    return db.apiKeys.put({ provider, key: encrypted, encrypted: true });
  } catch {
    // Fallback to plain storage if encryption fails
    return db.apiKeys.put({ provider, key, encrypted: false });
  }
}

export async function getApiKey(provider) {
  const entry = await db.apiKeys.get(provider);
  if (!entry?.key) return null;
  if (entry.encrypted) {
    try {
      const { decrypt } = await import('./encryption.js');
      const deviceId = await getOrCreateDeviceId();
      return await decrypt(entry.key, deviceId);
    } catch {
      return entry.key; // fallback
    }
  }
  return entry.key;
}

// Generate a stable device ID stored in settings (used as encryption passphrase)
async function getOrCreateDeviceId() {
  let id = null;
  try {
    const entry = await db.settings.get('deviceId');
    id = entry?.value;
  } catch {}
  if (!id) {
    id = crypto.randomUUID() + '-' + Date.now();
    await db.settings.put({ key: 'deviceId', value: id });
  }
  return id;
}

export async function saveSetting(key, value) {
  return db.settings.put({ key, value });
}

export async function getSetting(key) {
  const entry = await db.settings.get(key);
  return entry?.value ?? null;
}

// Export all data for backup
export async function exportAllData() {
  return {
    records: await db.records.toArray(),
    findings: await db.findings.toArray(),
    labResults: await db.labResults.toArray(),
    medications: await db.medications.toArray(),
    healthInfo: await db.healthInfo.toArray(),
    analyses: await db.analyses.toArray(),
    goals: await db.goals.toArray(),
    goalEntries: await db.goalEntries.toArray(),
    wearableData: await db.wearableData.toArray(),
    dashboardConfig: await db.dashboardConfig.toArray(),
    settings: await db.settings.toArray(),
    exportedAt: new Date().toISOString(),
  };
}

// Import data from backup
export async function importAllData(data) {
  await db.transaction('rw',
    db.records, db.findings, db.labResults, db.medications,
    db.healthInfo, db.analyses, db.goals, db.goalEntries,
    db.wearableData, db.dashboardConfig, db.settings,
    async () => {
      if (data.records) await db.records.bulkPut(data.records);
      if (data.findings) await db.findings.bulkPut(data.findings);
      if (data.labResults) await db.labResults.bulkPut(data.labResults);
      if (data.medications) await db.medications.bulkPut(data.medications);
      if (data.healthInfo) await db.healthInfo.bulkPut(data.healthInfo);
      if (data.analyses) await db.analyses.bulkPut(data.analyses);
      if (data.goals) await db.goals.bulkPut(data.goals);
      if (data.goalEntries) await db.goalEntries.bulkPut(data.goalEntries);
      if (data.wearableData) await db.wearableData.bulkPut(data.wearableData);
      if (data.dashboardConfig) await db.dashboardConfig.bulkPut(data.dashboardConfig);
      if (data.settings) await db.settings.bulkPut(data.settings);
    }
  );
}

// Delete everything
export async function clearAllData() {
  await Promise.all([
    db.records.clear(), db.findings.clear(), db.labResults.clear(),
    db.medications.clear(), db.healthInfo.clear(), db.analyses.clear(),
    db.goals.clear(), db.goalEntries.clear(), db.wearableData.clear(),
    db.dashboardConfig.clear(), db.apiKeys.clear(), db.settings.clear(),
  ]);
}

// ─── Goals ──────────────────────────────────────────────────────────

export async function saveGoal(goal) {
  return db.goals.add({ ...goal, status: goal.status || 'active', createdAt: new Date().toISOString() });
}

export async function getGoals() {
  return db.goals.orderBy('createdAt').reverse().toArray();
}

export async function updateGoal(id, updates) {
  return db.goals.update(id, updates);
}

export async function deleteGoal(id) {
  await db.goalEntries.where('goalId').equals(id).delete();
  return db.goals.delete(id);
}

export async function saveGoalEntry(entry) {
  return db.goalEntries.add({ ...entry, date: entry.date || new Date().toISOString().split('T')[0] });
}

export async function getGoalEntries(goalId) {
  return db.goalEntries.where('goalId').equals(goalId).sortBy('date');
}

// ─── Wearable Data ─────────────────────────────────────────────────

export async function saveWearableData(dataPoints) {
  return db.wearableData.bulkAdd(dataPoints);
}

export async function getWearableData(source, metric) {
  let query = db.wearableData;
  if (source) query = query.where('source').equals(source);
  return query.toArray().then(items => {
    if (metric) return items.filter(i => i.metric === metric);
    return items;
  });
}

export async function getWearableSummary() {
  const all = await db.wearableData.toArray();
  const sources = new Set(all.map(d => d.source));
  const metrics = new Set(all.map(d => d.metric));
  return { totalPoints: all.length, sources: [...sources], metrics: [...metrics] };
}
