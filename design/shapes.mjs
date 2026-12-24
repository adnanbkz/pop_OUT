// Prints the stepped corners used by retro.css: node design/shapes.mjs
// Each list is how far every row of pixels is cut, from the corner's outer row inwards.
const corners = { s: [2, 1], m: [4, 2, 1, 1], l: [6, 4, 3, 2, 1, 1] };
const at = (n) => (n === 0 ? "0px" : `calc(${n}*var(--p))`);
const far = (n) => (n === 0 ? "100%" : `calc(100% - ${n}*var(--p))`);

for (const [name, cut] of Object.entries(corners)) {
  // The top left corner from its left side to its top, as [x, y] steps.
  const step = [];
  for (let row = cut.length - 1; row >= 0; row--) step.push([cut[row], row + 1], [cut[row], row]);
  step.unshift([0, cut.length]);
  const back = [...step].reverse();
  const points = [
    ...step.map(([x, y]) => `${at(x)} ${at(y)}`),
    ...back.map(([x, y]) => `${far(x)} ${at(y)}`),
    ...step.map(([x, y]) => `${far(x)} ${far(y)}`),
    ...back.map(([x, y]) => `${at(x)} ${far(y)}`),
  ].filter((p, i, all) => p !== all[i - 1]);
  console.log(`  --shape-${name}: polygon(${points.join(",")});`);
}
