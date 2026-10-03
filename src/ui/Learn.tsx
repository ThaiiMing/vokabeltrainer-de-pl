import { useEffect, useRef, useState } from 'preact/hooks';
import { acceptedAnswers, checkAnswer, type CheckResult } from '../logic/answer';
import { acceptUserAnswer, blockAnswer, buildLearnQueue, emptyCorrection, filterWords, requeue, type Card } from '../logic/session';
import { applyResult, isDifficult, newProgress, today, toggleDifficult } from '../logic/srs';
import type { Lang, Progress, Word } from '../logic/types';
import { Header, useApp, useT } from './App';
import type { Strings } from './i18n';

const CHARS: Record<Lang, string[]> = { de: ['ä', 'ö', 'ü', 'ß', 'Ä', 'Ö', 'Ü'], pl: ['ą', 'ć', 'ę', 'ł', 'ń', 'ó', 'ś', 'ź', 'ż'] };

/** Was auf der Vorderseite gezeigt wird. Polnisch ohne Klammer-Hinweise (die enthalten oft das deutsche Wort). */
export const promptText = (w: Word, lang: Lang) => (lang === 'de' ? w.de : w.acceptPl.join(', '));

/** Vorlesen über die eingebaute Sprachausgabe (offline, iOS-Stimmen). */
export function speak(w: Word, lang: Lang) {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return; // Gerät ohne Sprachausgabe
  synth.cancel();
  const u = new SpeechSynthesisUtterance(lang === 'de' ? w.acceptDe[0] : w.acceptPl.join(', '));
  u.lang = lang === 'de' ? 'de-DE' : 'pl-PL';
  u.rate = 0.9;
  synth.speak(u);
}

export function SpeakButton({ word, lang }: { word: Word; lang: Lang }) {
  const t = useT();
  return (
    <button class="speak" type="button" aria-label={t.learn.speak(t.langName[lang])} data-testid={`speak-${lang}`} onClick={() => speak(word, lang)}>
      {'\u{1F50A}︎'}
    </button>
  );
}

/** Deutscher Eintrag mit farbigem Artikel, Genitiv, Plural, Formen und polnischem Original. */
/** Plural-Angabe übersetzen ("kein Plural"/"nur Plural" stammen aus der deutschen Vorlage). */
const pluralText = (p: string, t: Strings) => (p === 'kein Plural' ? t.details.noPlural : p === 'nur Plural' ? t.details.onlyPlural : p);

export function WordDetails({ word }: { word: Word }) {
  const t = useT();
  const m = /^(der|die|das)(\/(der|die|das))? (.*)$/.exec(word.de);
  return (
    <div class="details" data-testid="details">
      <p class="de">
        <SpeakButton word={word} lang="de" />
        {m ? (
          <>
            <span class={`art art-${m[1]}`}>{m[1] + (m[2] ?? '')}</span> {m[4]}
          </>
        ) : (
          word.de
        )}
      </p>
      {(word.genitive || word.plural) && (
        <p class="muted">
          {word.genitive && (
            <>
              {t.details.genitive}: {word.genitive}
            </>
          )}
          {word.genitive && word.plural && ' · '}
          {word.plural && (
            <>
              {t.details.plural}: {pluralText(word.plural, t)}
            </>
          )}
        </p>
      )}
      {word.forms && <p class="muted">{word.forms.join(' · ')}</p>}
      <p class="pl">
        <SpeakButton word={word} lang="pl" />
        {word.pl}
      </p>
    </div>
  );
}

function CharBar({ lang, onChar }: { lang: Lang; onChar(c: string): void }) {
  return (
    <div class="charbar" data-testid="charbar">
      {CHARS[lang].map((c) => (
        <button key={c} type="button" onPointerDown={(e) => e.preventDefault()} onClick={() => onChar(c)}>
          {c}
        </button>
      ))}
    </div>
  );
}

export function StarButton({ word }: { word: Word }) {
  const { data, updateProgress } = useApp();
  const t = useT();
  const p = data.progress[word.id];
  const on = isDifficult(p);
  return (
    <button
      class={`star${on ? ' on' : ''}`}
      aria-pressed={on}
      aria-label={on ? t.learn.starOff : t.learn.starOn}
      data-testid="star"
      onClick={() => updateProgress(toggleDifficult(p ?? newProgress(word.id, today())))}
    >
      {on ? '★' : '☆'}
    </button>
  );
}

/** Eingabefeld mit Zeichenleiste; übergibt den Text beim Absenden. */
export function AnswerInput({ lang, onSubmit, disabled }: { lang: Lang; onSubmit(v: string): void; disabled?: boolean }) {
  const t = useT();
  const [value, setValue] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  const insert = (c: string) => {
    const el = ref.current!;
    const start = el.selectionStart ?? value.length, end = el.selectionEnd ?? value.length;
    setValue(value.slice(0, start) + c + value.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + c.length, start + c.length);
    });
  };
  return (
    <form
      class="answer"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) onSubmit(value);
      }}
    >
      <input
        ref={ref}
        data-testid="answer-input"
        lang={lang}
        value={value}
        disabled={disabled}
        placeholder={t.answerIn[lang]}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellcheck={false}
        autoFocus
        onInput={(e) => setValue(e.currentTarget.value)}
      />
      <CharBar lang={lang} onChar={insert} />
      <button class="primary" data-testid="check" disabled={disabled || !value.trim()}>
        {t.learn.check}
      </button>
    </form>
  );
}

export function Feedback({ result, input, card }: { result: CheckResult; input: string; card: Card }) {
  const { data } = useApp();
  const t = useT();
  return (
    <div class={`feedback ${result.verdict}`} data-testid="feedback" data-verdict={result.verdict}>
      <p class="verdict" data-testid="verdict">
        {t.verdict[result.verdict]}
        {result.hint && <span class="hint"> – {t.hint[result.hint]}</span>}
      </p>
      <p>
        {t.learn.yourAnswer} <b>{input}</b>
      </p>
      <p>
        {t.learn.correctIs} <b data-testid="expected">{acceptedAnswers(card.word, card.answer, data.corrections[card.word.id]).join(' / ')}</b>
      </p>
    </div>
  );
}

interface Answered {
  input?: string;
  result?: CheckResult;
  counted: boolean;
  prev: Progress;
  corrected: boolean;
}

export function Learn({ moduleId, letters, onlyDifficult, onlyDue }: { moduleId: string; letters: string[]; onlyDifficult: boolean; onlyDue: boolean }) {
  const { data, modules, updateProgress, updateCorrection, go } = useApp();
  const t = useT();
  const { settings } = data;
  const mod = modules.find((m) => m.id === moduleId)!;
  const [day] = useState(today);
  const [queue, setQueue] = useState<Card[]>(() =>
    buildLearnQueue(filterWords(mod.words, data.progress, { letters, onlyDifficult, onlyDue }, day), data.progress, settings.sessionSize, settings.direction, day, Math.random),
  );
  const [index, setIndex] = useState(0);
  const [answered, setAnswered] = useState<Answered | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [tally, setTally] = useState({ right: 0, total: 0 });
  const back = { name: 'module' as const, moduleId };

  const current = queue[index];
  useEffect(() => {
    if (settings.audioAuto && current) speak(current.word, current.ask);
  }, [index]);

  if (!queue.length) {
    return (
      <main>
        <Header title={t.learn.title} back={back} />
        <p>{t.learn.empty}</p>
      </main>
    );
  }

  if (index >= queue.length) {
    return (
      <main>
        <Header title={t.learn.done} back={back} />
        <div class="summary" data-testid="summary">
          <p class="big">
            {t.learn.knownOf(tally.right, tally.total)}
          </p>
          <div class="actions">
            <button class="primary" data-testid="again" onClick={() => go({ name: 'learn', moduleId, letters, onlyDifficult, onlyDue: false })}>
              {t.learn.again}
            </button>
            <button data-testid="to-module" onClick={() => go(back)}>
              {t.learn.toOverview}
            </button>
          </div>
        </div>
      </main>
    );
  }

  const card = queue[index];
  const { word } = card;

  const record = (counted: boolean, input?: string, result?: CheckResult) => {
    const prev = data.progress[word.id] ?? newProgress(word.id, day);
    updateProgress(applyResult(prev, counted, day));
    setAnswered({ input, result, counted, prev, corrected: false });
    setTally((x) => ({ right: x.right + (counted ? 1 : 0), total: x.total + 1 }));
  };

  const submit = (input: string) => {
    const result = checkAnswer(input, word, card.answer, {
      mode: 'learn',
      articleRequired: settings.articleRequired,
      diacriticsLenientInTest: settings.diacriticsLenientInTest,
      correction: data.corrections[word.id],
    });
    record(result.countsAsCorrect, input, result);
  };

  /** Fehlbewertung korrigieren: Wertung umdrehen und (bei geschriebener Antwort) für die Zukunft merken. */
  const flipVerdict = () => {
    if (!answered) return;
    const counted = !answered.counted;
    if (answered.input !== undefined) {
      const c = data.corrections[word.id] ?? emptyCorrection(word.id);
      updateCorrection(counted ? acceptUserAnswer(c, card.answer, answered.input) : blockAnswer(c, card.answer, answered.input));
    }
    updateProgress(applyResult(answered.prev, counted, day));
    setTally((x) => ({ ...x, right: x.right + (counted ? 1 : -1) }));
    setAnswered({ ...answered, counted, corrected: true });
  };

  const next = () => {
    if (answered && !answered.counted) setQueue(requeue(queue, index));
    setAnswered(null);
    setFlipped(false);
    setIndex(index + 1);
  };

  const writeMode = settings.learnMode === 'write';

  return (
    <main>
      <Header title={t.learn.titleN(index + 1, queue.length)} back={back} />
      <div class="progress-line">
        <span style={{ width: `${(index / queue.length) * 100}%` }} />
      </div>
      <section class="card prompt" data-testid="prompt" data-word-id={word.id} data-ask={card.ask} data-answer={card.answer}>
        <div class="row between">
          <small class="muted">
            {t.langName[card.ask]} → {t.langName[card.answer]}
          </small>
          <span class="row">
            <SpeakButton word={word} lang={card.ask} />
            <StarButton word={word} />
          </span>
        </div>
        <p class="prompt-text" data-testid="prompt-text">
          {promptText(word, card.ask)}
        </p>
      </section>

      {writeMode && !answered && <AnswerInput key={index} lang={card.answer} onSubmit={submit} />}

      {!writeMode && !answered && !flipped && (
        <button class="primary" data-testid="flip" onClick={() => setFlipped(true)}>
          {t.learn.flip}
        </button>
      )}
      {!writeMode && !answered && flipped && (
        <>
          <WordDetails word={word} />
          <div class="actions two">
            <button class="bad" data-testid="unknown" onClick={() => record(false)}>
              {t.learn.unknown}
            </button>
            <button class="good" data-testid="known" onClick={() => record(true)}>
              {t.learn.known}
            </button>
          </div>
        </>
      )}

      {answered && (
        <>
          {answered.result && answered.input !== undefined ? (
            <Feedback
              result={answered.corrected ? { ...answered.result, verdict: answered.counted ? 'correct' : 'wrong', hint: undefined } : answered.result}
              input={answered.input}
              card={card}
            />
          ) : (
            <p class={`verdict ${answered.counted ? 'correct' : 'wrong'}`} data-testid="verdict">
              {answered.counted ? t.learn.known : t.learn.unknown}
            </p>
          )}
          {answered.corrected && <p class="muted" data-testid="corrected">
              {t.learn.corrected}
            </p>}
          <WordDetails word={word} />
          <div class="actions">
            {!answered.corrected && (
              <button class="link" data-testid="correct-verdict" onClick={flipVerdict}>
                {answered.counted ? t.learn.markWrong : answered.input !== undefined ? t.learn.markRight : t.learn.markKnown}
              </button>
            )}
            <button class="primary" data-testid="next" autoFocus onClick={next}>
              {t.learn.next}
            </button>
          </div>
        </>
      )}
    </main>
  );
}
