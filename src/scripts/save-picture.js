// "Save as image" buttons (Stats page, collection pages): draw a picture on a canvas in the browser, then
// download it on a computer or open the share sheet on a phone.

/** Load this site's own images (so the canvas can still be saved). Ones that fail are left out. */
export async function loadImages(srcs) {
  const out = new Map();
  await Promise.all([...new Set(srcs)].filter(Boolean).map(async (src) => {
    const img = new Image();
    img.src = src;
    try { await img.decode(); out.set(src, img); } catch {}
  }));
  return out;
}

/**
 * Wire up a Save button. make() draws and returns a canvas (it may be async). file: the download's name.
 * msg: an element for "Saved." or an error.
 */
export function savePictureButton(btn, { make, file, title, msg }) {
  if (!btn) return;
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      await document.fonts.load('800 80px "Plus Jakarta Sans Variable"').catch(() => {});
      const canvas = await make();
      const blob = await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Could not make the picture'))), 'image/png'));
      const f = new File([blob], file, { type: 'image/png' });
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [f] })) {
        await navigator.share({ files: [f], title }).catch(() => {});
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = file;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
      if (msg) msg.textContent = 'Saved.';
    } catch (err) {
      if (msg) msg.textContent = `Couldn't make the picture: ${err?.message || err}`;
      window.myshelfDebug?.add({ message: 'Save as image failed', detail: String(err?.stack || err) });
    } finally {
      btn.disabled = false;
    }
  });
}
