/** Records in the shape of the real Morpheus file, and a zip to hold them. */
export function morpheusXml(records: Array<[form: string, lemma: string, tag: string]>): string {
  return `<d>
  <token>
    <word-form>ἀάατον</word-form>
    <lemma>ἀάατος</lemma>
    <morphological-analysis>a-s---fa-</morphological-analysis>
  </token>
${records.map(([form, lemma, tag], i) => `  <t>
    <i>${i + 1}</i>
    <f>${form}</f>
    <b>${form}</b>
    <l>${lemma}</l>
    <e>${lemma}</e>
    <p>${tag}</p>
    <d>1</d>
    <s>a sample gloss</s>
    <a/>
  </t>`).join('\n')}
</d>
`;
}

/** Zip one file the way the real one is: sizes only after the data. */
export async function zip(text: string, method = 8): Promise<Uint8Array> {
  const raw = new TextEncoder().encode(text);
  const packed = new Uint8Array(await new Response(
    new Response(raw).body!.pipeThrough(new CompressionStream('deflate-raw')),
  ).arrayBuffer());
  const name = new TextEncoder().encode('MorpheusUnicode.xml');

  const local = new DataView(new ArrayBuffer(30));
  local.setUint32(0, 0x04034b50, true);
  local.setUint16(6, 8, true);
  local.setUint16(8, method, true);
  local.setUint16(26, name.length, true);
  local.setUint16(28, 4, true);

  const central = new DataView(new ArrayBuffer(46));
  central.setUint32(0, 0x02014b50, true);
  central.setUint16(10, method, true);
  central.setUint32(20, packed.length, true);
  central.setUint32(24, raw.length, true);
  central.setUint16(28, name.length, true);

  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(10, 1, true);
  end.setUint32(16, 30 + name.length + 4 + packed.length + 16, true);

  const parts = [local, name, new Uint8Array(4), packed, new Uint8Array(16), central, name, end]
    .map(part => (part instanceof DataView ? new Uint8Array(part.buffer) : part));
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  parts.reduce((offset, part) => (out.set(part, offset), offset + part.length), 0);
  return out;
}
