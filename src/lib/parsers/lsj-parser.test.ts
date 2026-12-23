import { describe, it, expect } from 'vitest';
import {
  normalizeLemma,
  parseEntry,
  parseLSJ,
  parseLSJStream,
} from './lsj-parser';

describe('normalizeLemma', () => {
  it('strips accents from polytonic Greek', () => {
    expect(normalizeLemma('λόγος')).toBe('λογοσ');
  });

  it('strips breathings and accents', () => {
    expect(normalizeLemma('ἄνθρωπος')).toBe('ανθρωποσ');
  });

  it('strips circumflex and iota subscript', () => {
    // ᾶ = α + combining perispomeni, ῳ = ω + combining iota subscript
    expect(normalizeLemma('πρᾶγμα')).toBe('πραγμα');
  });

  it('returns unchanged string for already normalized text', () => {
    expect(normalizeLemma('λογος')).toBe('λογοσ');
  });

  it('handles empty string', () => {
    expect(normalizeLemma('')).toBe('');
  });
});

describe('parseEntry', () => {
  it('parses a basic entryFree element', () => {
    const xml = `<entryFree id="n68473" key="logos" type="main">
      <orth extent="full" lang="greek">λόγος</orth>
      <sense n="I" level="1">
        <tr>word</tr>
      </sense>
    </entryFree>`;

    const entry = parseEntry(xml, 1);

    expect(entry).not.toBeNull();
    expect(entry!.id).toBe(1);
    expect(entry!.lemma).toBe('λόγος');
    expect(entry!.lemmaNormalized).toBe('λογοσ');
    expect(entry!.source).toBe('lsj');
    expect(entry!.shortDef).toBeNull();
    expect(entry!.senses).toHaveLength(1);
    expect(entry!.senses[0].label).toBe('I');
    expect(entry!.senses[0].level).toBe(1);
    expect(entry!.senses[0].definition).toBe('word');
  });

  it('parses multiple senses', () => {
    const xml = `<entryFree id="n1" key="test" type="main">
      <orth extent="full" lang="greek">λόγος</orth>
      <sense n="I" level="1">
        <tr>word</tr>
      </sense>
      <sense n="II" level="1">
        <tr>speech</tr>
      </sense>
      <sense n="III" level="1">
        <tr>reason</tr>
      </sense>
    </entryFree>`;

    const entry = parseEntry(xml, 1);

    expect(entry).not.toBeNull();
    expect(entry!.senses).toHaveLength(3);
    expect(entry!.senses[0].definition).toBe('word');
    expect(entry!.senses[1].definition).toBe('speech');
    expect(entry!.senses[2].definition).toBe('reason');
  });

  it('parses nested subsenses', () => {
    const xml = `<entryFree id="n1" key="test" type="main">
      <orth extent="full" lang="greek">λόγος</orth>
      <sense n="I" level="1">
        <tr>word</tr>
        <sense n="1" level="2">
          <tr>spoken word</tr>
        </sense>
        <sense n="2" level="2">
          <tr>written word</tr>
        </sense>
      </sense>
    </entryFree>`;

    const entry = parseEntry(xml, 1);

    expect(entry).not.toBeNull();
    expect(entry!.senses).toHaveLength(1);
    expect(entry!.senses[0].subsenses).toHaveLength(2);
    expect(entry!.senses[0].subsenses[0].label).toBe('1');
    expect(entry!.senses[0].subsenses[0].level).toBe(2);
    expect(entry!.senses[0].subsenses[0].definition).toBe('spoken word');
    expect(entry!.senses[0].subsenses[1].definition).toBe('written word');
  });

  it('extracts citations from bibl elements', () => {
    const xml = `<entryFree id="n1" key="test" type="main">
      <orth extent="full" lang="greek">λόγος</orth>
      <bibl><author>Homer</author><title>Iliad</title></bibl>
      <sense n="I" level="1">
        <tr>word</tr>
      </sense>
    </entryFree>`;

    const entry = parseEntry(xml, 1);

    expect(entry).not.toBeNull();
    expect(entry!.citations).toHaveLength(1);
    expect(entry!.citations[0].author).toBe('Homer');
    expect(entry!.citations[0].work).toBe('Iliad');
  });

  it('extracts cross-references from ref elements', () => {
    const xml = `<entryFree id="n1" key="test" type="main">
      <orth extent="full" lang="greek">λόγος</orth>
      <ref target="λέγω">λέγω</ref>
      <ref target="λογίζομαι">λογίζομαι</ref>
      <sense n="I" level="1">
        <tr>word</tr>
      </sense>
    </entryFree>`;

    const entry = parseEntry(xml, 1);

    expect(entry).not.toBeNull();
    expect(entry!.crossRefs).toHaveLength(2);
    expect(entry!.crossRefs).toContain('λέγω');
    expect(entry!.crossRefs).toContain('λογίζομαι');
  });

  it('extracts ref text content when target attribute is missing', () => {
    const xml = `<entryFree id="n1" key="test" type="main">
      <orth extent="full" lang="greek">λόγος</orth>
      <ref>λέγω</ref>
      <sense n="I" level="1">
        <tr>word</tr>
      </sense>
    </entryFree>`;

    const entry = parseEntry(xml, 1);

    expect(entry).not.toBeNull();
    expect(entry!.crossRefs).toContain('λέγω');
  });

  it('returns null for XML without orth element', () => {
    const xml = `<entryFree id="n1" key="test" type="main">
      <sense n="I" level="1">
        <tr>word</tr>
      </sense>
    </entryFree>`;

    const entry = parseEntry(xml, 1);
    expect(entry).toBeNull();
  });

  it('returns null for XML with empty orth', () => {
    const xml = `<entryFree id="n1" key="test" type="main">
      <orth extent="full" lang="greek"></orth>
      <sense n="I" level="1">
        <tr>word</tr>
      </sense>
    </entryFree>`;

    const entry = parseEntry(xml, 1);
    expect(entry).toBeNull();
  });

  it('returns null for invalid XML', () => {
    const entry = parseEntry('not xml at all', 1);
    expect(entry).toBeNull();
  });

  it('handles multiple tr elements in a single sense', () => {
    const xml = `<entryFree id="n1" key="test" type="main">
      <orth extent="full" lang="greek">λόγος</orth>
      <sense n="I" level="1">
        <tr>word</tr>
        <tr>speech</tr>
      </sense>
    </entryFree>`;

    const entry = parseEntry(xml, 1);

    expect(entry).not.toBeNull();
    expect(entry!.senses[0].definition).toBe('word; speech');
  });

  it('handles sense with no tr elements (text content fallback)', () => {
    const xml = `<entryFree id="n1" key="test" type="main">
      <orth extent="full" lang="greek">λόγος</orth>
      <sense n="I" level="1">a word or expression</sense>
    </entryFree>`;

    const entry = parseEntry(xml, 1);

    expect(entry).not.toBeNull();
    expect(entry!.senses[0].definition).toBe('a word or expression');
  });

  it('handles citations with quote text', () => {
    const xml = `<entryFree id="n1" key="test" type="main">
      <orth extent="full" lang="greek">λόγος</orth>
      <bibl><author>Plato</author><title>Republic</title><quote>τὸν λόγον</quote></bibl>
      <sense n="I" level="1">
        <tr>word</tr>
      </sense>
    </entryFree>`;

    const entry = parseEntry(xml, 1);

    expect(entry).not.toBeNull();
    expect(entry!.citations[0].author).toBe('Plato');
    expect(entry!.citations[0].work).toBe('Republic');
    expect(entry!.citations[0].text).toBe('τὸν λόγον');
  });
});

describe('entries that would otherwise show nothing', () => {
  const parse = (content: string) => parseEntry(`<entryFree>${content}</entryFree>`, 1)!;
  const text = (content: string) => parse(content).senses.map(s => s.definition);

  it('shows the text of an entry without senses, as one unnumbered sense', () => {
    const entry = parse('<orth>ἀναχειοῖ:</orth> <foreign>οἰκειοῦται,</foreign> <bibl> <author>Hsch.</author> </bibl> ');
    expect(entry.senses).toEqual([
      { level: 0, label: '', definition: 'οἰκειοῦται, ‹Hsch.›', subsenses: [], citations: [] },
    ]);
  });

  it('keeps the opening gender and endings as grammar, and the rest in order', () => {
    const entry = parse('<orth>ζετραία</orth>,<gen>ἡ</gen>, Thracian for<foreign>χύτρα</foreign>,<bibl> <author>Poll.</author> <biblScope>10.95</biblScope> </bibl>.');
    expect(entry.grammar).toBe('ἡ');
    expect(entry.senses[0].definition).toBe('Thracian for χύτρα, ‹Poll. 10.95›.');
  });

  it('leaves dialects and later genders where they belong in the text', () => {
    const entry = parse('<orth>χορᾱγέτας</orth>,<itype>α</itype>,<gen>ὁ</gen>,<gramGrp> <gram type="dialect">Dor.</gram> </gramGrp>for<foreign>χορηγέτης.</foreign>');
    expect(entry.grammar).toBe('α, ὁ');
    expect(entry.senses[0].definition).toBe('Dor. for χορηγέτης.');
    expect(text('<orth>χειρό-βλημα</orth>,<gen>τό</gen>, and<orth>χειρό-βλητον</orth>,<gen>τό</gen>, glossed by<foreign>δράγματα</foreign>'))
      .toEqual(['and χειρό-βλητον, τό, glossed by δράγματα']);
  });

  it('spaces words, brackets and hyphens as printed', () => {
    expect(text('<orth>μεγᾰλουργέω</orth>,<orth>μεγᾰλο-γής</orth>,<abbr>v.</abbr> <itype>μεγαλοεργ</itype>-.')).toEqual(['μεγᾰλο-γής, v. μεγαλοεργ-.']);
    expect(text('<orth>τ</orth>(Fort.<foreign>τεσσίχον</foreign>: cf.<foreign>-θύμησαν</foreign>codd.)<date>(v B.C.)</date>'))
      .toEqual(['(Fort. τεσσίχον: cf. -θύμησαν codd.) (v B.C.)']);
  });

  it('shows an entry whose only sense is a quotation', () => {
    const entry = parse('<orth>ἀποδεκᾰτίζω</orth>,<abbr>=</abbr>sq.,<sense n="A" level="1"> <cit> <quote>δεκάτην</quote> <bibl> <author>LXX</author> <title>To.</title> <biblScope>1.7</biblScope> </bibl> </cit>.</sense>');
    expect(entry.senses).toHaveLength(1);
    expect(entry.senses[0].definition).toBe('= sq., δεκάτην ‹LXX To. 1.7›.');
  });

  it('leaves entries that already show something alone', () => {
    const entry = parse('<orth>λόγος</orth>, verbal noun<sense n="A" level="1"><tr>word</tr></sense>');
    expect(entry.senses.map(s => [s.level, s.label, s.definition])).toEqual([[1, 'A', 'word']]);
  });

  it('adds nothing when the source has no text', () => {
    expect(parse('<orth>λόγος</orth>, .').senses).toEqual([]);
  });
});

describe('parseLSJ', () => {
  it('parses a document with multiple entries', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <TEI>
      <body>
        <entryFree id="n1" key="logos" type="main">
          <orth extent="full" lang="greek">λόγος</orth>
          <sense n="I" level="1"><tr>word</tr></sense>
        </entryFree>
        <entryFree id="n2" key="anthropos" type="main">
          <orth extent="full" lang="greek">ἄνθρωπος</orth>
          <sense n="I" level="1"><tr>human being</tr></sense>
        </entryFree>
      </body>
    </TEI>`;

    const entries = parseLSJ(xml);

    expect(entries).toHaveLength(2);
    expect(entries[0].lemma).toBe('λόγος');
    expect(entries[0].id).toBe(1);
    expect(entries[1].lemma).toBe('ἄνθρωπος');
    expect(entries[1].id).toBe(2);
  });

  it('skips malformed entries and continues', () => {
    const xml = `<root>
      <entryFree id="n1" key="logos" type="main">
        <orth extent="full" lang="greek">λόγος</orth>
        <sense n="I" level="1"><tr>word</tr></sense>
      </entryFree>
      <entryFree id="n2" key="bad" type="main">
        <sense n="I" level="1"><tr>no orth</tr></sense>
      </entryFree>
      <entryFree id="n3" key="anthropos" type="main">
        <orth extent="full" lang="greek">ἄνθρωπος</orth>
        <sense n="I" level="1"><tr>human being</tr></sense>
      </entryFree>
    </root>`;

    const entries = parseLSJ(xml);

    expect(entries).toHaveLength(2);
    expect(entries[0].lemma).toBe('λόγος');
    expect(entries[1].lemma).toBe('ἄνθρωπος');
  });

  it('returns empty array for empty document', () => {
    const entries = parseLSJ('<root></root>');
    expect(entries).toHaveLength(0);
  });
});

describe('parseLSJStream', () => {
  it('invokes callback for each parsed entry', () => {
    const xml = `<?xml version="1.0"?>
    <TEI>
      <entryFree id="n1" key="logos" type="main">
        <orth extent="full" lang="greek">λόγος</orth>
        <sense n="I" level="1"><tr>word</tr></sense>
      </entryFree>
      <entryFree id="n2" key="anthropos" type="main">
        <orth extent="full" lang="greek">ἄνθρωπος</orth>
        <sense n="I" level="1"><tr>human being</tr></sense>
      </entryFree>
    </TEI>`;

    const entries: import('@/types/index').DictionaryEntry[] = [];
    const count = parseLSJStream(xml, (entry) => entries.push(entry));

    expect(count).toBe(2);
    expect(entries).toHaveLength(2);
    expect(entries[0].lemma).toBe('λόγος');
    expect(entries[1].lemma).toBe('ἄνθρωπος');
  });

  it('returns 0 for XML with no entryFree elements', () => {
    const xml = '<root><div>nothing here</div></root>';
    const entries: import('@/types/index').DictionaryEntry[] = [];
    const count = parseLSJStream(xml, (entry) => entries.push(entry));

    expect(count).toBe(0);
    expect(entries).toHaveLength(0);
  });

  it('skips entries without valid orth', () => {
    const xml = `<root>
      <entryFree id="n1" key="good" type="main">
        <orth extent="full" lang="greek">λόγος</orth>
        <sense n="I" level="1"><tr>word</tr></sense>
      </entryFree>
      <entryFree id="n2" key="bad" type="main">
        <orth extent="full" lang="greek"></orth>
        <sense n="I" level="1"><tr>empty</tr></sense>
      </entryFree>
    </root>`;

    const entries: import('@/types/index').DictionaryEntry[] = [];
    const count = parseLSJStream(xml, (entry) => entries.push(entry));

    expect(count).toBe(1);
    expect(entries[0].lemma).toBe('λόγος');
  });

  it('handles deeply nested sense hierarchy', () => {
    const xml = `<entryFree id="n1" key="test" type="main">
      <orth extent="full" lang="greek">λόγος</orth>
      <sense n="I" level="1">
        <tr>word</tr>
        <sense n="A" level="2">
          <tr>spoken word</tr>
          <sense n="1" level="3">
            <tr>utterance</tr>
          </sense>
        </sense>
      </sense>
    </entryFree>`;

    const entries: import('@/types/index').DictionaryEntry[] = [];
    parseLSJStream(xml, (entry) => entries.push(entry));

    expect(entries).toHaveLength(1);
    const sense = entries[0].senses[0];
    expect(sense.definition).toBe('word');
    expect(sense.subsenses).toHaveLength(1);
    expect(sense.subsenses[0].definition).toBe('spoken word');
    expect(sense.subsenses[0].subsenses).toHaveLength(1);
    expect(sense.subsenses[0].subsenses[0].definition).toBe('utterance');
  });
});
