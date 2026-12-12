function bezier(p0, p1, p2, p3, t) {
  const mt = 1 - t;
  return mt*mt*mt*p0 + 3*mt*mt*t*p1 + 3*mt*t*t*p2 + t*t*t*p3;
}

function solveYforX(p0x, p1x, p2x, p3x, p0y, p1y, p2y, p3y, targetX) {
  let low = 0, high = 1;
  for (let i = 0; i < 30; i++) {
    let mid = (low + high) / 2;
    let x = bezier(p0x, p1x, p2x, p3x, mid);
    if (x < targetX) low = mid;
    else high = mid;
  }
  return bezier(p0y, p1y, p2y, p3y, (low + high) / 2);
}

// Segments:
// S0: (2.67358, 85.6668) -> (28.0306, 53.7907), (37.3727, 38.8488) -> (66.7335, 56.7791)
// S1: (66.7335, 56.7791) -> (96.0942, 74.7094), (106.771, 75.7055) -> (128.124, 56.7791)
// S2: (128.124, 56.7791) -> (149.477, 37.8527), (162.823, 51.7985) -> (180.173, 59.7675)
// S3: (180.173, 59.7675) -> (197.522, 67.7365), (210.868, 61.7597) -> (232.221, 43.8294)
// S4: (232.221, 43.8294) -> (253.575, 25.8991), (261.582, 42.8333) -> (281.601, 33.8682)
// S5: (281.601, 33.8682) -> (301.62, 24.903), (308.293, -6.97309) -> (336.319, 6.9727)

const monY = solveYforX(2.67358, 28.0306, 37.3727, 66.7335, 85.6668, 53.7907, 38.8488, 56.7791, 10.681);
const wedY = solveYforX(66.7335, 96.0942, 106.771, 128.124, 56.7791, 74.7094, 75.7055, 56.7791, 124.121);

console.log("Mon at x=10.681 => y=", monY);
console.log("Tue at x=66.7335 => y= 56.7791");
console.log("Wed at x=124.121 => y=", wedY);
console.log("Thu at x=180.173 => y= 59.7675");
console.log("Fri at x=232.221 => y= 43.8294");
console.log("Sat at x=281.601 => y= 33.8682");
console.log("Sun at x=336.319 => y= 6.9727");
