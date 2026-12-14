// A model's picture, as an element. Normally that is an <img> of the model's own
// thumbnail file. In the preview package (scripts/make_preview.py), where a page
// may hold only a few files, a model instead says which square of a sprite sheet
// it is, and the picture is a cut-out of that sheet.

export function thumbElement(item, { className = '', alt = '', lazy = false } = {}) {
  const classes = `thumb ${className}`.trim();

  if (item.sprite) {
    const { file, col, row, cols, rows } = item.sprite;
    const box = document.createElement('div');
    box.className = `${classes} sprite`;
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', alt);
    box.style.backgroundImage = `url("${file}")`;
    box.style.backgroundSize = `${cols * 100}% ${rows * 100}%`;     // the sheet, scaled so one square fills the box
    box.style.backgroundPosition = `${cols > 1 ? (col / (cols - 1)) * 100 : 0}% ${rows > 1 ? (row / (rows - 1)) * 100 : 0}%`;
    return box;
  }

  if (!item.thumb) {                                                // nothing to show (for example an unknown pick)
    const blank = document.createElement('span');
    blank.className = `${classes} no-thumb`;
    return blank;
  }

  const img = document.createElement('img');
  img.className = classes;
  img.src = item.thumb;
  img.alt = alt;
  if (lazy) img.loading = 'lazy';
  return img;
}
