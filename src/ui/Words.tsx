import { useState } from 'preact/hooks';
import { normalize, stripPl } from '../logic/answer';
import { acceptUserAnswer, blockAnswer, emptyCorrection, removeFromCorrection } from '../logic/session';
import { isDifficult } from '../logic/srs';
import type { Lang, Word } from '../logic/types';
import { Header, useApp, useT } from './App';
import { formatDay } from './i18n';
import { StarButton, WordDetails } from './Learn';

const searchKey = (s: string) => stripPl(normalize(s));

/** Wortliste eines Moduls mit Suche und Filter. */
export function WordList({ moduleId }: { moduleId: string }) {
  const { data, modules, go } = useApp();
  const t = useT();
  const mod = modules.find((m) => m.id === moduleId)!;
  const [query, setQuery] = useState('');
  const [onlyDifficult, setOnlyDifficult] = useState(false);
  const q = searchKey(query);
  const list = mod.words.filter(
    (w) => (!q || searchKey(`${w.de} ${w.pl}`).includes(q)) && (!onlyDifficult || isDifficult(data.progress[w.id])),
  );

  return (
    <main>
      <Header title={t.wl.title} back={{ name: 'module', moduleId }} />
      <input
        class="search"
        type="search"
        data-testid="search"
        placeholder={t.wl.search}
        value={query}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        onInput={(e) => setQuery(e.currentTarget.value)}
      />
      <label class="check">
        <input type="checkbox" checked={onlyDifficult} onChange={(e) => setOnlyDifficult(e.currentTarget.checked)} />
        {t.wl.onlyDifficult}
      </label>
      <p class="muted" data-testid="word-count">
        {t.words(list.length)}
      </p>
      <ul class="word-list">
        {list.slice(0, 200).map((w) => {
          const p = data.progress[w.id];
          return (
            <li key={w.id} data-testid="word-row">
              <button class="word-row" onClick={() => go({ name: 'word', moduleId, wordId: w.id })}>
                <span class="word-de">{w.acceptDe[0]}</span>
                <span class="muted word-pl">{w.acceptPl.join(', ')}</span>
                <span class="muted box">
                  {isDifficult(p) ? '★ ' : ''}
                  {p?.lastSeen ? t.wl.box(p.box) : t.wl.fresh}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {list.length > 200 && <p class="muted">{t.wl.more}</p>}
    </main>
  );
}

function AnswerEditor({ word, lang }: { word: Word; lang: Lang }) {
  const { data, updateCorrection } = useApp();
  const t = useT();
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
      <h2>{t.wl.answersIn[lang]}</h2>
      <ul class="answers">
        {base.map((a) => (
          <li key={a} class={isBlocked(a) ? 'blocked' : ''}>
            <span>{a}</span>
            {isBlocked(a) ? (
              <button class="link" onClick={() => updateCorrection(removeFromCorrection(c, blockField, a))}>
                {t.wl.unblock}
              </button>
            ) : (
              <button class="link" onClick={() => updateCorrection(blockAnswer(c, lang, a))}>
                {t.wl.block}
              </button>
            )}
          </li>
        ))}
        {added.map((a) => (
          <li key={`add-${a}`} data-testid="added-answer">
            <span>
              {a} <small class="muted">{t.wl.own}</small>
            </span>
            <button class="link" onClick={() => updateCorrection(removeFromCorrection(c, addField, a))}>
              {t.wl.remove}
            </button>
          </li>
        ))}
        {extraBlocked.map((a) => (
          <li key={`block-${a}`} class="blocked" data-testid="blocked-answer">
            <span>
              {a} <small class="muted">{t.wl.blocked}</small>
            </span>
            <button class="link" onClick={() => updateCorrection(removeFromCorrection(c, blockField, a))}>
              {t.wl.liftBlock}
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
          placeholder={t.wl.addPlaceholder}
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
  const t = useT();
  const word = modules.find((m) => m.id === moduleId)!.words.find((w) => w.id === wordId)!;
  const p = data.progress[word.id];
  return (
    <main>
      <Header title={t.wl.nr(word.nr)} back={{ name: 'words', moduleId }} />
      <div class="row between">
        <span class="muted" data-testid="word-progress">
          {p?.lastSeen ? t.wl.progress(p.box, p.correct, p.wrong, formatDay(p.due, data.settings.uiLang)) : t.wl.notPractised}
        </span>
        <StarButton word={word} />
      </div>
      <WordDetails word={word} />
      <AnswerEditor word={word} lang="de" />
      <AnswerEditor word={word} lang="pl" />
    </main>
  );
}
