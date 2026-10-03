import { useState } from 'preact/hooks';
import { acceptedAnswers, checkAnswer, type CheckResult } from '../logic/answer';
import { acceptUserAnswer, blockAnswer, buildTest, emptyCorrection, filterWords, scorePercent, type Card } from '../logic/session';
import { applyResult, newProgress, today } from '../logic/srs';
import { recordTest } from '../logic/storage';
import type { Progress } from '../logic/types';
import { Header, useApp, useT } from './App';
import { AnswerInput, promptText } from './Learn';

/** Höchstzahl Fragen, wenn sehr viele Wörter ausgewählt sind. */
export const MAX_TEST_SIZE = 50;

interface TestAnswer {
  card: Card;
  input: string;
  result: CheckResult;
  prev: Progress;
  counted: boolean;
  corrected: boolean;
}

export function Test({ moduleId, letters, onlyDifficult }: { moduleId: string; letters: string[]; onlyDifficult: boolean }) {
  const { data, modules, updateProgress, updateCorrection, updateStats, go } = useApp();
  const t = useT();
  const { settings } = data;
  const mod = modules.find((m) => m.id === moduleId)!;
  const [day] = useState(today);
  const [cards] = useState<Card[]>(() =>
    buildTest(filterWords(mod.words, data.progress, { letters, onlyDifficult }, day), settings.direction, Math.random, MAX_TEST_SIZE),
  );
  const [answers, setAnswers] = useState<TestAnswer[]>([]);
  const [resultIndex, setResultIndex] = useState<number | null>(null);
  const back = { name: 'module' as const, moduleId };
  const correctCount = answers.filter((a) => a.counted).length;

  if (!cards.length) {
    return (
      <main>
        <Header title={t.test.title} back={back} />
        <p>{t.learn.empty}</p>
      </main>
    );
  }

  const saveScore = (list: TestAnswer[]) => {
    const correct = list.filter((a) => a.counted).length;
    if (resultIndex === null) {
      setResultIndex(data.stats.testResults.length);
      updateStats((s) => recordTest(s, { date: day, moduleId, letters, total: list.length, correct }));
    } else {
      updateStats((s) => ({ ...s, testResults: s.testResults.map((r, i) => (i === resultIndex ? { ...r, correct } : r)) }));
    }
  };

  const submit = (input: string) => {
    const card = cards[answers.length];
    const { word } = card;
    const result = checkAnswer(input, word, card.answer, {
      mode: 'test',
      articleRequired: settings.articleRequired,
      diacriticsLenientInTest: settings.diacriticsLenientInTest,
      correction: data.corrections[word.id],
    });
    const prev = data.progress[word.id] ?? newProgress(word.id, day);
    updateProgress(applyResult(prev, result.countsAsCorrect, day));
    const list = [...answers, { card, input, result, prev, counted: result.countsAsCorrect, corrected: false }];
    setAnswers(list);
    if (list.length === cards.length) saveScore(list);
  };

  /** Wertung einer Testantwort umdrehen und als Korrektur speichern. */
  const flip = (i: number) => {
    const a = answers[i];
    const counted = !a.counted;
    const c = data.corrections[a.card.word.id] ?? emptyCorrection(a.card.word.id);
    updateCorrection(counted ? acceptUserAnswer(c, a.card.answer, a.input) : blockAnswer(c, a.card.answer, a.input));
    updateProgress(applyResult(a.prev, counted, day));
    const list = answers.map((x, j) => (j === i ? { ...x, counted, corrected: true } : x));
    setAnswers(list);
    saveScore(list);
  };

  if (answers.length < cards.length) {
    const card = cards[answers.length];
    return (
      <main>
        <Header title={t.test.titleN(answers.length + 1, cards.length)} back={back} />
        <div class="progress-line">
          <span style={{ width: `${(answers.length / cards.length) * 100}%` }} />
        </div>
        <section class="card prompt" data-testid="prompt" data-word-id={card.word.id} data-ask={card.ask} data-answer={card.answer}>
          <small class="muted">{t.translateInto[card.answer]}</small>
          <p class="prompt-text" data-testid="prompt-text">
            {promptText(card.word, card.ask)}
          </p>
        </section>
        <AnswerInput key={answers.length} lang={card.answer} onSubmit={submit} />
      </main>
    );
  }

  const percent = scorePercent(correctCount, answers.length);
  const ordered = answers.map((a, i) => ({ a, i })).sort((x, y) => Number(x.a.result.countsAsCorrect) - Number(y.a.result.countsAsCorrect)); // stabil, auch nach Korrektur

  return (
    <main>
      <Header title={t.test.result} back={back} />
      <div class="summary" data-testid="test-result">
        <p class={`big ${percent >= 80 ? 'good-text' : percent >= 50 ? 'almost-text' : 'bad-text'}`} data-testid="test-percent">
          {percent} %
        </p>
        <p>
          {t.test.ofCorrect(correctCount, answers.length)}
        </p>
      </div>
      <h2>{t.test.answers}</h2>
      <ul class="result-list">
        {ordered.map(({ a, i }) => (
          <li key={i} class={a.counted ? 'correct' : 'wrong'} data-testid="result-item" data-verdict={a.counted ? 'correct' : 'wrong'}>
            <div class="row between">
              <b>{promptText(a.card.word, a.card.ask)}</b>
              <span aria-label={a.counted ? t.test.right : t.test.wrong}>{a.counted ? '✓' : '✗'}</span>
            </div>
            <p>
              {t.learn.yourAnswer} {a.input}
              {!a.corrected && a.result.hint && <span class="muted"> ({t.hint[a.result.hint]})</span>}
            </p>
            {!a.counted && (
              <p>
                {t.learn.correctIs} <b>{acceptedAnswers(a.card.word, a.card.answer, data.corrections[a.card.word.id]).join(' / ')}</b>
              </p>
            )}
            {a.corrected ? (
              <p class="muted">{t.test.corrected}</p>
            ) : (
              <button class="link" data-testid="flip-result" onClick={() => flip(i)}>
                {a.counted ? t.learn.markWrong : t.learn.markRight}
              </button>
            )}
          </li>
        ))}
      </ul>
      <div class="actions">
        <button class="primary" data-testid="test-again" onClick={() => go({ name: 'test', moduleId, letters, onlyDifficult })}>
          {t.test.repeat}
        </button>
        <button data-testid="to-module" onClick={() => go(back)}>
          {t.learn.toOverview}
        </button>
      </div>
    </main>
  );
}
