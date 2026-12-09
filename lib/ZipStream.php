<?php
declare(strict_types=1);

/**
 * Streams a ZIP archive (stored, no compression) straight to the client.
 *
 * - No ZipArchive extension or temp files needed.
 * - ZIP64 where required, so entries and archives over 4 GB work.
 * - Sizes are known up front, so the exact Content-Length can be computed
 *   with a dry run (browsers then show real progress).
 */
final class ZipStream
{
    private const MAX32 = 0xFFFFFFFF;
    private const MAX16 = 0xFFFF;

    /** @var array<int, array{path:string, name:string, size:int, mtime:int}> */
    private array $entries = [];

    public function add(string $path, string $name, int $size, int $mtime): void
    {
        $this->entries[] = ['path' => $path, 'name' => $name, 'size' => $size, 'mtime' => $mtime];
    }

    /** Total archive size in bytes, computed without reading any file. */
    public function length(): int
    {
        $total = 0;
        $this->run(function (string $bytes) use (&$total) { $total += strlen($bytes); }, true, $total);
        return $total;
    }

    public function send(string $downloadName): void
    {
        set_time_limit(0);
        end_buffers();
        header('Content-Type: application/zip');
        header('Content-Disposition: ' . content_disposition('attachment', $downloadName));
        header('Content-Length: ' . $this->length());
        header('Cache-Control: no-store');
        header('X-Content-Type-Options: nosniff');
        $dummy = 0;
        $this->run(function (string $bytes) { echo $bytes; }, false, $dummy);
        flush();
    }

    /**
     * @param callable(string):void $emit
     * @param int $dryTotal in dry-run mode file contents are not read; their
     *                      sizes are added to this counter instead.
     */
    private function run(callable $emit, bool $dry, int &$dryTotal): void
    {
        $offset  = 0;
        $central = [];

        foreach ($this->entries as $e) {
            $name    = $e['name'];
            $size    = $e['size'];
            $zip64   = $size >= self::MAX32;
            [$time, $date] = self::dosTime($e['mtime']);
            $flags   = 0x0008 | 0x0800;               // data descriptor + UTF-8 names
            $version = $zip64 ? 45 : 20;

            $localExtra = $zip64 ? pack('vvPP', 0x0001, 16, 0, 0) : '';
            $local = pack('VvvvvvVVVvv',
                0x04034b50, $version, $flags, 0, $time, $date,
                0, $zip64 ? self::MAX32 : 0, $zip64 ? self::MAX32 : 0,
                strlen($name), strlen($localExtra)
            ) . $name . $localExtra;
            $emit($local);
            $headerOffset = $offset;
            $offset += strlen($local);

            // file data, CRC computed on the fly
            $crc = 0;
            if ($dry) {
                $dryTotal += $size;
            } else {
                $ctx = hash_init('crc32b');
                $fh  = fopen($e['path'], 'rb');
                while (!feof($fh) && !connection_aborted()) {
                    $buf = fread($fh, 1024 * 1024);
                    if ($buf === false || $buf === '') {
                        break;
                    }
                    hash_update($ctx, $buf);
                    $emit($buf);
                    flush();
                }
                fclose($fh);
                if (connection_aborted()) {
                    return;
                }
                $crc = (int)hexdec(hash_final($ctx));
            }
            $offset += $size;

            $descriptor = $zip64
                ? pack('VVPP', 0x08074b50, $crc, $size, $size)
                : pack('VVVV', 0x08074b50, $crc, $size, $size);
            $emit($descriptor);
            $offset += strlen($descriptor);

            // central directory record
            $cdExtra = '';
            $needOffset64 = $headerOffset >= self::MAX32;
            if ($zip64 || $needOffset64) {
                $data = ($zip64 ? pack('PP', $size, $size) : '') . ($needOffset64 ? pack('P', $headerOffset) : '');
                $cdExtra = pack('vv', 0x0001, strlen($data)) . $data;
                $version = 45;
            }
            $central[] = pack('VvvvvvvVVVvvvvvVV',
                0x02014b50, $version, $version, $flags, 0, $time, $date, $crc,
                $zip64 ? self::MAX32 : $size, $zip64 ? self::MAX32 : $size,
                strlen($name), strlen($cdExtra), 0, 0, 0, 0x20,
                $needOffset64 ? self::MAX32 : $headerOffset
            ) . $name . $cdExtra;
        }

        $cdStart = $offset;
        foreach ($central as $rec) {
            $emit($rec);
            $offset += strlen($rec);
        }
        $cdSize = $offset - $cdStart;
        $count  = count($central);

        $need64 = $count >= self::MAX16 || $cdStart >= self::MAX32 || $cdSize >= self::MAX32;
        if ($need64) {
            $eocd64At = $offset;
            $emit(pack('VPvvVVPPPP', 0x06064b50, 44, 45, 45, 0, 0, $count, $count, $cdSize, $cdStart));
            $emit(pack('VVPV', 0x07064b50, 0, $eocd64At, 1));
        }
        $emit(pack('VvvvvVVv',
            0x06054b50, 0, 0,
            $need64 ? self::MAX16 : $count, $need64 ? self::MAX16 : $count,
            $need64 ? self::MAX32 : $cdSize, $need64 ? self::MAX32 : $cdStart,
            0
        ));
    }

    private static function dosTime(int $ts): array
    {
        $d = getdate(max($ts, 315532800)); // DOS epoch starts 1980
        return [
            ($d['hours'] << 11) | ($d['minutes'] << 5) | intdiv($d['seconds'], 2),
            (($d['year'] - 1980) << 9) | ($d['mon'] << 5) | $d['mday'],
        ];
    }
}
