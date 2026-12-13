export type ExpectedArtifactKind = 'exe' | 'zip' | 'script';

export async function downloadVerifiedDesktopFile(
  url: string,
  filename: string,
  expectedKind: ExpectedArtifactKind,
): Promise<{ ok: true; sizeBytes: number } | { ok: false; error: string }> {
  try {
    const resp = await fetch(url, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
    });

    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      return {
        ok: false,
        error: text.trim() || `Descărcarea a eșuat (HTTP ${resp.status}).`,
      };
    }

    const buffer = await resp.arrayBuffer();
    const bytes = new Uint8Array(buffer);

    if (expectedKind === 'exe') {
      if (bytes.length < 30_000 || bytes[0] !== 0x4d || bytes[1] !== 0x5a) {
        return {
          ok: false,
          error:
            'Fișierul primit de la server nu este un executabil Windows valid (MZ). Reîncarcă pagina și încearcă din nou.',
        };
      }
    } else if (expectedKind === 'zip') {
      if (bytes.length < 10_000 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
        return {
          ok: false,
          error:
            'Arhiva ZIP primită nu este validă. Reîncarcă pagina și încearcă din nou.',
        };
      }
    } else if (bytes.length < 20) {
      return {
        ok: false,
        error: 'Scriptul descărcat este gol.',
      };
    }

    const blob = new Blob([bytes], {
      type:
        expectedKind === 'exe'
          ? 'application/octet-stream'
          : expectedKind === 'zip'
            ? 'application/zip'
            : 'text/plain;charset=utf-8',
    });

    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    window.setTimeout(() => {
      document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);
    }, 1500);

    return { ok: true, sizeBytes: bytes.length };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Eroare de rețea la descărcare.',
    };
  }
}
