const log = require('loglevel').getLogger('Api');

const FileInfo = require('./classes/file-info');
const LogFormatter = require('./classes/log-formatter');
const Process = require('./classes/process');
const Request = require('./classes/request');
const ScanController = require('./scan-controller');

const application = require('./application');
const config = application.config();
const scanimageCommand = application.scanimageCommand();

module.exports = new class Api {

  /**
   * @param {string} [directory]
   * @returns {Promise.<FileInfo[]>}
   */
  async fileList(directory) {
    log.trace('fileList()');
    const dir = FileInfo.create(directory || config.outputDirectory);
    let files = await dir.list();
    files = files
      .filter(file => !file.isDirectory)
      .sort((f1, f2) => f2.lastModified - f1.lastModified);
    log.trace(LogFormatter.format().full(files));
    return files;
  }

  /**
   * @param {string} name
   * @param {string} [directory]
   * @returns {FileInfo}
   */
  fileDelete(name, directory) {
    log.trace('fileDelete()');
    const thumbnail = FileInfo.unsafe(config.thumbnailDirectory, name);
    if (thumbnail.exists()) {
      thumbnail.delete();
    }
    const file = FileInfo.unsafe(directory || config.outputDirectory, name);
    return file.delete();
  }

  /**
   * @param {string} actionName
   * @param {string} fileName
   * @param {string} [directory]
   * @returns {Promise.<any>}
   */
  async fileAction(actionName, fileName, directory) {
    const fileInfo = FileInfo.unsafe(directory || config.outputDirectory, fileName);
    if (!fileInfo.exists()) {
      throw new Error(`File '${fileName}' does not exist`);
    }
    await application.userOptions().action(actionName).execute(fileInfo);
  }

  /**
   * @param {ScanRequest} req
   * @returns {Promise<any>}
   */
  async createPreview(req) {
    const context = await application.context();
    const request = new Request(context, {
      params: {
        deviceId: req.params.deviceId,
        mode: req.params.mode,
        source: req.params.source,
        resolution: config.previewResolution,
        brightness: req.params.brightness,
        contrast: req.params.contrast,
        dynamicLineart: req.params.dynamicLineart,
        isPreview: true
      }
    });

    const cmd = `${scanimageCommand.scan(request)}`;
    log.trace('Executing cmd:', cmd);
    await Process.spawn(cmd);
    return {};
  }

  /**
   * @returns {FileInfo}
   */
  deletePreview() {
    log.trace('deletePreview()');
    const file = FileInfo.create(`${config.previewDirectory}/preview.tif`);
    return file.delete();
  }

  /**
   * @param {string[]} filters
   * @param {{ blank?: boolean }} [options] blank returns the placeholder image
   * @returns {Promise.<Buffer>}
   */
  async readPreview(filters, options = {}) {
    log.trace('readPreview()', filters);
    // The UI relies on this image being the correct aspect ratio. If there is a
    // preview image then just use it.
    const source = FileInfo.create(`${config.previewDirectory}/preview.tif`);
    if (!options.blank && source.exists()) {
      const buffer = source.toBuffer();
      const cmds = [...config.previewPipeline.commands];
      if (filters && filters.length) {
        const params = application.filterBuilder().build(filters, true);
        cmds.splice(0, 0, `convert - ${params} tif:-`);
      }

      return await Process.chain(cmds, buffer, { ignoreErrors: true });
    }

    // If not then it's possible the default image is not quite the correct aspect ratio
    const buffer = FileInfo.create(`${config.previewDirectory}/default.jpg`).toBuffer();

    try {
      // We need to know the correct aspect ratio from the device
      const context = await application.context();
      const device = context.getDevice();
      const heightByWidth = device.features['-y'].limits[1] / device.features['-x'].limits[1];
      const width = 868;
      const height = Math.round(width * heightByWidth);
      return await Process.spawn(`convert - -resize ${width}x${height}! jpg:-`, buffer);
    } catch {
      return Promise.resolve(buffer);
    }
  }

  /**
   * @param {string} name
   * @param {string} [directory]
   * @returns {Promise.<Buffer>}
   */
  async readThumbnail(name, directory) {
    const source = FileInfo.unsafe(directory || config.outputDirectory, name);
    // The thumbnail cache is shared, so only serve it to someone who has the file
    if (!source.exists()) {
      throw new Error(`File '${name}' does not exist`);
    }
    if (source.extension !== '.zip') {
      const thumbnail = FileInfo.unsafe(config.thumbnailDirectory, name);
      if (thumbnail.exists()) {
        return thumbnail.toBuffer();
      } else {
        const buffer = await Process.spawn(`convert '${source.fullname}'[0] -resize 256 -quality 75 jpg:-`);
        thumbnail.save(buffer);
        return buffer;
      }
    }
    return [];
  }

  /**
   * @param {ScanRequest} req
   * @param {{ outputDirectory?: string }} scanContext
   * @returns {ScanResponse}
   */
  async scan(req, scanContext = {}) {
    return await ScanController.run(req, scanContext);
  }

  /**
   * @returns {void}
   */
  deleteContext() {
    application.deviceReset();
    this.deletePreview();
  }

  /**
   * @returns {Promise.<Context>}
   */
  async readContext() {
    const context = await application.context();
    log.info(LogFormatter.format().full(context));
    return context;
  }

  /**
   * @returns {Promise.<SystemInfo>}
   */
  async readSystem() {
    const systemInfo = await application.systemInfo();
    log.debug(LogFormatter.format().full(systemInfo));
    return systemInfo;
  }
};
