const CommandBuilder = require('./command-builder');
const FileInfo = require('./file-info');
const Process = require('./process');

const ROTATIONS = [90, 180, 270];

/**
 * Raised for bad input, so the HTTP layer can answer 400 instead of 500
 */
class InvalidEdit extends Error {}

/**
 * @param {any} n
 * @returns {boolean}
 */
function isFraction(n) {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1;
}

/**
 * Edits the pages of a manual batch scan while they are still in the temp
 * directory, before the pipeline runs. Every edit changes one page file.
 */
module.exports = class PageEditor {
  /**
   * @param {Configuration} config
   * @param {{ filename: (page: number) => string }} scanimageCommand
   */
  constructor(config, scanimageCommand) {
    this.config = config;
    this.scanimageCommand = scanimageCommand;
  }

  /**
   * @param {number} index
   * @returns {FileInfo}
   */
  page(index) {
    if (!Number.isInteger(index) || index < 1 || index > 9999) {
      throw new InvalidEdit('Invalid page');
    }
    const file = FileInfo.create(this.scanimageCommand.filename(index));
    if (!file.exists()) {
      throw new InvalidEdit(`Page ${index} does not exist`);
    }
    return file;
  }

  /**
   * Runs convert on a page. Output goes to a side file first so a failed
   * edit can never leave a half written page behind.
   * @param {FileInfo} file
   * @param {(cmd: CommandBuilder) => void} addOperations
   * @returns {Promise<void>}
   */
  async convert(file, addOperations) {
    const partial = `${file.fullname}.part`;
    const cmd = new CommandBuilder(this.config.convert).arg(file.fullname);
    addOperations(cmd);
    cmd.arg(`tif:${partial}`);
    try {
      await Process.spawn(cmd.build());
      await FileInfo.create(partial).move(file.fullname);
    } finally {
      FileInfo.create(partial).delete();
    }
  }

  /**
   * @param {number} index
   * @param {number} degrees clockwise: 90, 180 or 270
   * @returns {Promise<void>}
   */
  async rotate(index, degrees) {
    if (!ROTATIONS.includes(degrees)) {
      throw new InvalidEdit('Invalid rotation');
    }
    const file = this.page(index);
    await this.convert(file, cmd => cmd.arg('-rotate', degrees));
  }

  /**
   * @param {number} index
   * @param {{ left: number, top: number, width: number, height: number }} area
   * fractions of the page (0 to 1) so the browser does not need the pixel size
   * @returns {Promise<void>}
   */
  async crop(index, area) {
    const valid = area
      && ['left', 'top', 'width', 'height'].every(k => isFraction(area[k]))
      && area.width > 0.01 && area.height > 0.01;
    if (!valid) {
      throw new InvalidEdit('Invalid crop area');
    }
    const file = this.page(index);

    const size = await Process.spawn(new CommandBuilder(this.config.convert)
      .arg(`${file.fullname}[0]`)
      .arg('-format', '%w %h')
      .arg('info:')
      .build());
    const [pageWidth, pageHeight] = size.toString().trim().split(' ').map(Number);
    if (!(pageWidth > 0 && pageHeight > 0)) {
      throw new Error('Unable to read page size');
    }

    const x = Math.min(Math.round(area.left * pageWidth), pageWidth - 1);
    const y = Math.min(Math.round(area.top * pageHeight), pageHeight - 1);
    const width = Math.max(1, Math.min(Math.round(area.width * pageWidth), pageWidth - x));
    const height = Math.max(1, Math.min(Math.round(area.height * pageHeight), pageHeight - y));
    await this.convert(file, cmd => cmd
      .arg('-crop', `${width}x${height}+${x}+${y}`)
      .arg('+repage'));
  }

  /**
   * @param {number} index
   * @returns {void}
   */
  delete(index) {
    this.page(index).delete();
  }

  /**
   * @returns {Promise<number>}
   */
  async pageCount() {
    const files = await FileInfo.create(this.config.tempDirectory).list();
    return files.filter(f => f.extension === '.tif').length;
  }

  /**
   * Preview of one page, as base64 jpg
   * @param {number} index
   * @returns {Promise<string>}
   */
  async preview(index) {
    const buffer = this.page(index).toBuffer();
    const jpg = await Process.chain(this.config.previewPipeline.commands, buffer, { ignoreErrors: true });
    return jpg.toString('base64');
  }

  /**
   * Throws away every page of the batch in progress
   * @returns {Promise<void>}
   */
  async discard() {
    const files = await FileInfo.create(this.config.tempDirectory).list();
    files.forEach(f => f.delete());
  }
};

module.exports.InvalidEdit = InvalidEdit;
