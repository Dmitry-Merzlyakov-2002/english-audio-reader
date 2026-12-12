const LIMITS = Object.freeze({ entries: 20000, fileBytes: 64 * 1024 * 1024,
  totalBytes: 512 * 1024 * 1024, centralBytes: 16 * 1024 * 1024, zipBytes: 512 * 1024 * 1024 });

export function safeZipPath(value) {
  const path = String(value).replaceAll("\\", "/");
  if (!path || path.startsWith("/") || /[\u0000-\u001f:]/.test(path) ||
      path.split("/").some(part => part === ".." || part === ".")) {
    throw new Error("Небезопасный путь в ZIP: " + path);
  }
  const parts = path.split("/");
  if (parts.slice(0, -1).some(part => !part)) throw new Error("Пустая папка в пути ZIP.");
  return path;
}
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xEDB88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
export function crc32(bytes, previous = 0) {
  let crc = previous ^ 0xFFFFFFFF;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
const decode = bytes => {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { throw new Error("Имена ZIP должны быть ASCII или UTF-8. Пересоздайте архив с UTF-8."); }
};
const read = async (file, start, length) => {
  if (start < 0 || length < 0 || start + length > file.size) throw new Error("Повреждён ZIP: выход за границу файла.");
  return new Uint8Array(await file.slice(start, start + length).arrayBuffer());
};

export class ZipArchive {
  static async open(file) {
    if (!(file instanceof Blob) || file.size < 22 || file.size > LIMITS.zipBytes) throw new Error("Выберите ZIP книги размером до 512 МиБ, без аудиофайла.");
    const tailOffset = Math.max(0, file.size - 65557);
    const tail = await read(file, tailOffset, file.size - tailOffset);
    const view = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
    let end = -1;
    for (let i = tail.length - 22; i >= 0; i--) {
      if (view.getUint32(i, true) === 0x06054B50 && i + 22 + view.getUint16(i + 20, true) === tail.length) { end = i; break; }
    }
    if (end < 0) throw new Error("Повреждён ZIP: не найдена конечная запись EOCD.");
    const disk = view.getUint16(end + 4, true), centralDisk = view.getUint16(end + 6, true);
    const count = view.getUint16(end + 10, true), countDisk = view.getUint16(end + 8, true);
    const centralSize = view.getUint32(end + 12, true), centralOffset = view.getUint32(end + 16, true);
    if (disk || centralDisk || countDisk !== count) throw new Error("Многотомные ZIP не поддерживаются.");
    if (count === 65535 || centralSize === 0xFFFFFFFF || centralOffset === 0xFFFFFFFF) throw new Error("ZIP64 не поддерживается. Создайте обычный ZIP без .m4b.");
    if (!count || count > LIMITS.entries || centralSize > LIMITS.centralBytes || centralOffset + centralSize !== tailOffset + end) throw new Error("Повреждён или слишком большой центральный каталог ZIP.");
    const bytes = await read(file, centralOffset, centralSize);
    const central = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const entries = new Map();
    let cursor = 0, total = 0;
    const offsets = new Set();
    for (let index = 0; index < count; index++) {
      if (cursor + 46 > bytes.length || central.getUint32(cursor, true) !== 0x02014B50) throw new Error("Повреждён Central Directory ZIP.");
      const flags = central.getUint16(cursor + 8, true), method = central.getUint16(cursor + 10, true);
      const checksum = central.getUint32(cursor + 16, true), compressed = central.getUint32(cursor + 20, true), size = central.getUint32(cursor + 24, true);
      const nameSize = central.getUint16(cursor + 28, true), extraSize = central.getUint16(cursor + 30, true), commentSize = central.getUint16(cursor + 32, true);
      const startDisk = central.getUint16(cursor + 34, true), attributes = central.getUint32(cursor + 38, true), offset = central.getUint32(cursor + 42, true);
      if (cursor + 46 + nameSize + extraSize + commentSize > bytes.length) throw new Error("Обрезана запись ZIP.");
      if (flags & 0x41) throw new Error("Зашифрованные ZIP не поддерживаются. Снимите пароль.");
      if (![0, 8].includes(method)) throw new Error("Неподдерживаемое сжатие ZIP: " + method + ". Используйте Store или Deflate.");
      if ([size, compressed, offset].includes(0xFFFFFFFF) || startDisk) throw new Error("ZIP64/многотомный ZIP не поддерживается.");
      if (((attributes >>> 16) & 0xF000) === 0xA000) throw new Error("Символические ссылки в ZIP запрещены.");
      const path = safeZipPath(decode(bytes.subarray(cursor + 46, cursor + 46 + nameSize)));
      if (entries.has(path) || offsets.has(offset)) throw new Error("Повторяющийся файл/заголовок в ZIP: " + path);
      if (offset >= centralOffset || size > LIMITS.fileBytes) throw new Error("Файл ZIP повреждён или больше 64 МиБ: " + path);
      total += size;
      if (total > LIMITS.totalBytes) throw new Error("Распакованный ZIP больше 512 МиБ.");
      offsets.add(offset);
      entries.set(path, { path, flags, method, checksum, compressed, size, offset, directory: path.endsWith("/") });
      cursor += 46 + nameSize + extraSize + commentSize;
    }
    if (cursor !== bytes.length) throw new Error("Лишние данные в центральном каталоге ZIP.");
    const ordered = [...entries.values()].sort((a, b) => a.offset - b.offset);
    ordered.forEach((entry, index) => { entry.bound = ordered[index + 1]?.offset ?? centralOffset; });
    return new ZipArchive(file, entries);
  }
  constructor(file, entries) { this.file = file; this.entries = entries; }
  async blob(path) {
    const entry = this.entries.get(path);
    if (!entry || entry.directory) throw new Error("Файл отсутствует в ZIP: " + path);
    const header = await read(this.file, entry.offset, 30);
    const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
    if (view.getUint32(0, true) !== 0x04034B50 || view.getUint16(6, true) !== entry.flags || view.getUint16(8, true) !== entry.method) throw new Error("Повреждён Local File Header: " + path);
    const nameSize = view.getUint16(26, true), extraSize = view.getUint16(28, true);
    const name = decode(await read(this.file, entry.offset + 30, nameSize));
    if (safeZipPath(name) !== path) throw new Error("Имя Local Header не совпадает с каталогом ZIP.");
    const start = entry.offset + 30 + nameSize + extraSize;
    if (start + entry.compressed > entry.bound) throw new Error("Перекрывающиеся или обрезанные файлы ZIP.");
    if (!(entry.flags & 8) && (view.getUint32(14, true) !== entry.checksum || view.getUint32(18, true) !== entry.compressed || view.getUint32(22, true) !== entry.size)) throw new Error("Размер/CRC заголовков ZIP не совпадает.");
    let stream = this.file.slice(start, start + entry.compressed).stream();
    if (entry.method === 8) {
      try { stream = stream.pipeThrough(new DecompressionStream("deflate-raw")); }
      catch { throw new Error("Браузер не поддерживает DecompressionStream(deflate-raw). Обновите Chrome или создайте ZIP без сжатия (Store)."); }
    }
    const reader = stream.getReader();
    const chunks = [];
    let size = 0, crc = 0;
    try {
      while (true) {
        const result = await reader.read();
        if (result.done) break;
        size += result.value.byteLength;
        if (size > entry.size || size > LIMITS.fileBytes) throw new Error("Превышен распакованный размер: " + path);
        crc = crc32(result.value, crc);
        chunks.push(result.value);
      }
    } catch (error) {
      try { await reader.cancel(); } catch {}
      throw new Error("Ошибка распаковки " + path + ": " + error.message);
    } finally { reader.releaseLock(); }
    if (size !== entry.size || crc !== entry.checksum) throw new Error("Проверка CRC/размера не пройдена: " + path);
    return new Blob(chunks);
  }
  async json(path) {
    try { return JSON.parse(await (await this.blob(path)).text()); }
    catch (error) { throw new Error("Не удалось прочитать " + path + ": " + error.message); }
  }
  bookRoot() {
    const candidates = [...this.entries.keys()].filter(path => !path.startsWith("__MACOSX/") &&
      (path === "meta.json" || path.endsWith("/meta.json")) && path.split("/").length <= 3);
    if (candidates.length !== 1) throw new Error("В ZIP должен быть один meta.json в корне или внутри одной/двух папок.");
    return candidates[0].slice(0, -"meta.json".length);
  }
}
