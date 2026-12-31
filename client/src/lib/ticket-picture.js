const WIDTH = 640;
const LINE = 46;

// Draws the QR code of an <svg> with lines of text below it, the first one large. Resolves to a PNG.
export function ticketPicture(svg, lines) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = WIDTH + (lines.length + 1) * LINE;
  const paint = canvas.getContext('2d');
  paint.fillStyle = '#fff';
  paint.fillRect(0, 0, canvas.width, canvas.height);
  paint.fillStyle = '#000';
  paint.save();
  paint.scale(WIDTH / svg.viewBox.baseVal.width, WIDTH / svg.viewBox.baseVal.width);
  // The first path is the background.
  paint.fill(new Path2D(svg.querySelector('path:last-of-type').getAttribute('d')));
  paint.restore();
  paint.textAlign = 'center';
  lines.forEach((line, index) => {
    paint.font = index === 0 ? 'bold 44px sans-serif' : '28px sans-serif';
    paint.fillText(line, WIDTH / 2, WIDTH + (index + 0.6) * LINE, WIDTH - 40);
  });
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
