// The canvas's own pixels for `css` CSS pixels at the drawing's ratio (the page sizes the canvas on the screen by
// the same rule, so that each pixel drawn is a whole block of the screen's).
export const canvasPixels = (css: number, ratio: number) => Math.max(1, Math.round(css * ratio));
