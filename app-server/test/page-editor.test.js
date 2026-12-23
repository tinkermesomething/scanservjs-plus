const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Process = require('../src/classes/process');
const PageEditor = require('../src/classes/page-editor');

describe('PageEditor', () => {
  let dir;
  let editor;

  const filename = page => path.join(dir, `~tmp-scan-0-${`000${page}`.slice(-4)}.tif`);
  const size = async page => (await Process.spawn(`/usr/bin/convert '${filename(page)}[0]' -format '%w %h' info:`))
    .toString().trim();
  const makePage = page => Process.spawn(`/usr/bin/convert -size 200x100 xc:white tif:'${filename(page)}'`);

  beforeEach(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-editor-'));
    editor = new PageEditor({
      convert: '/usr/bin/convert',
      tempDirectory: dir,
      previewPipeline: { commands: ['convert - -quality 75 jpg:-'] }
    }, { filename });
    await makePage(1);
    await makePage(2);
  });

  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('rotates one page only', async () => {
    await editor.rotate(1, 90);
    assert.strictEqual(await size(1), '100 200');
    assert.strictEqual(await size(2), '200 100');
  });

  it('rejects bad rotation and bad page', async () => {
    await assert.rejects(() => editor.rotate(1, 45), PageEditor.InvalidEdit);
    await assert.rejects(() => editor.rotate(1, '90; rm -rf /'), PageEditor.InvalidEdit);
    await assert.rejects(() => editor.rotate('1', 90), PageEditor.InvalidEdit);
    await assert.rejects(() => editor.rotate(7, 90), PageEditor.InvalidEdit);
    await assert.rejects(() => editor.rotate(-1, 90), PageEditor.InvalidEdit);
  });

  it('crops using fractions of the page', async () => {
    await editor.crop(1, { left: 0.5, top: 0, width: 0.5, height: 0.5 });
    assert.strictEqual(await size(1), '100 50');
  });

  it('clamps a crop which runs past the edge', async () => {
    await editor.crop(1, { left: 0.9, top: 0.9, width: 1, height: 1 });
    assert.strictEqual(await size(1), '20 10');
  });

  it('rejects bad crop areas', async () => {
    const bad = [null, {}, { left: 0, top: 0, width: 0, height: 1 },
      { left: -1, top: 0, width: 1, height: 1 }, { left: 0, top: 0, width: '1', height: 1 },
      { left: 0, top: 0, width: 1, height: 2 }];
    for (const area of bad) {
      await assert.rejects(() => editor.crop(1, area), PageEditor.InvalidEdit);
    }
    assert.strictEqual(await size(1), '200 100');
  });

  it('leaves no side files behind', async () => {
    await editor.rotate(1, 180);
    assert.deepStrictEqual(fs.readdirSync(dir).filter(f => !f.endsWith('.tif')), []);
  });

  it('deletes a page and counts the rest', async () => {
    assert.strictEqual(await editor.pageCount(), 2);
    editor.delete(2);
    assert.strictEqual(await editor.pageCount(), 1);
    assert.throws(() => editor.delete(2), PageEditor.InvalidEdit);
  });

  it('previews as base64 jpg', async () => {
    const preview = await editor.preview(1);
    assert.strictEqual(Buffer.from(preview, 'base64').subarray(0, 2).toString('hex'), 'ffd8');
  });

  it('discards every page', async () => {
    await editor.discard();
    assert.strictEqual(await editor.pageCount(), 0);
  });
});
