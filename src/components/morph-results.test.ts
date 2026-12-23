import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { MorphAnalysis } from '@/types/index';
import './morph-results';
import { MorphResults } from './morph-results';

function createElement(): MorphResults {
  const el = document.createElement('morph-results') as MorphResults;
  document.body.appendChild(el);
  return el;
}

function makeMorphAnalysis(overrides: Partial<MorphAnalysis> = {}): MorphAnalysis {
  return {
    form: 'λόγων',
    lemma: 'λόγος',
    headword: overrides.lemma ?? 'λόγος',
    partOfSpeech: 'noun',
    parsing: {
      case: 'genitive',
      number: 'plural',
      gender: 'masculine',
    },
    ...overrides,
  };
}

describe('morph-results', () => {
  let el: MorphResults;

  beforeEach(() => {
    document.body.innerHTML = '';
    el = createElement();
  });

  describe('rendering with single lemma', () => {
    it('renders a single lemma group', () => {
      el.analyses = [makeMorphAnalysis()];

      const shadow = el.shadowRoot!;
      const groups = shadow.querySelectorAll('.lemma-group');
      expect(groups.length).toBe(1);
    });

    it('displays the lemma text in the heading button', () => {
      el.analyses = [makeMorphAnalysis({ lemma: 'λόγος' })];

      const shadow = el.shadowRoot!;
      const button = shadow.querySelector('.lemma-button');
      expect(button).not.toBeNull();
      expect(button!.textContent!.trim()).toBe('λόγος');
    });

    it('sets lang="grc" on the lemma button', () => {
      el.analyses = [makeMorphAnalysis()];

      const shadow = el.shadowRoot!;
      const button = shadow.querySelector('.lemma-button');
      expect(button!.getAttribute('lang')).toBe('grc');
    });

    it('displays part of speech', () => {
      el.analyses = [makeMorphAnalysis({ partOfSpeech: 'noun' })];

      const shadow = el.shadowRoot!;
      const pos = shadow.querySelector('.part-of-speech');
      expect(pos).not.toBeNull();
      expect(pos!.textContent!.trim()).toBe('noun');
    });
  });

  describe('rendering with multiple lemmas (grouping)', () => {
    it('groups analyses by lemma', () => {
      el.analyses = [
        makeMorphAnalysis({ lemma: 'λόγος', partOfSpeech: 'noun', parsing: { case: 'genitive', number: 'plural', gender: 'masculine' } }),
        makeMorphAnalysis({ lemma: 'λέγω', partOfSpeech: 'verb', parsing: { tense: 'imperfect', mood: 'indicative', voice: 'active', person: '1st', number: 'singular' } }),
      ];

      const shadow = el.shadowRoot!;
      const groups = shadow.querySelectorAll('.lemma-group');
      expect(groups.length).toBe(2);
    });

    it('groups multiple parsings under the same lemma', () => {
      el.analyses = [
        makeMorphAnalysis({ lemma: 'λόγος', parsing: { case: 'genitive', number: 'plural', gender: 'masculine' } }),
        makeMorphAnalysis({ lemma: 'λόγος', parsing: { case: 'genitive', number: 'plural', gender: 'feminine' } }),
      ];

      const shadow = el.shadowRoot!;
      const groups = shadow.querySelectorAll('.lemma-group');
      expect(groups.length).toBe(1);

      const items = shadow.querySelectorAll('.analysis-item');
      expect(items.length).toBe(2);
    });

    it('renders lemma headings in order of first appearance', () => {
      el.analyses = [
        makeMorphAnalysis({ lemma: 'λόγος' }),
        makeMorphAnalysis({ lemma: 'λέγω' }),
        makeMorphAnalysis({ lemma: 'λόγος', parsing: { case: 'dative', number: 'singular', gender: 'masculine' } }),
      ];

      const shadow = el.shadowRoot!;
      const buttons = shadow.querySelectorAll('.lemma-button');
      expect(buttons.length).toBe(2);
      expect(buttons[0].textContent!.trim()).toBe('λόγος');
      expect(buttons[1].textContent!.trim()).toBe('λέγω');
    });
  });

  describe('grammatical breakdown display', () => {
    it('displays all non-null parsing fields', () => {
      el.analyses = [makeMorphAnalysis({
        partOfSpeech: 'verb',
        parsing: {
          tense: 'present',
          mood: 'indicative',
          voice: 'active',
          person: '1st',
          number: 'singular',
        },
      })];

      const shadow = el.shadowRoot!;
      const fields = shadow.querySelectorAll('.field');
      expect(fields.length).toBe(5);

      const labels = Array.from(shadow.querySelectorAll('.field-label')).map(l => l.textContent!.trim().toLowerCase());
      expect(labels).toContain('tense');
      expect(labels).toContain('mood');
      expect(labels).toContain('voice');
      expect(labels).toContain('person');
      expect(labels).toContain('number');
    });

    it('omits null/undefined parsing fields', () => {
      el.analyses = [makeMorphAnalysis({
        partOfSpeech: 'noun',
        parsing: {
          case: 'nominative',
          number: 'singular',
          gender: 'masculine',
        },
      })];

      const shadow = el.shadowRoot!;
      const fields = shadow.querySelectorAll('.field');
      expect(fields.length).toBe(3);

      const labels = Array.from(shadow.querySelectorAll('.field-label')).map(l => l.textContent!.trim().toLowerCase());
      expect(labels).toContain('case');
      expect(labels).toContain('number');
      expect(labels).toContain('gender');
      expect(labels).not.toContain('tense');
      expect(labels).not.toContain('mood');
    });

    it('displays degree field for adjectives', () => {
      el.analyses = [makeMorphAnalysis({
        partOfSpeech: 'adjective',
        parsing: {
          case: 'nominative',
          number: 'singular',
          gender: 'masculine',
          degree: 'comparative',
        },
      })];

      const shadow = el.shadowRoot!;
      const labels = Array.from(shadow.querySelectorAll('.field-label')).map(l => l.textContent!.trim().toLowerCase());
      expect(labels).toContain('degree');

      const values = Array.from(shadow.querySelectorAll('.field-value')).map(v => v.textContent!.trim());
      expect(values).toContain('comparative');
    });

    it('shows no parsing fields when parsing is empty', () => {
      el.analyses = [makeMorphAnalysis({
        partOfSpeech: 'particle',
        parsing: {},
      })];

      const shadow = el.shadowRoot!;
      const fields = shadow.querySelectorAll('.field');
      expect(fields.length).toBe(0);

      const pos = shadow.querySelector('.part-of-speech');
      expect(pos!.textContent!.trim()).toBe('particle');
    });
  });

  describe('click event emission', () => {
    it('emits lookup-lemma event when lemma button is clicked', () => {
      el.analyses = [makeMorphAnalysis({ lemma: 'λόγος' })];

      const handler = vi.fn();
      el.addEventListener('lookup-lemma', handler);

      const shadow = el.shadowRoot!;
      const button = shadow.querySelector('.lemma-button') as HTMLElement;
      button.click();

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler.mock.calls[0][0].detail).toEqual({ lemma: 'λόγος' });
    });

    it('emits event with correct lemma when multiple groups exist', () => {
      el.analyses = [
        makeMorphAnalysis({ lemma: 'λόγος' }),
        makeMorphAnalysis({ lemma: 'λέγω', partOfSpeech: 'verb', parsing: { tense: 'present' } }),
      ];

      const handler = vi.fn();
      el.addEventListener('lookup-lemma', handler);

      const shadow = el.shadowRoot!;
      const buttons = shadow.querySelectorAll('.lemma-button');
      (buttons[1] as HTMLElement).click();

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler.mock.calls[0][0].detail).toEqual({ lemma: 'λέγω' });
    });

    it('event bubbles and is composed', () => {
      el.analyses = [makeMorphAnalysis({ lemma: 'λόγος' })];

      let eventBubbles = false;
      let eventComposed = false;
      el.addEventListener('lookup-lemma', (e: Event) => {
        eventBubbles = e.bubbles;
        eventComposed = e.composed;
      });

      const shadow = el.shadowRoot!;
      const button = shadow.querySelector('.lemma-button') as HTMLElement;
      button.click();

      expect(eventBubbles).toBe(true);
      expect(eventComposed).toBe(true);
    });
  });

  describe('empty state', () => {
    it('shows "Form not recognized" when analyses is empty', () => {
      el.analyses = [];

      const shadow = el.shadowRoot!;
      const message = shadow.querySelector('.empty-message');
      expect(message).not.toBeNull();
      expect(message!.textContent!.trim()).toBe('Form not recognized');
    });

    it('shows empty state when analyses is not set', () => {
      // el.analyses is not set (default empty array)
      const shadow = el.shadowRoot!;
      const message = shadow.querySelector('.empty-message');
      expect(message).not.toBeNull();
      expect(message!.textContent!.trim()).toBe('Form not recognized');
    });

    it('has role="status" and aria-live on empty state', () => {
      el.analyses = [];

      const shadow = el.shadowRoot!;
      const container = shadow.querySelector('.morph-results.empty');
      expect(container!.getAttribute('role')).toBe('status');
      expect(container!.getAttribute('aria-live')).toBe('polite');
    });
  });

  describe('accessibility attributes', () => {
    it('has region role with aria-label on results container', () => {
      el.analyses = [makeMorphAnalysis()];

      const shadow = el.shadowRoot!;
      const container = shadow.querySelector('.morph-results');
      expect(container!.getAttribute('role')).toBe('region');
      expect(container!.getAttribute('aria-label')).toBe('Morphological analysis results');
    });

    it('lemma headings have proper heading structure', () => {
      el.analyses = [makeMorphAnalysis()];

      const shadow = el.shadowRoot!;
      const heading = shadow.querySelector('h3.lemma-heading');
      expect(heading).not.toBeNull();
      expect(heading!.id).toMatch(/^lemma-heading-\d+$/);
    });

    it('lemma group sections are labelled by their heading', () => {
      el.analyses = [makeMorphAnalysis()];

      const shadow = el.shadowRoot!;
      const section = shadow.querySelector('.lemma-group');
      const heading = shadow.querySelector('.lemma-heading');
      expect(section!.getAttribute('aria-labelledby')).toBe(heading!.id);
    });

    it('lemma buttons have aria-label for screen readers', () => {
      el.analyses = [makeMorphAnalysis({ lemma: 'λόγος' })];

      const shadow = el.shadowRoot!;
      const button = shadow.querySelector('.lemma-button');
      expect(button!.getAttribute('aria-label')).toBe('Look up λόγος');
    });

    it('lemma buttons are type="button"', () => {
      el.analyses = [makeMorphAnalysis()];

      const shadow = el.shadowRoot!;
      const button = shadow.querySelector('.lemma-button');
      expect(button!.getAttribute('type')).toBe('button');
    });

    it('analyses list has aria-label', () => {
      el.analyses = [makeMorphAnalysis({ lemma: 'λόγος' })];

      const shadow = el.shadowRoot!;
      const list = shadow.querySelector('.analyses-list');
      expect(list!.getAttribute('aria-label')).toContain('λόγος');
    });
  });

  describe('what the form belongs to', () => {
    it('says which form the analysis is for', () => {
      el.analyses = [makeMorphAnalysis()];
      const caption = el.shadowRoot!.querySelector('.caption')!;
      expect(caption.textContent!.replace(/\s+/g, ' ').trim()).toBe('λόγων is a form of');
      expect(caption.querySelector('[lang="grc"]')!.textContent).toBe('λόγων');
    });

    it('looks up the headword as the dictionary spells it', () => {
      el.analyses = [makeMorphAnalysis({ lemma: 'ἀβλάβεια', headword: 'ἀβλάβ-εια' })];
      const handler = vi.fn();
      el.addEventListener('lookup-lemma', handler);
      const button = el.shadowRoot!.querySelector('.lemma-button') as HTMLButtonElement;
      expect(button.textContent!.trim()).toBe('ἀβλάβεια');
      button.click();
      expect(handler.mock.calls[0][0].detail).toEqual({ lemma: 'ἀβλάβ-εια' });
    });

    it('does not offer a link when the dictionary has no such headword', () => {
      el.analyses = [makeMorphAnalysis({ lemma: 'λυτρωτέος', headword: null })];
      expect(el.shadowRoot!.querySelector('.lemma-button')).toBeNull();
      const heading = el.shadowRoot!.querySelector('.lemma-heading')!;
      expect(heading.textContent).toContain('λυτρωτέος');
      expect(heading.textContent).toContain('Not in this dictionary');
    });
  });
});
