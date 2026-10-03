import { useState } from 'preact/hooks';
import { normalize, stripPl } from '../logic/answer';
import { acceptUserAnswer, blockAnswer, emptyCorrection, removeFromCorrection } from '../logic/session';
import { isDifficult } from '../logic/srs';
import type { Lang, Word } from '../logic/types';
import { Header, useApp } from './App';
import { StarButton, WordDetails } from './Learn';

const searchKey = (s: string) => stripPl(normalize(s));

/** Wortliste eines Moduls mit Suche und Filter. */
export function WordList({ moduleId }: { moduleId: string }) {
  const { data, modules, go } = useApp();
  const mod = modules.find((m) => m.id === moduleId)!;
  const [query, setQuery] = useState('');
  const [onlyDifficult, setOnlyDifficult] = useState(false);
  const q = searchKey(query);
  const list = mod.words.filter(
    (w) => (!q || searchKey(`${w.de} ${w.pl}`).includes(q)) && (!onlyDifficult || isDifficult(data.progress[w.id])),
  );

  return (
    <main>
      <Header title="Wortliste" back={{ name: 'module', moduleId }} />
      <input
        class="search"
        type="search"
        data-testid="search"
        placeholder="Suchen (Deutsch oder Polnisch)"
        value={query}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        onInput={(e) => setQuery(e.currentTarget.value)}
      />
      <label class="check">
        <input type="checkbox" checked={onlyDifficult} onChange={(e) => setOnlyDifficult(e.currentTarget.checked)} />
        Nur schwierige Wörter ★
      </label>
      <p class="muted" data-testid="word-count">
        {list.length} Wörter
      </p>
      <ul class="word-list">
        {list.slice(0, 200).map((w) => {
          const p = data.progress[w.id];
          return (
            <li key={w.id} data-testid="word-row">
              <button class="word-row" onClick={() => go({ name: 'word', moduleId, wordId: w.id })}>
                <span class="word-de">{w.acceptDe[0]}</span>
                <span class="muted word-pl">{w.acceptPl.join(', ')}</span>
                <span class="muted box" title="Lernfach">
                  {isDifficult(p) ? '★ ' : ''}
                  {p?.lastSeen ? `Fach ${p.box}` : 'neu'}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {list.length > 200 && <p class="muted">Weitere Wörter über die Suche finden.</p>}
    </main>
  );
}

function AnswerEditor({ word, lang }: { word: Word; lang: Lang }) {
  const { data, updateCorrection } = useApp();
  const [value, setValue] = useState('');
  const c = data.corrections[word.id] ?? emptyCorrection(word.id);
  const base = lang === 'de' ? word.acceptDe : word.acceptPl;
  const added = lang === 'de' ? c.addDe : c.addPl;
  const blocked = lang === 'de' ? c.blockDe : c.blockPl;
  const [addField, blockField] = lang === 'de' ? (['addDe', 'blockDe'] as const) : (['addPl', 'blockPl'] as const);
  const isBlocked = (a: string) => blocked.some((b) => normalize(b) === normalize(a));
  const extraBlocked = blocked.filter((b) => !base.some((a) => normalize(a) === normalize(b)));

  return (
    <section class="editor" data-testid={`editor-${lang}`}>
      <h2>Richtige Antworten auf {lang === 'de' ? 'Deutsch' : 'Polnisch'}</h2>
      <ul class="answers">
        {base.map((a) => (
          <li key={a} class={isBlocked(a) ? 'blocked' : ''}>
            <span>{a}</span>
            {isBlocked(a) ? (
              <button class="link" onClick={() => updateCorrection(removeFromCorrection(c, blockField, a))}>
                Wieder zulassen
              </button>
            ) : (
              <button class="link" onClick={() => updateCorrection(blockAnswer(c, lang, a))}>
                Nicht zulassen
              </button>
            )}
          </li>
        ))}
        {added.map((a) => (
          <li key={`add-${a}`} data-testid="added-answer">
            <span>
              {a} <small class="muted">(eigene)</small>
            </span>
            <button class="link" onClick={() => updateCorrection(removeFromCorrection(c, addField, a))}>
              Entfernen
            </button>
          </li>
        ))}
        {extraBlocked.map((a) => (
          <li key={`block-${a}`} class="blocked" data-testid="blocked-answer">
            <span>
              {a} <small class="muted">(gilt als falsch)</small>
            </span>
            <button class="link" onClick={() => updateCorrection(removeFromCorrection(c, blockField, a))}>
              Sperre aufheben
            </button>
          </li>
        ))}
      </ul>
      <form
        class="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!value.trim()) return;
          updateCorrection(acceptUserAnswer(c, lang, value));
          setValue('');
        }}
      >
        <input
          class="search"
          lang={lang}
          data-testid={`add-${lang}`}
          placeholder="Weitere Antwort zulassen"
          value={value}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          onInput={(e) => setValue(e.currentTarget.value)}
        />
        <button data-testid={`add-${lang}-submit`} disabled={!value.trim()}>
          +
        </button>
      </form>
    </section>
  );
}

/** Einzelnes Wort: Details, Lernstand, Antworten bearbeiten. */
export function WordEdit({ moduleId, wordId }: { moduleId: string; wordId: string }) {
  const { data, modules } = useApp();
  const word = modules.find((m) => m.id === moduleId)!.words.find((w) => w.id === wordId)!;
  const p = data.progress[word.id];
  return (
    <main>
      <Header title={`Nr. ${word.nr}`} back={{ name: 'words', moduleId }} />
      <div class="row between">
        <span class="muted" data-testid="word-progress">
          {p?.lastSeen ? `Fach ${p.box} · ${p.correct}× richtig · ${p.wrong}× falsch · nächste Abfrage ${p.due}` : 'Noch nicht geübt'}
        </span>
        <StarButton word={word} />
      </div>
      <WordDetails word={word} />
      <AnswerEditor word={word} lang="de" />
      <AnswerEditor word={word} lang="pl" />
    </main>
  );
}
