export interface VisionGoal {
  id: number;
  title: string;
  category: string;
  description: string;
  imageUrl: string;
  date: string;
}

export interface JournalEntry {
  id: number;
  title: string;
  mood: string;
  content: string;
  wins: string;
  challenges: string;
  tomorrow: string;
  date: string;
  winsList: string[];
}

export interface Exercise {
  id: number;
  type: string;
  duration: string;
  calories: string;
  notes: string;
  date: string;
}

export interface ProgressItem {
  id: number;
  goal: string;
  progress: number;
  status: string;
  lastUpdated: string;
}

export interface Board {
  visionGoals: VisionGoal[];
  journalEntries: JournalEntry[];
  exercises: Exercise[];
  progressItems: ProgressItem[];
}

export interface Boards {
  version: 2;
  years: Record<string, Board>;
}

const storeName = 'board';
const snapshotKey = 'current';
const backupFormat = 'vision-board-2026';

export function createBoard(): Board {
  return {
    visionGoals: [],
    journalEntries: [],
    exercises: [],
    progressItems: ['Fitness Goals', 'Career Growth', 'Financial Goals', 'Personal Development']
      .map((goal, index) => ({
        id: index + 1,
        goal,
        progress: 0,
        status: 'not-started',
        lastUpdated: new Date().toLocaleDateString(),
      })),
  };
}

const textFields = {
  visionGoals: ['title', 'category', 'description', 'imageUrl', 'date'],
  journalEntries: ['title', 'mood', 'content', 'wins', 'challenges', 'tomorrow', 'date'],
  exercises: ['type', 'duration', 'calories', 'notes', 'date'],
  progressItems: ['goal', 'status', 'lastUpdated'],
} satisfies Record<keyof Board, string[]>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateBoard(value: unknown): Board {
  if (!isRecord(value)) throw new Error('Invalid board');

  for (const key of Object.keys(textFields) as (keyof Board)[]) {
    const entries = value[key];
    if (!Array.isArray(entries)) throw new Error('Invalid ' + key);
    for (const entry of entries) {
      if (!isRecord(entry) || typeof entry.id !== 'number' || !Number.isSafeInteger(entry.id) ||
          !textFields[key].every(field => typeof entry[field] === 'string')) {
        throw new Error('Invalid ' + key);
      }
      if (key === 'journalEntries' &&
          (!Array.isArray(entry.winsList) || !entry.winsList.every(win => typeof win === 'string'))) {
        throw new Error('Invalid journal wins');
      }
      if (key === 'progressItems' &&
          (typeof entry.progress !== 'number' || !Number.isFinite(entry.progress) ||
           entry.progress < 0 || entry.progress > 100)) {
        throw new Error('Invalid progress');
      }
    }
  }

  return value as unknown as Board;
}

export function isBoardYear(year: string): boolean {
  return /^[1-9]\d{3}$/.test(year);
}

function validateBoards(value: unknown): Boards {
  if (!isRecord(value) || value.version !== 2 || !isRecord(value.years)) throw new Error('Invalid boards');
  const years = Object.entries(value.years);
  if (!years.length || years.some(([year]) => !isBoardYear(year))) throw new Error('Invalid board years');
  return { version: 2, years: Object.fromEntries(years.map(([year, board]) => [year, validateBoard(board)])) };
}

function migrateBoard(board: unknown): Boards {
  return { version: 2, years: { '2026': validateBoard(board) } };
}

function readLegacyBoards(): Boards {
  const defaults = createBoard();
  const legacy: Record<string, unknown> = { ...defaults };
  let hasLegacyData = false;
  for (const key of Object.keys(defaults)) {
    const saved = localStorage.getItem(key);
    if (saved !== null) {
      legacy[key] = JSON.parse(saved);
      hasLegacyData = true;
    }
  }
  return hasLegacyData ? migrateBoard(legacy) : { version: 2, years: { [new Date().getFullYear()]: defaults } };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(backupFormat, 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Close other Vision Board tabs and try again.'));
    };
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
  });
}

export async function updateBoards(change?: Boards | ((boards: Boards) => Boards)): Promise<Boards> {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      // The read and write share a transaction so separate tabs cannot lose each other's changes.
      const transaction = database.transaction(storeName, 'readwrite', { durability: 'strict' });
      const store = transaction.objectStore(storeName);
      const request = store.get(snapshotKey);
      let result: Boards;
      let failure: unknown;

      request.onsuccess = () => {
        try {
          const snapshot: unknown = request.result;
          const isCurrentVersion = isRecord(snapshot) && snapshot.version === 2;
          if (change && typeof change !== 'function') {
            result = validateBoards(change);
          } else {
            let current: Boards;
            if (snapshot === undefined) current = readLegacyBoards();
            else if (isCurrentVersion) current = validateBoards(snapshot);
            else current = migrateBoard(snapshot);
            result = change ? change(current) : current;
          }
          if (change || !isCurrentVersion) store.put(result, snapshotKey);
        } catch (error) {
          failure = error;
          transaction.abort();
        }
      };
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Board save was interrupted.'));
    });
  } finally {
    database.close();
  }
}

export function downloadBackup(boards: Boards): void {
  const backup = { format: backupFormat, version: 2, savedAt: new Date().toISOString(), boards };
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'vision-board-backup.json';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function readBackup(file: File): Promise<Boards> {
  const backup: unknown = JSON.parse(await file.text());
  if (isRecord(backup) && backup.format === backupFormat) {
    if (backup.version === 1) return migrateBoard(backup.board);
    if (backup.version === 2) return validateBoards(backup.boards);
  }
  throw new Error('Unsupported backup');
}
