import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { createBoard, downloadBackup, isBoardYear, readBackup, updateBoards } from './boardStorage';
import type { Board, Boards } from './boardStorage';
import { homepage } from '../package.json';
import './App.css';

const categories: Record<string, { label: string; image: string }> = {
  fitness: { label: 'Fitness', image: '1534438327276-14e5300c3a48' },
  career: { label: 'Career', image: '1522071820081-009f0129c71c' },
  finance: { label: 'Finance', image: '1579621970563-ebec7560ff3e' },
  education: { label: 'Education', image: '1503676260728-1c00da094a0b' },
  travel: { label: 'Travel', image: '1488646953014-85cb44e25828' },
  relationships: { label: 'Relationships', image: '1529156069898-49953e39b3ac' },
  personal: { label: 'Personal Growth', image: '1499209974431-9dddcece7f88' },
  creative: { label: 'Creative', image: '1513364776144-60967b0f800f' },
};

const tabs = [
  { id: 'vision', label: 'Vision board', icon: '✦' },
  { id: 'journal', label: 'Journal', icon: '≡' },
  { id: 'exercise', label: 'Exercise', icon: '↗' },
  { id: 'progress', label: 'Progress', icon: '◔' },
] as const;

type Tab = typeof tabs[number]['id'];

const moods = ['Amazing', 'Great', 'Good', 'Okay', 'Tired', 'Stressed'];
const workouts = ['Running', 'Gym', 'Yoga', 'Cycling', 'Swimming', 'Walking', 'Sports', 'HIIT'];
const labels: Record<string, string> = {
  'not-started': 'Not started',
  'in-progress': 'In progress',
  completed: 'Completed',
};

function categoryPhoto(category: string) {
  const image = categories[category]?.image ?? categories.personal.image;
  return `https://images.unsplash.com/photo-${image}?auto=format&fit=crop&w=800&q=80`;
}

function formText(data: FormData, field: string) {
  return String(data.get(field) ?? '').trim();
}

const imageTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
const imageAccept = imageTypes.join(',');

async function readPhoto(file: File): Promise<string> {
  if (!imageTypes.includes(file.type) || file.size > 8 * 1024 * 1024) {
    throw new Error('Choose a JPG, PNG, WebP, GIF, or AVIF photo up to 8 MB.');
  }
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('This photo could not be read. Try choosing it again.'));
    reader.readAsDataURL(file);
  });
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    throw new Error('This photo could not be opened. Try another file.');
  }
  return url;
}

const activeYearKey = 'vision-board.active-year';

function preferredYear() {
  const addressYear = new URLSearchParams(window.location.search).get('year');
  if (addressYear && isBoardYear(addressYear)) return addressYear;
  try {
    return localStorage.getItem(activeYearKey) ?? '';
  } catch {
    return '';
  }
}

function shareAddress() {
  const { hostname, origin, pathname, protocol } = window.location;
  if (protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]'].includes(hostname)) return homepage;
  return origin + pathname;
}

function nextId(items: { id: number }[]) {
  return items.reduce((id, item) => Math.max(id, item.id + 1), Date.now());
}

function Empty({ title, children }: { title: string; children: string }) {
  return <div className="empty"><span aria-hidden="true">✧</span><h3>{title}</h3><p>{children}</p></div>;
}

function DeleteButton({ name, onClick }: { name: string; onClick: () => void }) {
  return <button type="button" className="delete-button" aria-label={`Delete ${name}`} onClick={onClick}>×</button>;
}

export default function App() {
  const [tab, setTab] = useState<Tab>('vision');
  const [filter, setFilter] = useState('');
  const [boards, setBoards] = useState<Boards | null>(null);
  const [selectedYear, setSelectedYear] = useState(preferredYear);
  const [addingYear, setAddingYear] = useState(false);
  const [shareFeedback, setShareFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const backupInput = useRef<HTMLInputElement>(null);
  const goalTitle = useRef<HTMLInputElement>(null);
  const shareDialog = useRef<HTMLDialogElement>(null);

  const years = Object.keys(boards?.years ?? {}).sort();
  const currentYear = String(new Date().getFullYear());
  const year = years.includes(selectedYear) ? selectedYear : years.includes(currentYear) ? currentYear : years.at(-1);
  const board = year ? boards?.years[year] : undefined;

  useEffect(() => {
    let active = true;
    updateBoards().then(saved => {
      if (active) setBoards(saved);
    }).catch(() => {
      if (active) setError('Could not open your saved board. Retry or restore a backup.');
    });
    return () => { active = false; };
  }, [loadAttempt]);

  async function saveBoards(change: Boards | ((current: Boards) => Boards), success = '') {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      setBoards(await updateBoards(change));
      setMessage(success);
      return true;
    } catch {
      setError('Your changes could not be saved. Try again or download a backup of your saved board.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  function save(change: (board: Board) => Board, success = '') {
    if (!year) return Promise.resolve(false);
    return saveBoards(current => ({
      ...current, years: { ...current.years, [year]: change(current.years[year] ?? createBoard()) },
    }), success);
  }

  function showYear(nextYear: string) {
    setSelectedYear(nextYear);
    setAddingYear(false);
    setFilter('');
    setError('');
    setMessage('');
    const url = new URL(window.location.href);
    url.searchParams.set('year', nextYear);
    window.history.replaceState(null, '', url);
    try {
      localStorage.setItem(activeYearKey, nextYear);
    } catch {
      // The address still remembers the year when browser preferences are unavailable.
    }
  }

  async function addYear(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextYear = formText(new FormData(event.currentTarget), 'year');
    if (!isBoardYear(nextYear)) {
      setError('Enter a four-digit year.');
      return;
    }
    if (await saveBoards(current => current.years[nextYear] ? current : {
      ...current, years: { ...current.years, [nextYear]: createBoard() },
    })) showYear(nextYear);
  }

  async function readChosenPhoto(file: File) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      return await readPhoto(file);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'This photo could not be opened.');
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  async function changeGoalPhoto(id: number, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const imageUrl = await readChosenPhoto(file);
    if (imageUrl) await save(current => ({
      ...current,
      visionGoals: current.visionGoals.map(goal => goal.id === id ? { ...goal, imageUrl } : goal),
    }), 'Photo updated.');
  }

  async function moveGoal(id: number, destination: string) {
    const source = year;
    if (!source || !years.includes(destination) || source === destination) return;
    const moved = await saveBoards(current => {
      const from = current.years[source];
      const to = current.years[destination];
      const goal = from?.visionGoals.find(item => item.id === id);
      if (!goal || !to) throw new Error('Goal or board unavailable');
      return {
        ...current,
        years: {
          ...current.years,
          [source]: { ...from, visionGoals: from.visionGoals.filter(item => item.id !== id) },
          [destination]: { ...to, visionGoals: [{ ...goal, id: nextId(to.visionGoals) }, ...to.visionGoals] },
        },
      };
    });
    if (moved) {
      showYear(destination);
      setMessage(`Goal moved to ${destination}.`);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>, section: 'vision' | 'journal' | 'exercise') {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const date = new Date().toLocaleDateString();
    const title = formText(data, 'title');
    const content = formText(data, 'content');
    const duration = formText(data, 'duration');
    if ((section !== 'exercise' && !title) || (section === 'journal' && !content) ||
        (section === 'exercise' && !duration)) {
      setError('Fill in the required fields to continue.');
      return;
    }

    const file = data.get('photo');
    let uploadedPhoto: string | undefined;
    if (section === 'vision' && file instanceof File && file.name) {
      uploadedPhoto = await readChosenPhoto(file);
      if (!uploadedPhoto) return;
    }

    const saved = await save(current => {
      if (section === 'vision') {
        const category = formText(data, 'category');
        const goal = {
          id: nextId(current.visionGoals), title, category, date,
          description: formText(data, 'description'),
          imageUrl: uploadedPhoto || formText(data, 'imageUrl') || categoryPhoto(category),
        };
        return { ...current, visionGoals: [goal, ...current.visionGoals] };
      }
      if (section === 'journal') {
        const wins = formText(data, 'wins');
        const entry = {
          id: nextId(current.journalEntries), title, date, content, wins,
          mood: formText(data, 'mood'),
          challenges: formText(data, 'challenges'),
          tomorrow: formText(data, 'tomorrow'),
          winsList: wins.split('\n').map(win => win.trim()).filter(Boolean),
        };
        return { ...current, journalEntries: [entry, ...current.journalEntries] };
      }
      const exercise = {
        id: nextId(current.exercises), date, duration,
        type: formText(data, 'type'), calories: formText(data, 'calories'), notes: formText(data, 'notes'),
      };
      return { ...current, exercises: [exercise, ...current.exercises] };
    });
    if (saved) {
      form.reset();
      if (section === 'vision') setFilter('');
    }
  }

  async function exportBoard() {
    setError('');
    setMessage('');
    try {
      downloadBackup(await updateBoards());
    } catch {
      if (boards) {
        downloadBackup(boards);
        setMessage('Downloaded a backup of the last saved board shown here.');
      } else {
        setError('Could not download a backup. Retry opening your board.');
      }
    }
  }

  async function importBoard(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    setMessage('');
    let restored: Boards;
    try {
      restored = await readBackup(file);
    } catch {
      setError('Choose a valid Vision Board backup file.');
      setBusy(false);
      return;
    }
    try {
      const restoredYears = Object.keys(restored.years).sort();
      if (!window.confirm(`Restore ${restoredYears.join(', ')}? This replaces saved entries for the years in the backup.`)) return;
      const snapshot = await updateBoards(boards ? current => ({
        ...current, years: { ...current.years, ...restored.years },
      }) : restored);
      setBoards(snapshot);
      showYear(year && restored.years[year] ? year : restoredYears[restoredYears.length - 1]);
      setMessage('Backup restored.');
    } catch {
      setError('The backup is valid, but the browser could not save it. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function copyShareLink() {
    try {
      await navigator.clipboard.writeText(shareAddress());
      setShareFeedback('Link copied.');
    } catch {
      setShareFeedback('Select the address to copy it manually.');
    }
  }

  function changeProgress(id: number, amount: number | 'complete') {
    void save(current => ({
      ...current,
      progressItems: current.progressItems.map(item => {
        if (item.id !== id) return item;
        const progress = amount === 'complete' ? 100 : Math.max(0, Math.min(100, item.progress + amount));
        return {
          ...item, progress,
          status: progress === 100 ? 'completed' : progress === 0 ? 'not-started' : 'in-progress',
          lastUpdated: new Date().toLocaleDateString(),
        };
      }),
    }));
  }

  const visibleGoals = board?.visionGoals.filter(goal => !filter || goal.category === filter) ?? [];
  const completed = board?.progressItems.filter(item => item.progress === 100).length ?? 0;
  const average = board?.progressItems.length
    ? Math.round(board.progressItems.reduce((total, item) => total + item.progress, 0) / board.progressItems.length)
    : 0;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><span aria-hidden="true">✦</span> Vision Board</div>
        <div className="backup-actions">
          <button type="button" className="quiet-button" onClick={() => {
            setShareFeedback('');
            shareDialog.current?.showModal();
          }}>Share link</button>
          <button type="button" className="quiet-button" disabled={busy || (!board && !error)} onClick={() => backupInput.current?.click()}>Restore</button>
          <button type="button" className="outline-button" disabled={!board || busy} onClick={() => void exportBoard()}>
            <span aria-hidden="true">↓</span> Download backup
          </button>
          <input ref={backupInput} type="file" accept=".json,application/json" onChange={importBoard} hidden />
        </div>
      </header>

      <dialog ref={shareDialog} className="panel share-dialog" aria-labelledby="share-heading">
        <h2 id="share-heading">Share Vision Board</h2>
        <p>Anyone with this link can open the app and create their own board.</p>
        <input aria-label="Public app link" value={shareAddress()} readOnly onFocus={event => event.currentTarget.select()} />
        <p role="status" hidden={!shareFeedback}>{shareFeedback}</p>
        <form method="dialog">
          <button type="button" className="primary-button" onClick={() => void copyShareLink()}>Copy link</button>
          <button className="outline-button">Close</button>
        </form>
      </dialog>

      <main>
        <header className="hero">
          <div className="hero-copy">
            <p className="eyebrow">{year ? `My ${year} Vision` : 'My vision board'}</p>
            <h1>A year of <em>growth.</em></h1>
            <p>Set your goals, reflect on your days, and track your progress.</p>
          </div>
        </header>

        {board && (
          <div className="year-bar">
            <div className="year-options" role="group" aria-label="Board year">
              <span aria-hidden="true">Board year</span>
              {years.map(value => (
                <button key={value} type="button" className="outline-button year-button" aria-pressed={value === year}
                  disabled={busy} onClick={() => showYear(value)}>{value}</button>
              ))}
            </div>
            {addingYear ? (
              <form className="year-form" onSubmit={event => void addYear(event)}>
                <input name="year" aria-label="New board year" inputMode="numeric" pattern="[1-9][0-9]{3}"
                  maxLength={4} required defaultValue={String(Math.min(9999, Number(years.at(-1)) + 1))}
                  disabled={busy} autoFocus />
                <button className="primary-button" disabled={busy}>Create board</button>
                <button type="button" className="quiet-button" disabled={busy} onClick={() => setAddingYear(false)}>Cancel</button>
              </form>
            ) : (
              <button type="button" className="outline-button" disabled={busy} onClick={() => setAddingYear(true)}>＋ Add year</button>
            )}
          </div>
        )}

        <div className="overview" aria-label="Board overview">
          <div><strong>{board?.visionGoals.length ?? '–'}</strong><span>Vision goals</span></div>
          <div><strong>{board?.journalEntries.length ?? '–'}</strong><span>Journal entries</span></div>
          <div><strong>{board?.exercises.length ?? '–'}</strong><span>Workouts logged</span></div>
          <div><strong>{board ? completed : '–'}</strong><span>Milestones completed</span></div>
        </div>

        <div className="workspace-bar">
          <nav className="tabs" aria-label="Board sections">
            {tabs.map(item => (
              <button key={item.id} type="button" aria-current={tab === item.id ? 'page' : undefined} onClick={() => setTab(item.id)}>
                <span aria-hidden="true">{item.icon}</span> {item.label}
              </button>
            ))}
          </nav>
          <span className="save-state">{busy ? 'Saving…' : board && !error ? 'Saved on this device' : ''}</span>
        </div>

        {error && <p className="feedback error" role="alert">{error}</p>}
        {message && <p className="feedback" role="status">{message}</p>}
        {!board && (
          <div className="panel loading">
            {error ? <button type="button" className="primary-button" disabled={busy} onClick={() => {
              setError('');
              setLoadAttempt(attempt => attempt + 1);
            }}>Retry</button> : <p role="status">Opening your board…</p>}
          </div>
        )}

        {board && (
          <fieldset key={year} className="board-fields" disabled={busy}>
            <section className="work-grid" hidden={tab !== 'vision'} aria-label="Vision board">
              <div className="collection">
                <div className="section-heading">
                  <div><h2>Your {year} vision board</h2><p>Make space for the things you want to achieve.</p></div>
                  {board.visionGoals.length > 0 && (
                    <select aria-label="Filter by category" value={filter} onChange={event => setFilter(event.target.value)}>
                      <option value="">All categories</option>
                      {Object.entries(categories).map(([value, category]) => <option key={value} value={value}>{category.label}</option>)}
                    </select>
                  )}
                </div>
                {visibleGoals.length ? <div className="card-grid">
                  {visibleGoals.map(goal => (
                    <article className="panel goal-card" key={goal.id}>
                      <div className="goal-image">
                        <img key={goal.imageUrl} src={goal.imageUrl} alt="" loading="lazy" onError={event => {
                          const image = event.currentTarget;
                          const fallback = categoryPhoto(goal.category);
                          if (image.src === fallback) image.hidden = true;
                          else image.src = fallback;
                        }} />
                        <span className="tag">{categories[goal.category]?.label ?? goal.category}</span>
                        <DeleteButton name={goal.title} onClick={() => void save(current => ({
                          ...current, visionGoals: current.visionGoals.filter(item => item.id !== goal.id),
                        }))} />
                      </div>
                      <div className="card-content">
                        <h3>{goal.title}</h3>
                        {goal.description && <p>{goal.description}</p>}
                        <div className="goal-actions">
                          <label className="photo-action">
                            Change photo
                            <input type="file" aria-label={`Change photo for ${goal.title}`} accept={imageAccept}
                              onChange={event => void changeGoalPhoto(goal.id, event)} />
                          </label>
                          {years.length > 1 && (
                            <select aria-label={`Move ${goal.title} to another year`} value=""
                              onChange={event => void moveGoal(goal.id, event.target.value)}>
                              <option value="" disabled>Move to year…</option>
                              {years.filter(value => value !== year).map(value => <option key={value}>{value}</option>)}
                            </select>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                </div> : filter && board.visionGoals.length ? (
                  <Empty title="No goals in this category">Choose another category to see more of your board.</Empty>
                ) : (
                  <div className="empty empty-board">
                    <span aria-hidden="true">✧</span>
                    <h3>Start with one goal</h3>
                    <p>Give it a name and choose a photo that reminds you why it matters.</p>
                    <button type="button" className="outline-button" onClick={() => goalTitle.current?.focus()}>Add your first goal <span aria-hidden="true">↗</span></button>
                  </div>
                )}
              </div>

              <form className="panel entry-form" onSubmit={event => void submit(event, 'vision')}>
                <h2>Add a goal for {year}</h2>
                <label>Goal title<input ref={goalTitle} name="title" required placeholder="e.g. Run my first marathon" /></label>
                <label>Category<select name="category" required defaultValue="">
                  <option value="" disabled>Choose a category</option>
                  {Object.entries(categories).map(([value, category]) => <option key={value} value={value}>{category.label}</option>)}
                </select></label>
                <label>Description <small>Optional</small><textarea name="description" rows={3} placeholder="What would achieving this look like?" /></label>
                <label>Upload photo <small>Optional · up to 8 MB</small><input name="photo" type="file" accept={imageAccept} /></label>
                <details className="image-link">
                  <summary>Use an image link</summary>
                  <label>Image URL<input name="imageUrl" inputMode="url" placeholder="https://…" /></label>
                </details>
                <button className="primary-button" type="submit">＋ Add to {year} board</button>
              </form>
            </section>

            <section className="work-grid" hidden={tab !== 'journal'} aria-label="Journal">
              <div className="collection">
                <div className="section-heading"><div><h2>Your {year} journal</h2><p>Reflect on what went well and what you want to do next.</p></div></div>
                {board.journalEntries.length ? <div className="card-grid">
                  {board.journalEntries.map(entry => (
                    <article key={entry.id} className="panel card-content record">
                      <DeleteButton name={entry.title} onClick={() => void save(current => ({
                        ...current, journalEntries: current.journalEntries.filter(item => item.id !== entry.id),
                      }))} />
                      <p className="metadata">{entry.date}{entry.mood && ` · ${entry.mood}`}</p>
                      <h3>{entry.title}</h3>
                      <p>{entry.content}</p>
                      {entry.winsList.length > 0 && <div className="note"><strong>Wins</strong><ul>{entry.winsList.map((win, index) => <li key={index}>{win}</li>)}</ul></div>}
                      {entry.challenges && <div className="note"><strong>Challenges</strong><p>{entry.challenges}</p></div>}
                      {entry.tomorrow && <div className="note"><strong>Tomorrow</strong><p>{entry.tomorrow}</p></div>}
                    </article>
                  ))}
                </div> : <Empty title="No journal entries yet">Write a few lines about today to start your journal.</Empty>}
              </div>
              <form className="panel entry-form" onSubmit={event => void submit(event, 'journal')}>
                <h2>New entry</h2>
                <label>Entry title<input name="title" required /></label>
                <label>Mood <small>Optional</small><select name="mood">
                  <option value="">How are you feeling?</option>
                  {moods.map(mood => <option key={mood} value={mood.toLowerCase()}>{mood}</option>)}
                </select></label>
                <label>Reflection<textarea name="content" required rows={4} /></label>
                <label>Wins <small>One per line</small><textarea name="wins" rows={2} /></label>
                <label>Challenges<textarea name="challenges" rows={2} /></label>
                <label>Plans for tomorrow<textarea name="tomorrow" rows={2} /></label>
                <button className="primary-button" type="submit">Save entry</button>
              </form>
            </section>

            <section className="work-grid" hidden={tab !== 'exercise'} aria-label="Exercise">
              <div className="collection">
                <div className="section-heading"><div><h2>{year} exercise log</h2><p>Keep a record of how you moved.</p></div></div>
                {board.exercises.length ? <div className="card-grid">
                  {board.exercises.map(exercise => (
                    <article key={exercise.id} className="panel card-content record">
                      <DeleteButton name={exercise.type + ' workout'} onClick={() => void save(current => ({
                        ...current, exercises: current.exercises.filter(item => item.id !== exercise.id),
                      }))} />
                      <p className="metadata">{exercise.date}</p>
                      <h3 className="capitalize">{exercise.type}</h3>
                      <p>{exercise.duration}{exercise.calories && ` · ${exercise.calories} cal`}</p>
                      {exercise.notes && <div className="note"><p>{exercise.notes}</p></div>}
                    </article>
                  ))}
                </div> : <Empty title="No workouts logged yet">Add a workout to start tracking your activity.</Empty>}
              </div>
              <form className="panel entry-form" onSubmit={event => void submit(event, 'exercise')}>
                <h2>Log a workout</h2>
                <label>Exercise type<select name="type" required defaultValue="">
                  <option value="" disabled>Choose an exercise</option>
                  {workouts.map(workout => <option key={workout} value={workout.toLowerCase()}>{workout}</option>)}
                </select></label>
                <label>Duration<input name="duration" required placeholder="e.g. 45 mins" /></label>
                <label>Calories burned <small>Optional</small><input name="calories" inputMode="numeric" /></label>
                <label>Notes <small>Optional</small><textarea name="notes" rows={3} /></label>
                <button className="primary-button" type="submit">Log workout</button>
              </form>
            </section>

            <section hidden={tab !== 'progress'} aria-label="Progress">
              <div className="section-heading">
                <div><h2>{year} goal progress</h2><p>{completed} completed · {board.progressItems.filter(item => item.status === 'in-progress').length} in progress · {average}% average</p></div>
              </div>
              <div className="card-grid progress-grid">
                {board.progressItems.map(item => (
                  <article className="panel card-content progress-card" key={item.id}>
                    <div className="progress-heading"><span className="tag">{labels[item.status] ?? item.status}</span><strong>{item.progress}%</strong></div>
                    <h3>{item.goal}</h3>
                    <progress value={item.progress} max={100} aria-label={item.goal} />
                    <p className="metadata">Updated {item.lastUpdated}</p>
                    <div className="progress-actions">
                      <button type="button" className="outline-button" disabled={item.progress === 0} onClick={() => changeProgress(item.id, -10)}>−10%</button>
                      <button type="button" className="outline-button" disabled={item.progress === 100} onClick={() => changeProgress(item.id, 10)}>+10%</button>
                      <button type="button" className="outline-button" disabled={item.progress === 100} onClick={() => changeProgress(item.id, 'complete')}>Complete</button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          </fieldset>
        )}
      </main>
    </div>
  );
}
